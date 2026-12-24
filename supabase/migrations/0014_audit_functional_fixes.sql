-- 0014_audit_functional_fixes.sql
--
-- Functional audit schema updates (strictly additive — never edits 0001-0013):
--   1. Booking cancellation audit trail:
--        - bookings.cancellation_reason (text, 1..300 chars when set)
--        - bookings.cancelled_by        (uuid references profiles(id) on delete set null)
--        - bookings.cancelled_at        (timestamptz)
--      Updated enforce_booking_update() so these columns are required on transition
--      into 'cancelled', automatically stamped with uid & now(), and immutable on
--      all other updates (including after cancellation).
--   2. handle_new_user() copies business_name from signup metadata for agency accounts
--      while preserving admin role rejection.

-- ===========================================================================
-- 1. Booking cancellation columns & constraints
-- ===========================================================================

alter table public.bookings
  add column if not exists cancellation_reason text,
  add column if not exists cancelled_by uuid references public.profiles(id) on delete set null,
  add column if not exists cancelled_at timestamptz;

alter table public.bookings
  drop constraint if exists bookings_cancellation_reason_len_chk;

alter table public.bookings
  add constraint bookings_cancellation_reason_len_chk
  check (
    cancellation_reason is null
    or (char_length(trim(cancellation_reason)) between 1 and 300)
  );

alter table public.bookings
  drop constraint if exists bookings_cancellation_fields_only_when_cancelled_chk;

alter table public.bookings
  add constraint bookings_cancellation_fields_only_when_cancelled_chk
  check (
    status = 'cancelled'
    or (
      cancellation_reason is null
      and cancelled_by is null
      and cancelled_at is null
    )
  );

-- ===========================================================================
-- 2. Updated enforce_booking_update() with mandatory cancellation reason &
--    strict post-cancellation immutability
-- ===========================================================================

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

  -- 4. Status transition enforcement (applies to API users and service_role alike)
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

-- ===========================================================================
-- 3. Update handle_new_user() to persist agency business_name from metadata
--    while keeping admin signup impossible
-- ===========================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text := lower(trim(coalesce(new.raw_user_meta_data ->> 'role', '')));
  safe_role      public.user_role;
  agency_name    text := null;
begin
  if requested_role in ('client', 'agency', 'photographer', 'vendor') then
    safe_role := requested_role::public.user_role;
  else
    safe_role := 'client';
  end if;

  if safe_role = 'agency' then
    agency_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'business_name', '')), '');
    if agency_name is not null and char_length(agency_name) > 120 then
      agency_name := left(agency_name, 120);
    end if;
  end if;

  insert into public.profiles (id, role, full_name, business_name)
  values (
    new.id,
    safe_role,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    agency_name
  );

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
