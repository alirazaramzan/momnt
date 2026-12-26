-- 0018_admin_gigs.sql
-- Admin Gigs directory & single-transaction moderation close (no schema changes,
-- no modifications to public.bids SELECT RLS so photographer bid privacy is
-- strictly preserved).
--
-- Adds three admin-only SECURITY DEFINER RPCs:
--   1. `public.admin_gig_status_counts()`: counts for `all`, `open`, `closed`,
--      `awarded`, and `expired`, treating any `open` gig with
--      `bid_deadline <= now()` as `expired`.
--   2. `public.admin_list_gigs(...)`: lists gigs with poster details, bid count,
--      and effective status (overdue open gigs returned as `expired`), with
--      search by title or poster name, status/city/event_type filters, and
--      20-per-page pagination.
--   3. `public.admin_close_gig(p_gig_id, p_reason)`: single-transaction admin
--      moderation action for fake or abusive open gigs. Refuses awarded,
--      closed, or expired gigs; sets gig status to `closed`, marks pending bids
--      (`submitted`, `shortlisted`) as `rejected`, and inserts in-app
--      `public.notifications` with `reason` in `payload` for both the gig owner
--      and every affected bidder. Never hard-deletes a gig.

-- ---------------------------------------------------------------------------
-- 1. RPC: public.admin_gig_status_counts()
-- ---------------------------------------------------------------------------

create or replace function public.admin_gig_status_counts()
returns table (
  all_count     bigint,
  open_count    bigint,
  closed_count  bigint,
  awarded_count bigint,
  expired_count bigint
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
  with normalized as (
    select
      case
        when g.status = 'open' and g.bid_deadline <= now() then 'expired'::public.gig_status
        else g.status
      end as effective_status
    from public.gigs g
  )
  select
    count(*)::bigint                                            as all_count,
    count(*) filter (where effective_status = 'open')::bigint    as open_count,
    count(*) filter (where effective_status = 'closed')::bigint  as closed_count,
    count(*) filter (where effective_status = 'awarded')::bigint as awarded_count,
    count(*) filter (where effective_status = 'expired')::bigint as expired_count
  from normalized;
end;
$$;

revoke all on function public.admin_gig_status_counts() from public, anon;
grant execute on function public.admin_gig_status_counts() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. RPC: public.admin_list_gigs(...)
-- ---------------------------------------------------------------------------

create or replace function public.admin_list_gigs(
  p_search     text    default null,
  p_status     text    default null,
  p_city       text    default null,
  p_event_type text    default null,
  p_page       integer default 1,
  p_page_size  integer default 20
)
returns table (
  id                   uuid,
  title                text,
  client_id            uuid,
  poster_name          text,
  poster_business_name text,
  event_type           text,
  city                 text,
  event_date           date,
  budget_min           integer,
  budget_max           integer,
  bid_deadline         timestamptz,
  bid_count            integer,
  status               public.gig_status,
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
  v_city        text := nullif(lower(trim(coalesce(p_city, ''))), '');
  v_event_type  text := nullif(lower(trim(coalesce(p_event_type, ''))), '');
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

  if v_status = 'all' then v_status := null; end if;
  if v_city = 'all' then v_city := null; end if;
  if v_event_type = 'all' then v_event_type := null; end if;

  return query
  with base as (
    select
      g.id,
      g.title,
      g.client_id,
      coalesce(nullif(trim(cp.full_name), ''), nullif(trim(cp.business_name), '')) as poster_name,
      nullif(trim(cp.business_name), '')                                          as poster_business_name,
      g.event_type,
      g.city,
      g.event_date,
      g.budget_min,
      g.budget_max,
      g.bid_deadline,
      coalesce(bid_stats.bid_count, 0)::integer                                   as bid_count,
      case
        when g.status = 'open' and g.bid_deadline <= now() then 'expired'::public.gig_status
        else g.status
      end                                                                         as effective_status,
      g.created_at
    from public.gigs g
    left join public.profiles cp
      on cp.id = g.client_id
    left join lateral (
      select count(*)::integer as bid_count
        from public.bids b
       where b.gig_id = g.id
    ) bid_stats on true
  )
  select
    b.id,
    b.title,
    b.client_id,
    b.poster_name,
    b.poster_business_name,
    b.event_type,
    b.city,
    b.event_date,
    b.budget_min,
    b.budget_max,
    b.bid_deadline,
    b.bid_count,
    b.effective_status as status,
    b.created_at,
    count(*) over()::bigint as total_count
  from base b
  where
    (
      v_search_like is null
      or b.title ilike v_search_like escape '\'
      or coalesce(b.poster_name, '') ilike v_search_like escape '\'
      or coalesce(b.poster_business_name, '') ilike v_search_like escape '\'
    )
    and (
      v_status is null
      or b.effective_status::text = v_status
    )
    and (
      v_city is null
      or lower(b.city) = v_city
    )
    and (
      v_event_type is null
      or lower(b.event_type) = v_event_type
    )
  order by
    b.created_at desc,
    b.id asc
  limit v_page_size
  offset (v_page - 1) * v_page_size;
end;
$$;

revoke all on function public.admin_list_gigs(text, text, text, text, integer, integer) from public, anon;
grant execute on function public.admin_list_gigs(text, text, text, text, integer, integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. RPC: public.admin_close_gig(p_gig_id, p_reason)
--    Single-transaction moderation close for fake/abusive open gigs.
-- ---------------------------------------------------------------------------

create or replace function public.admin_close_gig(
  p_gig_id uuid,
  p_reason text
)
returns table (
  gig_id                    uuid,
  gig_title                 text,
  client_id                 uuid,
  rejected_bid_count        integer,
  rejected_photographer_ids uuid[],
  reason                    text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_gig                       record;
  v_reason                    text := nullif(trim(coalesce(p_reason, '')), '');
  v_admin_id                  uuid := (select auth.uid());
  v_rejected_bid_count        integer := 0;
  v_rejected_photographer_ids uuid[] := '{}';
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    raise exception 'Forbidden: admin access required'
      using errcode = '42501';
  end if;

  if v_reason is null or char_length(v_reason) < 5 then
    raise exception 'Enter a closure reason of at least 5 characters'
      using errcode = '22023';
  end if;

  if char_length(v_reason) > 500 then
    raise exception 'Closure reason must be 500 characters or fewer'
      using errcode = '22023';
  end if;

  -- Lock the gig row first.
  select g.*
    into v_gig
    from public.gigs g
   where g.id = p_gig_id
     for update;

  if not found then
    raise exception 'Gig not found'
      using errcode = 'P0002';
  end if;

  if v_gig.status = 'awarded' then
    raise exception 'Awarded gigs cannot be closed'
      using errcode = '22023';
  end if;

  if v_gig.status = 'closed' then
    raise exception 'This gig is already closed'
      using errcode = '22023';
  end if;

  if v_gig.status = 'expired' or (v_gig.status = 'open' and v_gig.bid_deadline <= now()) then
    raise exception 'Expired gigs cannot be closed'
      using errcode = '22023';
  end if;

  -- Lock all bids on this gig in deterministic order.
  perform 1
    from public.bids b
   where b.gig_id = v_gig.id
   order by b.id
     for update;

  -- 1. Close the gig (never hard-delete).
  update public.gigs g
     set status = 'closed',
         updated_at = now()
   where g.id = v_gig.id;

  -- 2. Notify the gig owner (if account still exists) with the reason in payload.
  if v_gig.client_id is not null then
    insert into public.notifications (user_id, type, payload)
    values (
      v_gig.client_id,
      'gig_closed_by_admin',
      jsonb_build_object(
        'gig_id', v_gig.id,
        'gig_title', v_gig.title,
        'reason', v_reason,
        'closed_by', v_admin_id,
        'title', 'Gig closed by Momnt',
        'message', 'Your gig "' || v_gig.title || '" was closed by a Momnt admin. Reason: ' || v_reason,
        'href', '/client/gigs/' || v_gig.id::text
      )
    );
  end if;

  -- 3. Reject all pending bids (`submitted`, `shortlisted`) and notify every affected bidder.
  with rejected_bids as (
    update public.bids b
       set status = 'rejected',
           updated_at = now()
     where b.gig_id = v_gig.id
       and b.status in ('submitted', 'shortlisted')
    returning b.id, b.photographer_id
  ),
  inserted_notifs as (
    insert into public.notifications (user_id, type, payload)
    select
      rb.photographer_id,
      'gig_closed_by_admin',
      jsonb_build_object(
        'gig_id', v_gig.id,
        'gig_title', v_gig.title,
        'bid_id', rb.id,
        'reason', v_reason,
        'closed_by', v_admin_id,
        'title', 'Gig closed by Momnt',
        'message', 'The gig "' || v_gig.title || '" was closed by a Momnt admin and pending bids were closed. Reason: ' || v_reason,
        'href', '/photographer/bids'
      )
    from rejected_bids rb
    where rb.photographer_id is not null
  )
  select
    count(*)::integer,
    coalesce(
      array_agg(distinct rb.photographer_id) filter (where rb.photographer_id is not null),
      '{}'::uuid[]
    )
    into v_rejected_bid_count, v_rejected_photographer_ids
  from rejected_bids rb;

  return query
  select
    v_gig.id,
    v_gig.title,
    v_gig.client_id,
    v_rejected_bid_count,
    v_rejected_photographer_ids,
    v_reason;
end;
$$;

revoke all on function public.admin_close_gig(uuid, text) from public, anon;
grant execute on function public.admin_close_gig(uuid, text) to authenticated, service_role;
