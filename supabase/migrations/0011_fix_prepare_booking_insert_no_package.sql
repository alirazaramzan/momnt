-- 0011_fix_prepare_booking_insert_no_package.sql
-- Fixes `record "pkg_record" is not assigned yet` when awarding a gig bid
-- that has no attached package (`package_id is null`).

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
  -- Gig-awarded booking (source_gig_id set): keep server-verified bid price
  -- (works with or without an attached package).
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
