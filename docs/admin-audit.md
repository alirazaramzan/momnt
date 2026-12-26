# Momnt Admin Portal Audit

Generated from a read-only inspection of `app/(admin)`, `components/`, `lib/`, `supabase/migrations/0001`–`0014`, and `lib/database.types.ts` (base commit `4b581f8` on `feature/brand-revamp`).

---

## 1. Admin Portal Pages & Components (`/admin/users`, `/admin/bookings`, `/admin/gigs`)

### Shared Admin Shell (Built)
- `app/(admin)/admin/layout.tsx` wraps every `/admin/*` route in `<Suspense>` + `<PortalSessionGuard allowedRoles={["admin"]} portalPath="/admin" portalName="Admin" navItems={ADMIN_NAV_ITEMS}>`.
- `lib/supabase/proxy.ts` enforces server-side session & role routing for `/admin` and all `/admin/*` subpaths (`portalPrefixForPath`).
- `components/layout/nav-config.ts` (`ADMIN_NAV_ITEMS`) links to six admin tabs:
  - `/admin` — **Verification queue** (built: `app/(admin)/admin/page.tsx`, `AdminQueueClient.tsx`, `/admin/verification/[id]/page.tsx`, `AdminReviewClient.tsx`)
  - `/admin/users` — **Users** (**missing**)
  - `/admin/bookings` — **Bookings** (**missing**)
  - `/admin/gigs` — **Gigs** (**missing**)
  - `/admin/courses` — **Courses** (missing, out of scope here)
  - `/admin/reports` — **Reports** (missing, out of scope here)

### Status by Route

| Route | Status | Existing Files | Mock Data Present | Expected Data Shape |
| :--- | :--- | :--- | :--- | :--- |
| `/admin/users` (and `/admin/users/[id]`) | **Missing** (404) | None under `app/(admin)/admin/users`. Only referenced in `ADMIN_NAV_ITEMS`. | **None.** No `lib/mock/users.ts` exists. | **List:** `id`, `fullName`, `email` (from `auth.users`), `role` (`user_role`), `city`, `businessName` (agency), `verificationStatus` (`pending \| under_review \| verified \| rejected \| null`), `latestVerificationRequestId`, `createdAt`, plus role tab counts (`all`, `client`, `agency`, `photographer`, `vendor`, `admin`) and pagination (`page`, `pageSize=20`, `totalCount`, `totalPages`). **Detail:** full `profiles` row + `email`, agency `business_name`, photographer `photographer_profiles` + `portfolio_images` + `packages`, user's `bookings` (as client or photographer), `gigs` (as client), `bids` (as photographer), latest/historical `verification_requests` link(s), and deletion blocker counts (`active_bookings`, `gigs_in_progress`). |
| `/admin/bookings` | **Missing** (404) | None under `app/(admin)/admin/bookings`. Only referenced in `ADMIN_NAV_ITEMS`. | `lib/mock/bookings.ts` (`MOCK_BOOKINGS`) & `lib/types/index.ts` (`Booking`) exist for prototype reference (not wired to admin). Note: prototype `BookingStatus` uses `"deposit"` instead of DB `"deposit_paid"` and omits `"rejected"` / `"cancelled"`. Live booking enrichment already exists in `lib/booking/queries.ts` (`EnrichedBookingItem`). | Rows from `public.bookings` joined with `client` & `photographer` profile names/cities, `packages` details, `price`, `deposit_amount`, `status` (all 8 DB `booking_status` values), `source_gig_id`, counter-proposal fields (`proposed_date`, `proposed_package_id`, `proposal_note`), and cancellation audit (`cancellation_reason`, `cancelled_by`, `cancelled_at`). |
| `/admin/gigs` | **Missing** (404) | None under `app/(admin)/admin/gigs`. Only referenced in `ADMIN_NAV_ITEMS`. | `lib/mock/gigs.ts` (`MOCK_GIGS`) & `lib/types/index.ts` (`Gig`, `Bid`) exist for prototype reference (not wired to admin; omit DB `gig_status` and `reference_images`). Live gig queries exist in `lib/gigs/queries.ts`. | Rows from `public.gigs` joined with `client` profile, `status` (`open \| closed \| awarded \| expired`), `budget_min`/`budget_max`, `bid_deadline`, `reference_images`, bid count & `public.bids` list (with photographer details, `price`, `status`, `package_id`, `portfolio_image_ids`), and linked `bookings.source_gig_id` if awarded. |

---

## 2. Reusable Verification Queue UI Components & Patterns

The Verification queue (`app/(admin)/admin/page.tsx`, `AdminQueueClient.tsx`, `app/(admin)/admin/verification/[id]/page.tsx`, `AdminReviewClient.tsx`) establishes the exact admin UI grammar that `/admin/users`, `/admin/bookings`, and `/admin/gigs` should reuse without restyling:

| Category | Component / Utility | File | Usage in Verification Queue |
| :--- | :--- | :--- | :--- |
| Page header | `SectionHeader` | `components/patterns/SectionHeader.tsx` | Bodoni Moda title + slate lede + optional right action slot (`withBrassHairline` optional). |
| Filter tabs | `Tabs`, `TabsList`, `TabsTrigger` | `components/ui/tabs.tsx` | Controlled horizontal tab bar with `border-brass` active underline and inline counts (`Pending (N)`, `All (N)`). |
| List cards | `Card` | `components/ui/card.tsx` | Stacked `p-6 space-y-4` cards: left block (`font-display text-[24px]` title + status/role `Chip`s + `·`-separated metadata line in `text-xs text-slate tabular-nums` + optional summary), right action `Button`, and bottom `pt-3 border-t border-[#CFCFCB]` metadata footer strip. |
| Detail key-value card | `Card` + `<dl>` | `AdminReviewClient.tsx` | `Card className="p-6 space-y-4"` with `h2` (`text-[18px] leading-[26px] font-semibold text-midnight`) and `<dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">` rows (`grid-cols-1 sm:grid-cols-3`). |
| Status & role pills | `Chip` | `components/ui/chip.tsx` | `variant="verified"` (green, `dot`) for verified/approved; `variant="brass-outline"` (`dot`) for pending/under review; `variant="neutral"` (`dot` or `size="sm"`) for more info / role badges; `variant="alert"` (`dot`) for rejected/cancelled. |
| Buttons | `Button` | `components/ui/button.tsx` | `variant="primary"`, `"secondary"`, `"destructive"`, `"quiet"`; `size="sm" | "md"`; `loading` spinner prop. |
| Inputs & filters | `Input`, `Select`, `Label`, `Textarea` | `components/ui/` | Form inputs, search fields, dropdown filters, and review notes. |
| Empty / loading / error | `EmptyState`, `Skeleton`, `Card role="alert"` | `components/patterns/EmptyState.tsx`, `components/ui/skeleton.tsx` | Single-line `EmptyState` with optional reset action; `<Suspense fallback={<...Skeleton />}>` required for `cacheComponents: true`; error `Card` with `role="alert"`. |
| Dialogs & toasts | `Dialog*`, `Toast` | `components/ui/dialog.tsx`, `components/ui/toast.tsx` | Modal confirmation dialog (matching `DangerZoneSection` in `app/_settings/SettingsClient.tsx`) and fixed bottom-right `Toast` (`variant="verified" | "alert"`). |
| Avatars & names | `Avatar`, `initials`, `partyName` | `components/ui/avatar.tsx`, `lib/profiles/display.ts` | Profile avatar with initials fallback; `"Deleted user"` display for `NULL` foreign keys after account deletion. |
| Admin server auth | `requireAdmin()` | `lib/verification/admin-auth.ts` | Verifies BOTH `supabase.rpc("is_admin")` AND `profiles.role === "admin"` on every admin query and Server Action. |

---

## 3. Database Schema, Enums, RLS Policies, Triggers & Functions

### Enums (`0001_core_schema.sql`, `lib/database.types.ts`)
- `public.user_role`: `'client' | 'agency' | 'photographer' | 'vendor' | 'admin'`
- `public.verification_status`: `'pending' | 'under_review' | 'verified' | 'rejected'`
- `public.booking_status`: `'requested' | 'accepted' | 'deposit_paid' | 'shoot_done' | 'delivered' | 'completed' | 'rejected' | 'cancelled'`
- `public.gig_status`: `'open' | 'closed' | 'awarded' | 'expired'`
- `public.bid_status`: `'submitted' | 'shortlisted' | 'awarded' | 'rejected'`
- `public.availability_status`: `'available' | 'booked' | 'unavailable'`

> **Suspend / Ban check:** Neither `public.profiles` nor any other table has a `suspended`, `banned`, `disabled`, or `deleted_at` column. Suspend/ban is **not** supported by the schema and must not be added.

---

### Table-by-Table Reference

#### 3.1 `public.profiles`
- **Columns:** `id` (`uuid` PK -> `auth.users(id)` `ON DELETE CASCADE`), `role` (`user_role`, default `'client'`), `full_name` (`text`), `phone` (`text`), `city` (`text`), `avatar_url` (`text`), `business_name` (`text`, agency accounts only), `created_at` (`timestamptz`), `updated_at` (`timestamptz`). *(Email is **not** stored here; it lives in `auth.users.email`.)*
- **Indexes:** `profiles_role_idx`, `profiles_city_idx`, `profiles_city_lower_idx` (`0006`).
- **RLS Policies (`0002`):**
  - `SELECT` (`authenticated`): `"profiles: users read their own row"` (`id = (select auth.uid())`)
  - `SELECT` (`authenticated`): `"profiles: admins read all rows"` (`public.is_admin()`)
  - `UPDATE` (`authenticated`): `"profiles: users update their own row"` (`id = (select auth.uid())`)
  - `INSERT` / `DELETE`: none (inserts via `on_auth_user_created` trigger; deletes via `auth.users` service-role deletion).
- **Triggers & Functions:**
  - `set_updated_at` (`BEFORE UPDATE`, `0001`)
  - `prevent_role_change` (`BEFORE UPDATE`, `0002`): blocks `role` updates from `anon` / `authenticated`
  - `guard_profile_deletion` (`BEFORE DELETE`, `0005`): calls `public.account_deletion_blockers(old.id)` (`SECURITY DEFINER`, execute granted to `service_role` only); raises `P0001` (`'Finish or cancel your active bookings first'`) if `active_bookings > 0` or `gigs_in_progress > 0`
  - `on_auth_user_created` -> `public.handle_new_user()` (`AFTER INSERT` on `auth.users`, `0001`, updated `0014`): copies `full_name`, `role` (rejecting `'admin'` -> `'client'`), and `business_name` (for `'agency'`, truncated to 120 chars)
  - View `public.profiles_public` (`0002`): `security_invoker = false`, returns safe columns (`id, role, full_name, city, avatar_url, business_name, created_at`) to `authenticated` for photographers, vendors, and booking counterparties.
  - Helper RPCs (`0002`): `public.is_admin()`, `public.current_user_role()`.

#### 3.2 `public.photographer_profiles`
- **Columns:** `profile_id` (`uuid` PK -> `profiles(id)` `ON DELETE CASCADE`), `bio` (`text`), `specializations` (`text[]`, default `'{}'`), `styles` (`text[]`, default `'{}'`), `social_links` (`jsonb`, default `'{}'`), `years_experience` (`integer`, check `0..80`), `is_videographer` (`boolean`, default `false`), `verification_status` (`verification_status`, default `'pending'`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).
- **RLS Policies (`0002`):**
  - `SELECT` (`anon`, `authenticated`): `"photographer_profiles: public reads verified, owner and admin read all"` (`verification_status = 'verified' OR profile_id = (select auth.uid()) OR public.is_admin()`)
  - `INSERT` (`authenticated`): `"photographer_profiles: photographers create their own, as pending"`
  - `UPDATE` / `DELETE` (`authenticated`): owner only (`profile_id = (select auth.uid())`)
- **Triggers & Functions:**
  - `set_updated_at` (`BEFORE UPDATE`, `0001`)
  - `protect_verification_status` (`BEFORE UPDATE`, `0002`): blocks `verification_status` edits by `anon` / `authenticated`
  - `public.is_verified_photographer(uuid)` (`0002`)
  - View `public.photographer_search_cards` (`0006`, updated `0013`) and RPCs `public.search_photographers(...)`, `public.get_photographers_for_compare(uuid[], date)` (`0006`, updated `0013`).
- **Related photographer tables:**
  - `public.portfolio_images` (`0001`, `0002`): `SELECT` allows verified photographers, owners, and `public.is_admin()`.
  - `public.packages` (`0001`, `0002`, `0013` `price > 0`): `SELECT` allows verified photographers, owners, and `public.is_admin()`.
  - `public.availability` (`0001`, `0002`, `0007`): `SELECT` is `using (true)` for `anon`/`authenticated`; `protect_booked_availability` trigger prevents clearing booked dates.

#### 3.3 `public.verification_requests`
- **Columns:** `id` (`uuid` PK), `user_id` (`uuid` -> `profiles(id)` `ON DELETE CASCADE`), `role_requested` (`user_role`, check in `('photographer', 'vendor')`), `cnic_front_path` (`text`, folder check `user_id || '/'` in `0008`), `cnic_back_path` (`text`, folder check `user_id || '/'` in `0008`), `status` (`verification_status`, default `'pending'`), `admin_note` (`text`), `reviewed_by` (`uuid` -> `profiles(id)` `ON DELETE SET NULL`), `reviewed_at` (`timestamptz`), `submitted_details` (`jsonb`, default `'{}'`, added `0008`), `decision` (`text`, check in `('approved', 'rejected', 'more_info_requested')`, added `0008`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).
- **Indexes:** `verification_requests_user_id_idx`, `verification_requests_status_idx`, unique partial index `verification_requests_one_open_per_user` (`where status in ('pending', 'under_review')`).
- **RLS Policies (`0002`, updated `0008`):**
  - `SELECT` (`authenticated`): `"verification_requests: owners and admins read"` (`user_id = (select auth.uid()) OR public.is_admin()`)
  - `INSERT` (`authenticated`): `"verification_requests: owners submit their own"` (`0008` requires `decision is null`, `status = 'pending'`, no review fields)
  - `UPDATE` (`authenticated`): `"verification_requests: admins update"` (`public.is_admin()`)
  - `DELETE`: none.
- **Storage (`0003`):** Private bucket `verification-docs` has `"verification-docs: admins read all"` (`bucket_id = 'verification-docs' AND public.is_admin()`).
- **Triggers & Functions:**
  - `set_updated_at` (`BEFORE UPDATE`, `0001`)
  - `stamp_verification_review` (`BEFORE UPDATE`, `0002`, updated `0008`): prevents altering submitted fields during review; stamps `reviewed_at := now()` and `reviewed_by := auth.uid()` on status/decision/admin_note change
  - `sync_photographer_verification` (`AFTER INSERT OR UPDATE`, `0002`, updated `0008`): `SECURITY DEFINER`, syncs `photographer_profiles.verification_status` whenever `role_requested = 'photographer'`.

#### 3.4 `public.bookings`
- **Columns:** `id` (`uuid` PK), `client_id` (`uuid` nullable -> `profiles(id)` `ON DELETE SET NULL` per `0005`), `photographer_id` (`uuid` nullable -> `photographer_profiles(profile_id)` `ON DELETE SET NULL` per `0005`), `package_id` (`uuid` -> `packages(id)` `ON DELETE SET NULL`), `event_type` (`text`), `event_date` (`date`), `start_time` (`time`), `location` (`text`), `duration_hours` (`integer`), `guests` (`integer`), `budget` (`integer`), `requirements` (`text`), `status` (`booking_status`, default `'requested'`), `source_gig_id` (`uuid` -> `gigs(id)` `ON DELETE SET NULL`, unique when not null per `0009`), `price` (`integer`, `0007`), `deposit_amount` (`integer`, `0007`), `proposed_date` (`date`, `0007`), `proposed_package_id` (`uuid` -> `packages(id)` `ON DELETE SET NULL`, `0007`), `proposal_note` (`text`, `0007`), `cancellation_reason` (`text`, 1..300 chars when set, `0014`), `cancelled_by` (`uuid` -> `profiles(id)` `ON DELETE SET NULL`, `0014`), `cancelled_at` (`timestamptz`, `0014`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).
- **Constraints / Indexes:** `bookings_not_self_chk`, `bookings_one_committed_per_photographer_date` (`0007`), `bookings_one_per_source_gig_idx` (`0009`), `bookings_cancellation_reason_len_chk` (`0014`), `bookings_cancellation_fields_only_when_cancelled_chk` (`0014`).
- **RLS Policies (`0002`):**
  - `SELECT` (`authenticated`): `"bookings: participants and admins read"` (`client_id = (select auth.uid()) OR photographer_id = (select auth.uid()) OR public.is_admin()`)
  - `INSERT` (`authenticated`): `"bookings: clients create requests"`
  - `UPDATE` (`authenticated`): `"bookings: participants update"` (participants only; admins do not have an UPDATE policy)
  - `DELETE`: none.
- **Triggers & Functions:**
  - `set_updated_at` (`BEFORE UPDATE`, `0001`)
  - `prepare_booking_insert` (`BEFORE INSERT`, `0007`, updated `0009`, `0011`, `0013`): checks photographer verified, advisory-locks date, checks availability/conflicts, derives server `price` & 25% `deposit_amount`
  - `enforce_booking_update` (`BEFORE UPDATE`, `0002`, updated `0005`, `0007`, `0013`, `0014`): guards party immutability (allowing trusted `ON DELETE SET NULL`), counter-proposal rules, status transition matrix, advisory lock on accept, mandatory cancellation reason & post-cancel immutability
  - `sync_availability_on_booking` (`AFTER INSERT OR UPDATE`, `0007`): syncs `availability` to `'booked'` on commit and back to `'available'` on cancel/reject.

#### 3.5 `public.gigs`
- **Columns:** `id` (`uuid` PK), `client_id` (`uuid` nullable -> `profiles(id)` `ON DELETE SET NULL` per `0005`), `title` (`text`), `event_type` (`text`), `event_date` (`date`), `city` (`text`), `hours` (`integer`), `budget_min` (`integer`), `budget_max` (`integer`), `description` (`text`), `bid_deadline` (`timestamptz`), `status` (`gig_status`, default `'open'`), `reference_images` (`text[]`, default `'{}'`, max 10, folder check per `0004`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).
- **RLS Policies (`0002`):**
  - `SELECT` (`authenticated`): `"gigs: verified photographers read open, owner, bidders and admins"` (includes `public.is_admin()`)
  - `INSERT` (`authenticated`): `"gigs: clients create their own"`
  - `UPDATE` (`authenticated`): `"gigs: owners update their own"` (owners only; admins do not have an UPDATE policy)
  - `DELETE`: none.
- **Storage (`0003`, updated `0013`):** `gig-references` bucket `SELECT` uses `public.can_read_gig_reference(name)`, which explicitly includes `public.is_admin()`.
- **Triggers & Functions:**
  - `set_updated_at` (`BEFORE UPDATE`, `0001`)
  - `enforce_gig_update` (`BEFORE UPDATE`, `0002`): API users can only close an open gig (`open -> closed`)
  - `public.owns_gig(uuid)`, `public.gig_open_for_bids(uuid)` (`0002`), `public.owns_gig_folder(text)` (`0003`), `public.paths_in_folder(text[], text)` (`0004`), `public.can_read_gig_reference(text)` (`0013`)
  - `public.expire_overdue_gigs()` (`0009`, `SECURITY DEFINER`, executable by `authenticated` & `service_role`)
  - `public.award_gig_bid(uuid, uuid, uuid)` (`0009`, fixed `0010`, hardened `0013`, `service_role` only).

#### 3.6 `public.bids`
- **Columns:** `id` (`uuid` PK), `gig_id` (`uuid` -> `gigs(id)` `ON DELETE CASCADE`), `photographer_id` (`uuid` nullable -> `photographer_profiles(profile_id)` `ON DELETE SET NULL` per `0005`), `price` (`integer >= 0`), `message` (`text`), `package_id` (`uuid` -> `packages(id)` `ON DELETE SET NULL`), `status` (`bid_status`, default `'submitted'`), `portfolio_image_ids` (`uuid[]`, default `'{}'`, max 6 per `0009`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`). Unique `(gig_id, photographer_id)`.
- **RLS Policies (`0002`):**
  - `SELECT` (`authenticated`): `"bids: own bids, gig owner and admins read"` (`photographer_id = (select auth.uid()) OR public.owns_gig(gig_id) OR public.is_admin()`)
  - `INSERT` (`authenticated`): `"bids: verified photographers bid on open gigs"`
  - `UPDATE` (`authenticated`): `"bids: bidder and gig owner update"`
  - `DELETE`: none.
- **Triggers & Functions:**
  - `set_updated_at` (`BEFORE UPDATE`, `0001`)
  - `enforce_bid_update` (`BEFORE UPDATE`, `0002`, updated `0005`, `0009`): enforces bidder vs gig owner update fields, allows `submitted <-> shortlisted` toggle, allows trusted `ON DELETE SET NULL`
  - `validate_bid_portfolio_samples` (`BEFORE INSERT OR UPDATE`, `0009`): deduplicates and validates ownership of up to 6 `portfolio_image_ids`
  - `public.has_bid_on_gig(uuid)` (`0002`).

#### 3.7 `public.notifications`
- **Columns:** `id` (`uuid` PK), `user_id` (`uuid` -> `profiles(id)` `ON DELETE CASCADE`), `type` (`text`), `payload` (`jsonb`, default `'{}'`), `read_at` (`timestamptz`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).
- **RLS Policies (`0002`):**
  - `SELECT` (`authenticated`): `"notifications: users read their own"` (`user_id = (select auth.uid())`) — **no `is_admin()` policy**.
  - `UPDATE` (`authenticated`): `"notifications: users update their own"`, column-restricted (`grant update (read_at) on public.notifications to authenticated`).
  - `INSERT` / `DELETE`: none (created by service role or triggers).
- **Triggers & Functions:** `set_updated_at` (`BEFORE UPDATE`, `0001`).

---

## 4. `is_admin()` Read Access Matrix & What Is Missing

| Table / Resource | `is_admin()` Read Access Today? | Policy / Mechanism | What Is Missing |
| :--- | :---: | :--- | :--- |
| `public.profiles` | **Yes** | `"profiles: admins read all rows"` (`0002`) | Does not include `email` (stored in `auth.users`). |
| `public.photographer_profiles` | **Yes** | `"photographer_profiles: public reads verified, owner and admin read all"` (`0002`) | None for read. |
| `public.verification_requests` | **Yes** | `"verification_requests: owners and admins read"` (`0002`) + `"verification-docs: admins read all"` (`0003`) | None for read. |
| `public.bookings` | **Yes** | `"bookings: participants and admins read"` (`0002`) | None for read. *(Note: admin has no UPDATE/cancel policy; if future `/admin/bookings` needs admin actions, add explicit server/policy support then.)* |
| `public.gigs` | **Yes** | `"gigs: verified photographers read open, owner, bidders and admins"` (`0002`) + `can_read_gig_reference()` (`0013`) | None for read. *(Note: admin has no UPDATE/close policy yet.)* |
| `public.bids` | **Yes** | `"bids: own bids, gig owner and admins read"` (`0002`) | None for read. |
| `public.notifications` | **No** | Only `"notifications: users read their own"` (`0002`) | **Missing RLS SELECT policy** for `public.is_admin()`. Add `"notifications: admins read all"` in the next numbered migration. |
| `auth.users` (`email`) | **No (SQL / anon / authenticated)** | `auth.users` is not exposed via PostgREST. Currently `loadAdminVerificationDetail` uses `createAdminClient().auth.admin.getUserById()` for single-user lookup. | **Missing server-side admin query RPC** (gated by `public.is_admin()`) to join `public.profiles` + `auth.users.email` + `photographer_profiles` + latest `verification_requests` for SQL search by name or email, role/verification filtering, sorting, 20/page pagination, and role tab counts (`all`, `client`, `agency`, `photographer`, `vendor`, `admin`) without loading all auth users into JS memory. |
| Supporting tables (`portfolio_images`, `packages`, `availability`, `reviews`) | **Yes** | `is_admin()` on `portfolio_images` & `packages` (`0002`); public read on `availability` & `reviews` (`0002`). | None for read. |
