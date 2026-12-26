-- 0017_admin_bookings.sql
-- Admin Bookings directory & admin cancellation support (no table/column schema changes):
--   1. Add `"bookings: admins update"` RLS policy on `public.bookings`.
--   2. Update `public.enforce_booking_update()` so authenticated admins may
--      cancel bookings ONLY from cancellable statuses (`requested`, `accepted`,
--      `deposit_paid`), with the same mandatory cancellation_reason (1..300 chars)
--      and audit stamping (`cancelled_by`, `cancelled_at`). All other transitions
--      and edits remain forbidden for admins.
--      Existing `sync_availability_on_booking` trigger automatically releases
--      `public.availability` back to `'available'` when a committed booking is
--      cancelled.
--   3. Add admin-only SECURITY DEFINER RPCs:
--        - `public.admin_booking_status_counts()`: counts for `all` and every
--          value of `public.booking_status`.
--        - `public.admin_list_bookings(...)`: lists bookings joined with client
--          and photographer profiles and linked package price, with search by
--          client or photographer name, status & event-date-range filters, and
--          20-per-page pagination.

-- ---------------------------------------------------------------------------
-- 1. RLS policy: admins may update bookings (trigger restricts to cancel only)
-- ---------------------------------------------------------------------------

drop policy if exists "bookings: admins update" on public.bookings;

create policy "bookings: admins update"
  on public.bookings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. Update enforce_booking_update() to permit admin cancellation on
--    cancellable statuses only (requested, accepted, deposit_paid)
-- ---------------------------------------------------------------------------

create or replace function public.enforce_booking_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_api_user        boolean := current_user in ('anon', 'authenticated');
  uid                uuid    := (select auth.uid());
  transition         text    := old.status::text || '>' || new.status::text;
  is_cancelling      boolean := (new.status = 'cancelled' and old.status is distinct from 'cancelled');
  allowed_by         text[];
  pkg_record         record;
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

  -- 2. Cancellation metadata immutability outside a transition into 'cancelled'.
  --    Allows system ON DELETE SET NULL on cancelled_by when a profile is deleted.
  if not is_cancelling then
    if new.cancellation_reason is distinct from old.cancellation_reason
       or new.cancelled_at is distinct from old.cancelled_at
       or (
         new.cancelled_by is distinct from old.cancelled_by
         and (is_api_user or old.cancelled_by is null or new.cancelled_by is not null)
       ) then
      raise exception 'Cancellation details can only be set when cancelling a booking and cannot be changed afterward'
        using errcode = '42501';
    end if;
  end if;

  -- 3. Immutable core booking columns for API users (except counter-proposal,
  --    status, and cancellation fields validated separately below).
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
          'duration_hours',
          'cancellation_reason',
          'cancelled_by',
          'cancelled_at'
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
          'duration_hours',
          'cancellation_reason',
          'cancelled_by',
          'cancelled_at'
        ]) then
      raise exception 'Only the booking status or counter-proposal can be changed'
        using errcode = '42501';
    end if;

    -- Counter-proposal changes while status stays 'requested' (participants only)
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

  -- 4. Status transition enforcement (applies to API users and service_role alike)
  if new.status is distinct from old.status then
    allowed_by := case transition
      when 'requested>accepted'        then array['photographer']
      when 'requested>rejected'        then array['photographer']
      when 'requested>cancelled'       then array['client', 'admin']
      when 'accepted>deposit_paid'     then array['client']
      when 'accepted>cancelled'        then array['client', 'photographer', 'admin']
      when 'deposit_paid>shoot_done'   then array['photographer']
      when 'deposit_paid>cancelled'    then array['client', 'photographer', 'admin']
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
      or (public.is_admin() and 'admin' = any (allowed_by))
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

    -- Require a non-empty cancellation_reason (<= 300 chars) and stamp metadata on cancel
    if is_cancelling then
      new.cancellation_reason := nullif(trim(coalesce(new.cancellation_reason, '')), '');

      if new.cancellation_reason is null then
        raise exception 'A cancellation reason is required to cancel a booking'
          using errcode = '22023';
      end if;

      if char_length(new.cancellation_reason) > 300 then
        raise exception 'Cancellation reason must be 300 characters or fewer'
          using errcode = '22023';
      end if;

      if is_api_user then
        if new.cancelled_by is not null and new.cancelled_by is distinct from uid then
          raise exception 'cancelled_by must match the signed-in user'
            using errcode = '42501';
        end if;
        new.cancelled_by := uid;
      else
        new.cancelled_by := coalesce(new.cancelled_by, uid);
      end if;

      new.cancelled_at := now();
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

-- ---------------------------------------------------------------------------
-- 3. RPC: public.admin_booking_status_counts()
-- ---------------------------------------------------------------------------

create or replace function public.admin_booking_status_counts()
returns table (
  all_count          bigint,
  requested_count    bigint,
  accepted_count     bigint,
  deposit_paid_count bigint,
  shoot_done_count   bigint,
  delivered_count    bigint,
  completed_count    bigint,
  rejected_count     bigint,
  cancelled_count    bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    raise exception 'Forbidden: admin access required'
      using errcode = '42501';
  end if;

  return query
  select
    count(*)::bigint                                            as all_count,
    count(*) filter (where b.status = 'requested')::bigint      as requested_count,
    count(*) filter (where b.status = 'accepted')::bigint       as accepted_count,
    count(*) filter (where b.status = 'deposit_paid')::bigint   as deposit_paid_count,
    count(*) filter (where b.status = 'shoot_done')::bigint     as shoot_done_count,
    count(*) filter (where b.status = 'delivered')::bigint      as delivered_count,
    count(*) filter (where b.status = 'completed')::bigint      as completed_count,
    count(*) filter (where b.status = 'rejected')::bigint       as rejected_count,
    count(*) filter (where b.status = 'cancelled')::bigint      as cancelled_count
  from public.bookings b;
end;
$$;

revoke all on function public.admin_booking_status_counts() from public, anon;
grant execute on function public.admin_booking_status_counts() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. RPC: public.admin_list_bookings(...)
-- ---------------------------------------------------------------------------

create or replace function public.admin_list_bookings(
  p_search    text    default null,
  p_status    text    default null,
  p_date_from date    default null,
  p_date_to   date    default null,
  p_page      integer default 1,
  p_page_size integer default 20
)
returns table (
  id                   uuid,
  client_id            uuid,
  client_name          text,
  client_business_name text,
  photographer_id      uuid,
  photographer_name    text,
  event_type           text,
  event_date           date,
  location             text,
  package_id           uuid,
  package_name         text,
  package_price        integer,
  budget               integer,
  deposit_amount       integer,
  status               public.booking_status,
  source_gig_id        uuid,
  created_at           timestamptz,
  total_count          bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search      text := nullif(trim(coalesce(p_search, '')), '');
  v_search_like text := null;
  v_status      text := nullif(lower(trim(coalesce(p_status, ''))), '');
  v_page        integer := greatest(1, coalesce(p_page, 1));
  v_page_size   integer := greatest(1, least(coalesce(p_page_size, 20), 100));
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    raise exception 'Forbidden: admin access required'
      using errcode = '42501';
  end if;

  if v_search is not null then
    v_search_like := '%'
      || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_')
      || '%';
  end if;

  if v_status = 'all' then
    v_status := null;
  end if;

  return query
  select
    b.id,
    b.client_id,
    coalesce(nullif(trim(cp.full_name), ''), nullif(trim(cp.business_name), '')) as client_name,
    nullif(trim(cp.business_name), '')                                          as client_business_name,
    b.photographer_id,
    nullif(trim(pp.full_name), '')                                              as photographer_name,
    b.event_type,
    b.event_date,
    b.location,
    b.package_id,
    pkg.name                                                                    as package_name,
    pkg.price                                                                   as package_price,
    b.budget,
    b.deposit_amount,
    b.status,
    b.source_gig_id,
    b.created_at,
    count(*) over()::bigint                                                     as total_count
  from public.bookings b
  left join public.profiles cp
    on cp.id = b.client_id
  left join public.profiles pp
    on pp.id = b.photographer_id
  left join public.packages pkg
    on pkg.id = b.package_id
  where
    (
      v_search_like is null
      or coalesce(cp.full_name, '') ilike v_search_like escape '\'
      or coalesce(cp.business_name, '') ilike v_search_like escape '\'
      or coalesce(pp.full_name, '') ilike v_search_like escape '\'
    )
    and (
      v_status is null
      or b.status::text = v_status
    )
    and (
      p_date_from is null
      or b.event_date >= p_date_from
    )
    and (
      p_date_to is null
      or b.event_date <= p_date_to
    )
  order by
    b.created_at desc,
    b.id asc
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.admin_list_bookings(text, text, date, date, integer, integer) from public, anon;
grant execute on function public.admin_list_bookings(text, text, date, date, integer, integer) to authenticated, service_role;
