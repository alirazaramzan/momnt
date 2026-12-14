-- 0010_fix_award_gig_bid_column_ref.sql
-- Qualifies column references inside public.award_gig_bid() so the RETURNS TABLE
-- output parameter `gig_id` never collides with `public.bids.gig_id`.

create or replace function public.award_gig_bid(
  p_gig_id   uuid,
  p_bid_id   uuid,
  p_actor_id uuid
)
returns table (
  booking_id                uuid,
  gig_id                    uuid,
  awarded_bid_id            uuid,
  winning_photographer_id   uuid,
  rejected_photographer_ids uuid[],
  price                     integer,
  deposit_amount            integer
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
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
    select 1 from public.bookings bk where bk.source_gig_id = v_gig.id
  ) then
    raise exception 'A booking has already been created for this gig'
      using errcode = '23505';
  end if;

  -- 2. Lock all bids on this gig in deterministic order.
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
  update public.bids b
     set status = 'awarded',
         updated_at = now()
   where b.id = v_bid.id;

  select coalesce(array_agg(b.photographer_id) filter (where b.photographer_id is not null), '{}')
    into v_rejected_ids
    from public.bids b
   where b.gig_id = v_gig.id
     and b.id <> v_bid.id;

  update public.bids b
     set status = 'rejected',
         updated_at = now()
   where b.gig_id = v_gig.id
     and b.id <> v_bid.id;

  update public.gigs g
     set status = 'awarded',
         updated_at = now()
   where g.id = v_gig.id;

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
