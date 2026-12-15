-- 0013_qa_hardening.sql
-- FYP-I QA hardening migration:
--   1. Tighten packages.price constraint to strictly positive PKR (> 0).
--   2. Restrict gig-references storage SELECT to gig owner, admins, and
--      verified photographers ONLY for open gigs (before deadline) or gigs
--      they have bid on.
--   3. Add avg_response_hours (derived from bids.created_at - gigs.created_at)
--      to photographer_search_cards, search_photographers, and
--      get_photographers_for_compare, plus optional p_event_date availability
--      status in get_photographers_for_compare.
--   4. Serialize concurrent booking accepts and gig awards on the same
--      (photographer_id, event_date) via pg_advisory_xact_lock, and
--      explicitly reject client price/deposit tampering on counter-proposal
--      acceptance.

-- ---------------------------------------------------------------------------
-- 1. Enforce strictly positive PKR package prices at DB level
-- ---------------------------------------------------------------------------

alter table public.packages
  drop constraint if exists packages_price_check,
  drop constraint if exists packages_price_positive_chk,
  add constraint packages_price_positive_chk check (price > 0);

-- ---------------------------------------------------------------------------
-- 2. Restrict gig-references storage SELECT policy
-- ---------------------------------------------------------------------------

create or replace function public.can_read_gig_reference(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.gigs g
    where g.id::text = (storage.foldername(p_object_name))[1]
      and (
        g.client_id = (select auth.uid())
        or public.is_admin()
        or (
          public.is_verified_photographer((select auth.uid()))
          and (
            (g.status = 'open' and g.bid_deadline > now())
            or public.has_bid_on_gig(g.id)
          )
        )
      )
  );
$$;

revoke all on function public.can_read_gig_reference(text) from public;
grant execute on function public.can_read_gig_reference(text) to authenticated, service_role;

drop policy if exists "gig-references: gig owner and verified photographers read"
  on storage.objects;
drop policy if exists "gig-references: owner, open gig or bidder verified photographers, and admins read"
  on storage.objects;

create policy "gig-references: owner, open gig or bidder verified photographers, and admins read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'gig-references'
    and public.can_read_gig_reference(name)
  );

-- ---------------------------------------------------------------------------
-- 3. Photographer search cards & compare RPC: add avg_response_hours and
--    event-date availability
-- ---------------------------------------------------------------------------

drop function if exists public.get_photographers_for_compare(uuid[]);
drop function if exists public.get_photographers_for_compare(uuid[], date);
drop function if exists public.search_photographers(text, text, text, integer, integer, text, date, boolean, text, integer, integer);

create or replace view public.photographer_search_cards
with (security_invoker = false, security_barrier = true)
as
select
  pp.profile_id as id,
  coalesce(nullif(trim(p.full_name), ''), 'Momnt photographer') as full_name,
  coalesce(nullif(trim(p.city), ''), 'Pakistan') as city,
  p.avatar_url,
  pp.bio,
  pp.specializations,
  pp.styles,
  pp.years_experience,
  pp.is_videographer,
  pp.verification_status,
  (pp.verification_status = 'verified') as is_verified,
  pkg_stats.starting_price,
  coalesce(pkg_stats.package_count, 0)::integer as package_count,
  coalesce(pkg_stats.packages_json, '[]'::jsonb) as packages,
  coalesce(rev_stats.rating, 0)::numeric(3,1) as rating,
  coalesce(rev_stats.review_count, 0)::integer as review_count,
  coalesce(port_preview.items_json, '[]'::jsonb) as portfolio_preview,
  next_free.next_free_date,
  pp.created_at,
  resp_stats.avg_response_hours
from public.photographer_profiles pp
join public.profiles p
  on p.id = pp.profile_id
left join lateral (
  select
    min(pk.price)::integer as starting_price,
    count(*)::integer as package_count,
    jsonb_agg(
      jsonb_build_object(
        'id', pk.id,
        'name', pk.name,
        'price', pk.price,
        'hours', pk.hours,
        'num_photographers', pk.num_photographers,
        'edited_photos', pk.edited_photos,
        'delivery_days', pk.delivery_days,
        'addons', pk.addons
      )
      order by pk.price asc, pk.created_at asc
    ) as packages_json
  from public.packages pk
  where pk.photographer_id = pp.profile_id
) pkg_stats on true
left join lateral (
  select
    round(avg(r.rating)::numeric, 1) as rating,
    count(*)::integer as review_count
  from public.reviews r
  where r.photographer_id = pp.profile_id
) rev_stats on true
left join lateral (
  select
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'storage_path', sub.storage_path,
        'caption', sub.caption,
        'sort_order', sub.sort_order
      )
      order by sub.sort_order asc, sub.created_at asc
    ) as items_json
  from (
    select pi.id, pi.storage_path, pi.caption, pi.sort_order, pi.created_at
    from public.portfolio_images pi
    where pi.photographer_id = pp.profile_id
    order by pi.sort_order asc, pi.created_at asc
    limit 3
  ) sub
) port_preview on true
left join lateral (
  select d::date as next_free_date
  from generate_series(current_date, current_date + interval '60 days', interval '1 day') as d
  where not exists (
    select 1
    from public.availability a
    where a.photographer_id = pp.profile_id
      and a.date = d::date
      and a.status in ('booked', 'unavailable')
  )
  and not exists (
    select 1
    from public.bookings b
    where b.photographer_id = pp.profile_id
      and b.event_date = d::date
      and b.status in ('accepted', 'deposit_paid', 'shoot_done', 'delivered', 'completed')
  )
  order by d asc
  limit 1
) next_free on true
left join lateral (
  select
    round(
      avg(extract(epoch from (b.created_at - g.created_at)) / 3600.0)::numeric,
      2
    ) as avg_response_hours
  from public.bids b
  join public.gigs g on g.id = b.gig_id
  where b.photographer_id = pp.profile_id
    and b.created_at >= g.created_at
    and (b.created_at - g.created_at) <= interval '30 days'
) resp_stats on true
where p.role = 'photographer'
  and pp.verification_status in ('verified', 'under_review', 'pending');

revoke all on public.photographer_search_cards from public;
grant select on public.photographer_search_cards to anon, authenticated, service_role;

create or replace function public.search_photographers(
  p_city            text    default null,
  p_event_type      text    default null,
  p_style           text    default null,
  p_min_budget      integer default null,
  p_max_budget      integer default null,
  p_role            text    default null,
  p_available_date  date    default null,
  p_verified_only   boolean default true,
  p_sort            text    default 'rating',
  p_page            integer default 1,
  p_page_size       integer default 12
)
returns table (
  id                  uuid,
  full_name           text,
  city                text,
  avatar_url          text,
  bio                 text,
  specializations     text[],
  styles              text[],
  years_experience    integer,
  is_videographer     boolean,
  verification_status public.verification_status,
  is_verified         boolean,
  starting_price      integer,
  package_count       integer,
  packages            jsonb,
  rating              numeric,
  review_count        integer,
  portfolio_preview   jsonb,
  next_free_date      date,
  created_at          timestamptz,
  avg_response_hours  numeric,
  total_count         bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.full_name,
    c.city,
    c.avatar_url,
    c.bio,
    c.specializations,
    c.styles,
    c.years_experience,
    c.is_videographer,
    c.verification_status,
    c.is_verified,
    c.starting_price,
    c.package_count,
    c.packages,
    c.rating,
    c.review_count,
    c.portfolio_preview,
    c.next_free_date,
    c.created_at,
    c.avg_response_hours,
    count(*) over() as total_count
  from public.photographer_search_cards c
  where
    (not coalesce(p_verified_only, true) or c.verification_status = 'verified')
    and (
      p_city is null
      or trim(p_city) = ''
      or lower(trim(p_city)) = 'all'
      or lower(c.city) = lower(trim(p_city))
    )
    and (
      p_event_type is null
      or trim(p_event_type) = ''
      or lower(trim(p_event_type)) = 'all'
      or exists (
        select 1
        from unnest(c.specializations) as s
        where lower(s) = lower(trim(p_event_type))
      )
    )
    and (
      p_style is null
      or trim(p_style) = ''
      or lower(trim(p_style)) = 'all'
      or exists (
        select 1
        from unnest(c.styles) as st
        where lower(st) = lower(trim(p_style))
      )
    )
    and (
      p_min_budget is null
      or (c.starting_price is not null and c.starting_price >= p_min_budget)
    )
    and (
      p_max_budget is null
      or (c.starting_price is not null and c.starting_price <= p_max_budget)
    )
    and (
      p_role is null
      or trim(p_role) = ''
      or lower(trim(p_role)) = 'all'
      or (lower(trim(p_role)) = 'videographer' and c.is_videographer = true)
      or (lower(trim(p_role)) = 'photographer' and c.is_videographer = false)
    )
    and (
      p_available_date is null
      or (
        not exists (
          select 1
          from public.availability a
          where a.photographer_id = c.id
            and a.date = p_available_date
            and a.status in ('booked', 'unavailable')
        )
        and not exists (
          select 1
          from public.bookings b
          where b.photographer_id = c.id
            and b.event_date = p_available_date
            and b.status in ('accepted', 'deposit_paid', 'shoot_done', 'delivered', 'completed')
        )
      )
    )
  order by
    case when p_sort = 'price_asc'  then c.starting_price end asc  nulls last,
    case when p_sort = 'price_desc' then c.starting_price end desc nulls last,
    case when p_sort = 'newest'     then c.created_at     end desc nulls last,
    case when p_sort not in ('price_asc', 'price_desc', 'newest') or p_sort is null then c.rating end desc nulls last,
    case when p_sort not in ('price_asc', 'price_desc', 'newest') or p_sort is null then c.review_count end desc nulls last,
    c.rating desc nulls last,
    c.starting_price asc nulls last,
    c.id asc
  limit greatest(1, least(coalesce(p_page_size, 12), 50))
  offset (greatest(1, coalesce(p_page, 1)) - 1) * greatest(1, least(coalesce(p_page_size, 12), 50));
$$;

revoke all on function public.search_photographers(text, text, text, integer, integer, text, date, boolean, text, integer, integer) from public;
grant execute on function public.search_photographers(text, text, text, integer, integer, text, date, boolean, text, integer, integer) to anon, authenticated, service_role;

create or replace function public.get_photographers_for_compare(
  p_ids        uuid[],
  p_event_date date default null
)
returns table (
  id                   uuid,
  full_name            text,
  city                 text,
  avatar_url           text,
  bio                  text,
  specializations      text[],
  styles               text[],
  years_experience     integer,
  is_videographer      boolean,
  verification_status  public.verification_status,
  is_verified          boolean,
  starting_price       integer,
  package_count        integer,
  packages             jsonb,
  rating               numeric,
  review_count         integer,
  portfolio_preview    jsonb,
  next_free_date       date,
  created_at           timestamptz,
  avg_response_hours   numeric,
  availability_on_date text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.full_name,
    c.city,
    c.avatar_url,
    c.bio,
    c.specializations,
    c.styles,
    c.years_experience,
    c.is_videographer,
    c.verification_status,
    c.is_verified,
    c.starting_price,
    c.package_count,
    c.packages,
    c.rating,
    c.review_count,
    c.portfolio_preview,
    c.next_free_date,
    c.created_at,
    c.avg_response_hours,
    case
      when p_event_date is null then null::text
      when exists (
        select 1
        from public.bookings bk
        where bk.photographer_id = c.id
          and bk.event_date = p_event_date
          and bk.status in ('accepted', 'deposit_paid', 'shoot_done', 'delivered', 'completed')
      ) or exists (
        select 1
        from public.availability a
        where a.photographer_id = c.id
          and a.date = p_event_date
          and a.status = 'booked'
      ) then 'booked'
      when exists (
        select 1
        from public.availability a
        where a.photographer_id = c.id
          and a.date = p_event_date
          and a.status = 'unavailable'
      ) then 'unavailable'
      else 'free'
    end as availability_on_date
  from unnest(coalesce(p_ids[1:3], '{}'::uuid[])) with ordinality as u(id, ord)
  join public.photographer_search_cards c on c.id = u.id
  order by u.ord asc;
$$;

revoke all on function public.get_photographers_for_compare(uuid[], date) from public;
grant execute on function public.get_photographers_for_compare(uuid[], date) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Race-condition serialization & client price tamper hardening
-- ---------------------------------------------------------------------------

create or replace function public.enforce_booking_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_api_user boolean := current_user in ('anon', 'authenticated');
  uid         uuid    := (select auth.uid());
  transition  text    := old.status::text || '>' || new.status::text;
  allowed_by  text[];
  pkg_record  record;
begin
  -- 1. Parties to a booking never change, except that a deleted account
  --    becomes NULL (ON DELETE SET NULL from 0005). API users cannot change parties.
  if (new.client_id is distinct from old.client_id
      and (is_api_user or old.client_id is null or new.client_id is not null))
     or (new.photographer_id is distinct from old.photographer_id
      and (is_api_user or old.photographer_id is null or new.photographer_id is not null)) then
    raise exception 'The client and photographer on a booking cannot change'
      using errcode = '42501';
  end if;

  -- 2. Immutable core booking columns for API users (except when a client
  --    accepts a photographer's counter-proposal while status = 'requested').
  if is_api_user then
    if (to_jsonb(new) - array[
          'status',
          'updated_at',
          'proposed_date',
          'proposed_package_id',
          'proposal_note',
          'event_date',
          'package_id',
          'price',
          'deposit_amount',
          'duration_hours'
        ])
       is distinct from
       (to_jsonb(old) - array[
          'status',
          'updated_at',
          'proposed_date',
          'proposed_package_id',
          'proposal_note',
          'event_date',
          'package_id',
          'price',
          'deposit_amount',
          'duration_hours'
        ]) then
      raise exception 'Only the booking status or counter-proposal can be changed'
        using errcode = '42501';
    end if;

    -- Counter-proposal changes while status stays 'requested'
    if new.status = old.status then
      if old.status <> 'requested' then
        raise exception 'Counter-proposals can only be made while a booking is requested'
          using errcode = '42501';
      end if;

      if uid = old.photographer_id then
        if new.event_date is distinct from old.event_date
           or new.package_id is distinct from old.package_id
           or new.price is distinct from old.price
           or new.deposit_amount is distinct from old.deposit_amount
           or new.duration_hours is distinct from old.duration_hours then
          raise exception 'Photographers can propose a new date or package, not overwrite the client request directly'
            using errcode = '42501';
        end if;

        if new.proposed_package_id is not null and not exists (
          select 1 from public.packages p
           where p.id = new.proposed_package_id
             and p.photographer_id = old.photographer_id
        ) then
          raise exception 'You can only propose one of your own packages'
            using errcode = '42501';
        end if;

        if new.proposed_date is not null and exists (
          select 1 from public.bookings b
           where b.id <> old.id
             and b.photographer_id = old.photographer_id
             and b.event_date = new.proposed_date
             and b.status in ('accepted', 'deposit_paid', 'shoot_done', 'delivered', 'completed')
        ) then
          raise exception 'You already have a confirmed booking on the proposed date'
            using errcode = '23505';
        end if;

      elsif uid = old.client_id then
        -- Clients can never send a modified price or deposit_amount directly
        if new.price is distinct from old.price
           or new.deposit_amount is distinct from old.deposit_amount then
          raise exception 'Clients cannot modify booking price or deposit'
            using errcode = '42501';
        end if;

        if old.proposed_date is null and old.proposed_package_id is null then
          raise exception 'There is no counter-proposal to accept on this booking'
            using errcode = '42501';
        end if;

        if new.event_date is distinct from coalesce(old.proposed_date, old.event_date)
           or new.package_id is distinct from coalesce(old.proposed_package_id, old.package_id) then
          raise exception 'You can only apply the date and package proposed by the photographer'
            using errcode = '42501';
        end if;

        -- Recalculate price, deposit_amount and duration_hours from the package on the server
        if new.package_id is not null then
          select p.price, p.hours into pkg_record
            from public.packages p
           where p.id = new.package_id
             and p.photographer_id = old.photographer_id;

          if found then
            new.price := pkg_record.price;
            new.deposit_amount := round((pkg_record.price * 0.25) / 1000.0)::integer * 1000;
            new.duration_hours := pkg_record.hours;
          end if;
        end if;

        new.proposed_date := null;
        new.proposed_package_id := null;
        new.proposal_note := null;
      else
        raise exception 'You cannot modify this booking'
          using errcode = '42501';
      end if;
    end if;
  end if;

  -- 3. Status transition enforcement (applies to API users and service_role alike)
  if new.status is distinct from old.status then
    allowed_by := case transition
      when 'requested>accepted'        then array['photographer']
      when 'requested>rejected'        then array['photographer']
      when 'requested>cancelled'       then array['client']
      when 'accepted>deposit_paid'     then array['client']
      when 'accepted>cancelled'        then array['client', 'photographer']
      when 'deposit_paid>shoot_done'   then array['photographer']
      when 'deposit_paid>cancelled'    then array['client', 'photographer']
      when 'shoot_done>delivered'      then array['photographer']
      when 'delivered>completed'       then array['client']
      else null
    end;

    if allowed_by is null then
      raise exception 'A booking cannot move from % to %', old.status, new.status
        using errcode = '22023';
    end if;

    if is_api_user and not (
      (uid = old.photographer_id and 'photographer' = any (allowed_by))
      or (uid = old.client_id and 'client' = any (allowed_by))
    ) then
      raise exception 'You cannot move this booking from % to %', old.status, new.status
        using errcode = '42501';
    end if;

    if is_api_user and (
      new.event_date is distinct from old.event_date
      or new.package_id is distinct from old.package_id
      or new.price is distinct from old.price
      or new.deposit_amount is distinct from old.deposit_amount
    ) then
      raise exception 'Booking date and package cannot be changed while updating status'
        using errcode = '42501';
    end if;

    -- Serialize concurrent accepts / awards for the same (photographer_id, event_date)
    if new.status = 'accepted' and old.photographer_id is not null then
      perform pg_advisory_xact_lock(
        hashtextextended('momnt:booking:' || old.photographer_id::text || ':' || new.event_date::text, 0)
      );

      if exists (
        select 1
          from public.bookings b
         where b.id <> old.id
           and b.photographer_id = old.photographer_id
           and b.event_date = new.event_date
           and b.status in ('accepted', 'deposit_paid', 'shoot_done', 'delivered', 'completed')
      ) then
        raise exception 'This date is already booked for another shoot'
          using errcode = '23505';
      end if;

      new.proposed_date := null;
      new.proposed_package_id := null;
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.prepare_booking_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pkg_price           integer := null;
  v_pkg_hours           integer := null;
  v_pkg_photographer_id uuid    := null;
  effective_price       integer;
begin
  -- Verify photographer is verified
  if new.photographer_id is not null and not public.is_verified_photographer(new.photographer_id) then
    raise exception 'Bookings can only be requested with a verified photographer'
      using errcode = '42501';
  end if;

  -- Serialize committed booking inserts on the same (photographer_id, event_date)
  if new.status in ('accepted', 'deposit_paid') and new.photographer_id is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('momnt:booking:' || new.photographer_id::text || ':' || new.event_date::text, 0)
    );
  end if;

  -- Check that the date is not already booked or marked unavailable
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
      into v_pkg_price, v_pkg_hours, v_pkg_photographer_id
      from public.packages p
     where p.id = new.package_id;

    if not found or v_pkg_photographer_id is distinct from new.photographer_id then
      raise exception 'Selected package does not belong to this photographer'
        using errcode = '22023';
    end if;

    if new.duration_hours is null then
      new.duration_hours := v_pkg_hours;
    end if;
  end if;

  -- Direct booking: derive price and 25% deposit from package on the server.
  -- Gig-awarded booking (source_gig_id set): keep server-verified bid price.
  if new.source_gig_id is not null then
    effective_price := coalesce(new.price, new.budget, v_pkg_price, 0);
    new.price := effective_price;
    new.deposit_amount := round((effective_price * 0.25) / 1000.0)::integer * 1000;
  elsif new.package_id is not null then
    new.price := v_pkg_price;
    new.deposit_amount := round((v_pkg_price * 0.25) / 1000.0)::integer * 1000;
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_booking_insert() from public, anon, authenticated;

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

  -- Serialize concurrent awards / direct-booking accepts for the same photographer & date.
  perform pg_advisory_xact_lock(
    hashtextextended('momnt:booking:' || v_bid.photographer_id::text || ':' || v_gig.event_date::text, 0)
  );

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
