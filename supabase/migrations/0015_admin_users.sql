-- 0015_admin_users.sql
-- Admin Users directory support (no table/column schema changes):
--   1. Add missing `is_admin()` SELECT RLS policy on `public.notifications`.
--   2. Add admin-only SECURITY DEFINER RPCs for:
--        - `public.admin_list_users(...)`: lists profiles joined with
--          `auth.users.email`, `photographer_profiles.verification_status`,
--          and latest `verification_requests` row, with server-side search
--          (name, business name, or email), role & verification status filters,
--          sort (newest | name), and pagination (default 20/page).
--        - `public.admin_user_role_counts()`: returns tab counts for all,
--          client, agency, photographer, vendor, and admin.
--        - `public.admin_get_user_email(p_user_id)`: returns one user's
--          `auth.users.email` for the admin user detail screen.
--
-- Security:
--   * Every RPC revokes PUBLIC/ANON execute and checks `public.is_admin()`
--     inside Postgres for `anon`/`authenticated` callers, raising 42501
--     otherwise. Emails from `auth.users` are never reachable by non-admins.

-- ---------------------------------------------------------------------------
-- 1. Missing admin read policy on public.notifications
-- ---------------------------------------------------------------------------

drop policy if exists "notifications: admins read all" on public.notifications;

create policy "notifications: admins read all"
  on public.notifications for select
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. RPC: public.admin_user_role_counts()
-- ---------------------------------------------------------------------------

create or replace function public.admin_user_role_counts()
returns table (
  all_count          bigint,
  client_count       bigint,
  agency_count       bigint,
  photographer_count bigint,
  vendor_count       bigint,
  admin_count        bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin() then
    raise exception 'Forbidden: admin access required'
      using errcode = '42501';
  end if;

  return query
  select
    count(*)::bigint                                            as all_count,
    count(*) filter (where p.role = 'client')::bigint           as client_count,
    count(*) filter (where p.role = 'agency')::bigint           as agency_count,
    count(*) filter (where p.role = 'photographer')::bigint     as photographer_count,
    count(*) filter (where p.role = 'vendor')::bigint           as vendor_count,
    count(*) filter (where p.role = 'admin')::bigint            as admin_count
  from public.profiles p;
end;
$$;

revoke all on function public.admin_user_role_counts() from public, anon;
grant execute on function public.admin_user_role_counts() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. RPC: public.admin_get_user_email(p_user_id)
-- ---------------------------------------------------------------------------

create or replace function public.admin_get_user_email(p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin() then
    raise exception 'Forbidden: admin access required'
      using errcode = '42501';
  end if;

  select u.email::text
    into v_email
    from auth.users u
   where u.id = p_user_id;

  return v_email;
end;
$$;

revoke all on function public.admin_get_user_email(uuid) from public, anon;
grant execute on function public.admin_get_user_email(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. RPC: public.admin_list_users(...)
-- ---------------------------------------------------------------------------

create or replace function public.admin_list_users(
  p_search              text    default null,
  p_role                text    default null,
  p_verification_status text    default null,
  p_sort                text    default 'newest',
  p_page                integer default 1,
  p_page_size           integer default 20
)
returns table (
  id                             uuid,
  full_name                      text,
  business_name                  text,
  email                          text,
  role                           public.user_role,
  city                           text,
  avatar_url                     text,
  verification_status            public.verification_status,
  verification_decision          text,
  latest_verification_request_id uuid,
  created_at                     timestamptz,
  total_count                    bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search        text := nullif(trim(coalesce(p_search, '')), '');
  v_search_like   text := null;
  v_role          text := nullif(lower(trim(coalesce(p_role, ''))), '');
  v_verification  text := nullif(lower(trim(coalesce(p_verification_status, ''))), '');
  v_sort          text := lower(trim(coalesce(p_sort, 'newest')));
  v_page          integer := greatest(1, coalesce(p_page, 1));
  v_page_size     integer := greatest(1, least(coalesce(p_page_size, 20), 100));
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin() then
    raise exception 'Forbidden: admin access required'
      using errcode = '42501';
  end if;

  if v_search is not null then
    v_search_like := '%'
      || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_')
      || '%';
  end if;

  if v_role = 'all' then
    v_role := null;
  end if;

  if v_verification = 'all' then
    v_verification := null;
  end if;

  return query
  with base as (
    select
      p.id,
      p.full_name,
      p.business_name,
      u.email::text as email,
      p.role,
      p.city,
      p.avatar_url,
      coalesce(pp.verification_status, latest_vr.status) as verification_status,
      latest_vr.decision::text as verification_decision,
      latest_vr.id as latest_verification_request_id,
      p.created_at
    from public.profiles p
    left join auth.users u
      on u.id = p.id
    left join public.photographer_profiles pp
      on pp.profile_id = p.id
    left join lateral (
      select vr.id, vr.status, vr.decision
        from public.verification_requests vr
       where vr.user_id = p.id
       order by vr.created_at desc
       limit 1
    ) latest_vr on true
  )
  select
    b.id,
    b.full_name,
    b.business_name,
    b.email,
    b.role,
    b.city,
    b.avatar_url,
    b.verification_status,
    b.verification_decision,
    b.latest_verification_request_id,
    b.created_at,
    count(*) over()::bigint as total_count
  from base b
  where
    (
      v_search_like is null
      or coalesce(b.full_name, '') ilike v_search_like escape '\'
      or coalesce(b.business_name, '') ilike v_search_like escape '\'
      or coalesce(b.email, '') ilike v_search_like escape '\'
    )
    and (
      v_role is null
      or b.role::text = v_role
    )
    and (
      v_verification is null
      or (v_verification = 'none' and b.verification_status is null)
      or (v_verification <> 'none' and b.verification_status::text = v_verification)
    )
  order by
    case
      when v_sort = 'name'
      then lower(coalesce(nullif(trim(b.full_name), ''), b.email, ''))
    end asc nulls last,
    case
      when v_sort <> 'name'
      then b.created_at
    end desc nulls last,
    b.created_at desc,
    b.id asc
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.admin_list_users(text, text, text, text, integer, integer) from public, anon;
grant execute on function public.admin_list_users(text, text, text, text, integer, integer) to authenticated, service_role;
