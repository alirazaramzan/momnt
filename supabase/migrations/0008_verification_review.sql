-- 0008_verification_review.sql
-- Phase 8: Verification submission details, admin decision metadata,
-- path-ownership checks, and INSERT+UPDATE photographer status sync.

-- ---------------------------------------------------------------------------
-- 1. Extend verification_requests with submission snapshot & decision metadata
-- ---------------------------------------------------------------------------

alter table public.verification_requests
  add column if not exists submitted_details jsonb not null default '{}'::jsonb,
  add column if not exists decision text
    check (decision is null or decision in ('approved', 'rejected', 'more_info_requested'));

-- Ensure CNIC object paths always belong to the applicant's own folder in
-- the private verification-docs bucket.
alter table public.verification_requests
  drop constraint if exists verification_requests_cnic_front_folder_chk,
  add constraint verification_requests_cnic_front_folder_chk
    check (
      cnic_front_path is null
      or starts_with(cnic_front_path, user_id::text || '/')
    ),
  drop constraint if exists verification_requests_cnic_back_folder_chk,
  add constraint verification_requests_cnic_back_folder_chk
    check (
      cnic_back_path is null
      or starts_with(cnic_back_path, user_id::text || '/')
    );

-- ---------------------------------------------------------------------------
-- 2. Tighten INSERT policy so applicants cannot pre-fill decision
-- ---------------------------------------------------------------------------

drop policy if exists "verification_requests: owners submit their own"
  on public.verification_requests;

create policy "verification_requests: owners submit their own"
  on public.verification_requests for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and role_requested = public.current_user_role()
    and status = 'pending'
    and decision is null
    and admin_note is null
    and reviewed_by is null
    and reviewed_at is null
  );

-- ---------------------------------------------------------------------------
-- 3. Stamp reviewed_by and reviewed_at on status, decision, or admin_note change
--    and keep applicant submission fields immutable on update.
-- ---------------------------------------------------------------------------

create or replace function public.stamp_verification_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (
       new.user_id is distinct from old.user_id
       or new.role_requested is distinct from old.role_requested
       or new.cnic_front_path is distinct from old.cnic_front_path
       or new.cnic_back_path is distinct from old.cnic_back_path
       or new.submitted_details is distinct from old.submitted_details
     ) then
    raise exception 'Submitted verification details cannot be altered during review'
      using errcode = '42501';
  end if;

  if new.status is distinct from old.status
     or new.decision is distinct from old.decision
     or new.admin_note is distinct from old.admin_note then
    new.reviewed_at := now();
    new.reviewed_by := coalesce((select auth.uid()), new.reviewed_by);
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Sync photographer_profiles.verification_status on both INSERT and UPDATE
--    so resubmitting after rejection moves the profile back to 'pending'.
-- ---------------------------------------------------------------------------

create or replace function public.sync_photographer_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role_requested = 'photographer'
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    update public.photographer_profiles
       set verification_status = new.status
     where profile_id = new.user_id;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_photographer_verification() from public, anon, authenticated;

drop trigger if exists sync_photographer_verification on public.verification_requests;

create trigger sync_photographer_verification
  after insert or update on public.verification_requests
  for each row execute function public.sync_photographer_verification();
