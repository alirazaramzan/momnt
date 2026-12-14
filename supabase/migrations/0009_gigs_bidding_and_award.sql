-- 0009_gigs_bidding_and_award.sql
-- Phase 9: Gig board, bidding privacy enhancements, portfolio sample attachments,
-- automatic gig expiry, and single-transaction bid awarding -> booking creation.
--
-- Features:
--   1. `public.bids.portfolio_image_ids`: up to 6 optional portfolio_images UUIDs
--      owned by the bidding photographer, validated by a BEFORE INSERT/UPDATE trigger.
--   2. `public.enforce_bid_update()`: allows gig owners to toggle shortlist
--      (`submitted` <-> `shortlisted`) or mark `rejected`, while awarding stays
--      exclusively in server code.
--   3. `public.bookings_one_per_source_gig_idx`: ensures a gig can produce at most
--      one booking, and updates `public.prepare_booking_insert()` so gig-awarded
--      bookings preserve the negotiated bid price and 25% deposit.
--   4. `public.expire_overdue_gigs()`: SECURITY DEFINER sweep marking any `open`
--      gig past `bid_deadline` as `expired` (safe to call on read or via cron).
--   5. `public.award_gig_bid(...)`: single-transaction RPC (service_role only)
--      that locks the gig and bids, creates the accepted booking with
--      `source_gig_id`, marks the winning bid `awarded`, all other bids `rejected`,
--      the gig `awarded`, and inserts `public.notifications` rows for all bidders.

-- ---------------------------------------------------------------------------
-- 1. Optional portfolio samples on bids
-- ---------------------------------------------------------------------------

alter table public.bids
  add column if not exists portfolio_image_ids uuid[] not null default '{}';

alter table public.bids
  drop constraint if exists bids_portfolio_samples_max_chk,
  add constraint bids_portfolio_samples_max_chk
    check (cardinality(portfolio_image_ids) <= 6);

create or replace function public.validate_bid_portfolio_samples()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  deduped_ids uuid[];
  owned_count integer;
begin
  if new.portfolio_image_ids is null or cardinality(new.portfolio_image_ids) = 0 then
    new.portfolio_image_ids := '{}';
    return new;
  end if;

  -- Preserve order while removing duplicates.
  select coalesce(array_agg(item order by first_ord), '{}')
    into deduped_ids
    from (
      select item, min(ord) as first_ord
        from unnest(new.portfolio_image_ids) with ordinality as t(item, ord)
       where item is not null
       group by item
    ) s;

  new.portfolio_image_ids := deduped_ids;

  if cardinality(new.portfolio_image_ids) > 6 then
    raise exception 'You can attach at most 6 portfolio samples to a bid'
      using errcode = '22023';
  end if;

  -- During account deletion ON DELETE SET NULL may clear photographer_id.
  if new.photographer_id is null or cardinality(new.portfolio_image_ids) = 0 then
    return new;
  end if;

  select count(*)::integer
    into owned_count
    from public.portfolio_images pi
   where pi.id = any (new.portfolio_image_ids)
     and pi.photographer_id = new.photographer_id;

  if owned_count <> cardinality(new.portfolio_image_ids) then
    raise exception 'You can only attach your own portfolio images to a bid'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_bid_portfolio_samples() from public, anon, authenticated;

drop trigger if exists validate_bid_portfolio_samples on public.bids;
create trigger validate_bid_portfolio_samples
  before insert or update of portfolio_image_ids, photographer_id on public.bids
  for each row execute function public.validate_bid_portfolio_samples();

-- ---------------------------------------------------------------------------
-- 2. Update enforce_bid_update() to allow shortlist toggling (submitted <-> shortlisted)
-- ---------------------------------------------------------------------------

create or replace function public.enforce_bid_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  is_api_user boolean := current_user in ('anon', 'authenticated');
begin
  if new.gig_id is distinct from old.gig_id
     or (new.photographer_id is distinct from old.photographer_id
         and (is_api_user or old.photographer_id is null or new.photographer_id is not null)) then
    raise exception 'A bid cannot move to another gig or photographer'
      using errcode = '42501';
  end if;

  if not is_api_user then
    return new;
  end if;

  if uid = old.photographer_id then
    if new.status is distinct from old.status then
      raise exception 'Only the gig owner can change a bid status'
        using errcode = '42501';
    end if;
    if not public.gig_open_for_bids(old.gig_id) then
      raise exception 'Bidding on this gig has closed'
        using errcode = '42501';
    end if;
    if new.package_id is not null and not exists (
      select 1 from public.packages p
      where p.id = new.package_id and p.photographer_id = uid
    ) then
      raise exception 'You can only attach your own package'
        using errcode = '42501';
    end if;
  elsif public.owns_gig(old.gig_id) then
    if (to_jsonb(new) - array['status', 'updated_at'])
       is distinct from (to_jsonb(old) - array['status', 'updated_at']) then
      raise exception 'Gig owners can only change the bid status'
        using errcode = '42501';
    end if;
    if new.status is distinct from old.status
       and not (old.status in ('submitted', 'shortlisted')
                and new.status in ('submitted', 'shortlisted', 'rejected')) then
      raise exception 'You can shortlist or reject a bid. Use the award action to award it'
        using errcode = '42501';
    end if;
  else
    raise exception 'You cannot change this bid'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Bookings from awarded gigs: one booking per gig & preserve bid price
-- ---------------------------------------------------------------------------

create unique index if not exists bookings_one_per_source_gig_idx
  on public.bookings (source_gig_id)
  where source_gig_id is not null;

create or replace function public.prepare_booking_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pkg_record record;
  effective_price integer;
begin
  -- Verify photographer is verified
  if new.photographer_id is not null and not public.is_verified_photographer(new.photographer_id) then
    raise exception 'Bookings can only be requested with a verified photographer'
      using errcode = '42501';
  end if;

  -- When inserting a new booking request or awarded booking, check that the date
  -- is not already booked or marked unavailable by the photographer
  if new.status in ('requested', 'accepted', 'deposit_paid') and new.photographer_id is not null then
    if exists (
      select 1
        from public.availability a
       where a.photographer_id = new.photographer_id
         and a.date = new.event_date
         and a.status in ('booked', 'unavailable')
    ) or exists (
      select 1
        from public.bookings b
       where b.photographer_id = new.photographer_id
         and b.event_date = new.event_date
         and b.status in ('accepted', 'deposit_paid', 'shoot_done', 'delivered', 'completed')
    ) then
      raise exception 'This date is no longer available on the photographer''s calendar'
        using errcode = '23505';
    end if;
  end if;

  -- Validate optional package ownership whenever package_id is provided
  if new.package_id is not null then
    select p.price, p.hours, p.photographer_id
      into pkg_record
      from public.packages p
     where p.id = new.package_id;

    if not found or pkg_record.photographer_id is distinct from new.photographer_id then
      raise exception 'Selected package does not belong to this photographer'
        using errcode = '22023';
    end if;

    if new.duration_hours is null then
      new.duration_hours := pkg_record.hours;
    end if;
  end if;

  -- Direct booking: always derive price and 25% deposit from package on the server.
  -- Gig-awarded booking (source_gig_id set): keep server-verified bid price and
  -- calculate the 25% rounded deposit from it.
  if new.source_gig_id is not null then
    effective_price := coalesce(new.price, new.budget, pkg_record.price, 0);
    new.price := effective_price;
    new.deposit_amount := round((effective_price * 0.25) / 1000.0)::integer * 1000;
  elsif new.package_id is not null then
    new.price := pkg_record.price;
    new.deposit_amount := round((pkg_record.price * 0.25) / 1000.0)::integer * 1000;
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_booking_insert() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Automatic gig expiry sweep (check on read or scheduled cron)
-- ---------------------------------------------------------------------------

create or replace function public.expire_overdue_gigs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired_count integer;
begin
  update public.gigs
     set status = 'expired',
         updated_at = now()
   where status = 'open'
     and bid_deadline <= now();

  get diagnostics expired_count = row_count;
  return expired_count;
end;
$$;

revoke all on function public.expire_overdue_gigs() from public, anon;
grant execute on function public.expire_overdue_gigs() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Single-transaction gig award RPC (service_role only)
--    Locks gig + bids, creates an accepted booking with source_gig_id set,
--    marks winning bid awarded, other bids rejected, gig awarded, and inserts
--    notifications for every bidder in one database transaction.
-- ---------------------------------------------------------------------------

create or replace function public.award_gig_bid(
  p_gig_id   uuid,
  p_bid_id   uuid,
  p_actor_id uuid
)
returns table (
  booking_id               uuid,
  gig_id                   uuid,
  awarded_bid_id           uuid,
  winning_photographer_id  uuid,
  rejected_photographer_ids uuid[],
  price                    integer,
  deposit_amount           integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gig            record;
  v_bid            record;
  v_pkg_hours      integer;
  v_booking_id     uuid;
  v_price          integer;
  v_deposit        integer;
  v_requirements   text;
  v_rejected_ids   uuid[];
  v_client_name    text;
begin
  -- Expire overdue open gigs first so status reflects reality.
  perform public.expire_overdue_gigs();

  -- 1. Lock the gig row.
  select g.*
    into v_gig
    from public.gigs g
   where g.id = p_gig_id
     for update;

  if not found then
    raise exception 'Gig not found'
      using errcode = 'P0002';
  end if;

  if v_gig.client_id is distinct from p_actor_id then
    raise exception 'Only the gig owner can award a bid'
      using errcode = '42501';
  end if;

  if v_gig.status = 'awarded' then
    raise exception 'This gig has already been awarded'
      using errcode = '23505';
  end if;

  if v_gig.status = 'closed' then
    raise exception 'Closed gigs cannot be awarded'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.bookings b where b.source_gig_id = v_gig.id
  ) then
    raise exception 'A booking has already been created for this gig'
      using errcode = '23505';
  end if;

  -- 2. Lock all bids on this gig in deterministic order to avoid deadlocks.
  perform 1
    from public.bids b
   where b.gig_id = v_gig.id
   order by b.id
     for update;

  select b.*
    into v_bid
    from public.bids b
   where b.id = p_bid_id
     and b.gig_id = v_gig.id;

  if not found then
    raise exception 'Bid not found for this gig'
      using errcode = 'P0002';
  end if;

  if v_bid.photographer_id is null then
    raise exception 'This photographer account is no longer active'
      using errcode = '22023';
  end if;

  if v_bid.status not in ('submitted', 'shortlisted') then
    raise exception 'Only active or shortlisted bids can be awarded'
      using errcode = '22023';
  end if;

  if not public.is_verified_photographer(v_bid.photographer_id) then
    raise exception 'Only verified photographers can be awarded a gig'
      using errcode = '42501';
  end if;

  if exists (
    select 1
      from public.availability a
     where a.photographer_id = v_bid.photographer_id
       and a.date = v_gig.event_date
       and a.status in ('booked', 'unavailable')
  ) or exists (
    select 1
      from public.bookings bk
     where bk.photographer_id = v_bid.photographer_id
       and bk.event_date = v_gig.event_date
       and bk.status in ('accepted', 'deposit_paid', 'shoot_done', 'delivered', 'completed')
  ) then
    raise exception 'This photographer is no longer available on the gig event date'
      using errcode = '23505';
  end if;

  if v_bid.package_id is not null then
    select pk.hours
      into v_pkg_hours
      from public.packages pk
     where pk.id = v_bid.package_id
       and pk.photographer_id = v_bid.photographer_id;
  end if;

  -- Resolve client display name for notifications.
  select coalesce(nullif(trim(p.business_name), ''), nullif(trim(p.full_name), ''), 'A Momnt client')
    into v_client_name
    from public.profiles p
   where p.id = v_gig.client_id;

  v_price := v_bid.price;
  v_deposit := round((v_price * 0.25) / 1000.0)::integer * 1000;
  v_requirements := nullif(
    concat_ws(
      E'\n\n',
      nullif(trim(v_gig.title), ''),
      nullif(trim(v_gig.description), ''),
      case
        when nullif(trim(v_bid.message), '') is not null
        then 'Awarded bid note: ' || trim(v_bid.message)
        else null
      end
    ),
    ''
  );

  -- 3. Create the normal booking (source_gig_id set).
  --    Triggers automatically validate availability and mark the calendar booked.
  insert into public.bookings (
    client_id,
    photographer_id,
    package_id,
    event_type,
    event_date,
    location,
    duration_hours,
    budget,
    price,
    deposit_amount,
    requirements,
    status,
    source_gig_id
  )
  values (
    v_gig.client_id,
    v_bid.photographer_id,
    v_bid.package_id,
    v_gig.event_type,
    v_gig.event_date,
    v_gig.city,
    coalesce(v_gig.hours, v_pkg_hours),
    v_price,
    v_price,
    v_deposit,
    v_requirements,
    'accepted'::public.booking_status,
    v_gig.id
  )
  returning id into v_booking_id;

  -- 4. Mark winning bid awarded, all other bids rejected, and the gig awarded.
  update public.bids
     set status = 'awarded',
         updated_at = now()
   where id = v_bid.id;

  select coalesce(array_agg(b.photographer_id) filter (where b.photographer_id is not null), '{}')
    into v_rejected_ids
    from public.bids b
   where b.gig_id = v_gig.id
     and b.id <> v_bid.id;

  update public.bids
     set status = 'rejected',
         updated_at = now()
   where gig_id = v_gig.id
     and id <> v_bid.id;

  update public.gigs
     set status = 'awarded',
         updated_at = now()
   where id = v_gig.id;

  -- 5. Insert in-app notification rows for all bidders inside the same transaction.
  insert into public.notifications (user_id, type, payload)
  values (
    v_bid.photographer_id,
    'gig_bid_awarded',
    jsonb_build_object(
      'gig_id', v_gig.id,
      'gig_title', v_gig.title,
      'bid_id', v_bid.id,
      'booking_id', v_booking_id,
      'client_id', v_gig.client_id,
      'client_name', v_client_name,
      'event_type', v_gig.event_type,
      'event_date', v_gig.event_date,
      'city', v_gig.city,
      'price_pkr', v_price,
      'deposit_pkr', v_deposit,
      'title', 'You were awarded ' || v_gig.title,
      'message', v_client_name || ' awarded your bid of PKR ' || to_char(v_price, 'FM999,999,999') || ' for ' || v_gig.event_type || ' on ' || to_char(v_gig.event_date, 'DD Mon YYYY') || '.',
      'href', '/photographer/projects'
    )
  );

  insert into public.notifications (user_id, type, payload)
  select
    b.photographer_id,
    'gig_bid_rejected',
    jsonb_build_object(
      'gig_id', v_gig.id,
      'gig_title', v_gig.title,
      'bid_id', b.id,
      'client_id', v_gig.client_id,
      'client_name', v_client_name,
      'event_type', v_gig.event_type,
      'event_date', v_gig.event_date,
      'city', v_gig.city,
      'title', 'Update on ' || v_gig.title,
      'message', v_client_name || ' selected another photographer for ' || v_gig.title || '.',
      'href', '/photographer/bids'
    )
  from public.bids b
  where b.gig_id = v_gig.id
    and b.id <> v_bid.id
    and b.photographer_id is not null;

  return query
  select
    v_booking_id,
    v_gig.id,
    v_bid.id,
    v_bid.photographer_id,
    coalesce(v_rejected_ids, '{}'::uuid[]),
    v_price,
    v_deposit;
end;
$$;

revoke all on function public.award_gig_bid(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.award_gig_bid(uuid, uuid, uuid) to service_role;
