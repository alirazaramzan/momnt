# Momnt Backend Architecture Summary (FYP-I)

Technical reference for the Momnt backend — a verified photography marketplace platform for Pakistan built on **Next.js 16 (App Router)**, **TypeScript**, **Zod**, **Supabase (PostgreSQL, Auth, Storage, Row Level Security)**, and **Resend**, deployed on **Vercel**.

All schema definitions, policies, triggers, and flows below reflect the implemented codebase across migrations `0001` through `0012` (`supabase/migrations/`) and server modules (`lib/`, `app/`, `proxy.ts`).

---

## 1. Architecture Overview

Momnt uses a **server-first, database-enforced architecture**. Presentational UI components never query the database directly with privileged credentials; instead, mutations and protected reads pass through Next.js Server Components, Server Actions, and Route Handlers backed by PostgreSQL Row Level Security (RLS), database triggers, and transactional RPCs.

### System Architecture Diagram

```mermaid
flowchart TB
    subgraph ClientLayer["Client Layer (Browser)"]
        UI["Next.js App Router UI<br/>(Public, Client/Agency, Photographer, Vendor, Admin)"]
        Worker["Client Web Worker<br/>(Preview Lab RAW/JPEG Extractor)"]
    end

    subgraph EdgeLayer["Next.js Server Layer (Vercel)"]
        Proxy["proxy.ts -> lib/supabase/proxy.ts<br/>(Session Refresh & Role-Based Portal Guard)"]
        RSC["Server Components & Queries<br/>(lib/*/queries.ts, lib/search/*)"]
        Actions["Server Actions + Zod Validation<br/>(auth, booking, verification, gigs)"]
        Routes["Route Handlers<br/>(/auth/callback, /api/cron/expire-gigs, /api/health)"]
        EmailMod["Email & Notification Dispatcher<br/>(lib/email/* via Next.js after())"]
    end

    subgraph SupabaseLayer["Supabase Platform"]
        Auth["Supabase Auth (GoTrue)<br/>(PKCE/OTP, JWT Cookies, on_auth_user_created)"]
        subgraph Postgres["PostgreSQL (public schema)"]
            RLS["Row Level Security + SECURITY DEFINER Helpers"]
            Tables["11 Core Tables + 6 Enums + 2 Security-Barrier Views"]
            Triggers["BEFORE/AFTER Triggers & Transactional RPCs<br/>(award_gig_bid, search_photographers, expire_overdue_gigs)"]
        end
        Storage["Supabase Storage (5 Buckets)<br/>(portfolio, avatars, verification-docs, gig-references, preview-lab)"]
    end

    Resend["Resend API<br/>(Transactional Email / Dev Console Fallback)"]

    UI --> Proxy
    Proxy --> Auth
    Proxy --> RSC
    Proxy --> Actions
    Proxy --> Routes

    RSC -- "RLS-scoped client<br/>(anon key + user JWT)" --> RLS
    Actions -- "RLS-scoped client<br/>(default path)" --> RLS
    Actions -- "Service-role client<br/>(award_gig_bid, deletion, notifications)" --> Triggers
    Routes -- "PKCE / OTP exchange" --> Auth
    Routes -- "Service-role client<br/>(cron expiry)" --> Triggers

    RLS --> Tables
    Tables <--> Triggers
    Auth -- "handle_new_user trigger" --> Tables

    Actions -- "RLS-scoped upload / signed URLs" --> Storage
    Worker -- "Direct PUT via signed upload URL" --> Storage

    Actions --> EmailMod
    EmailMod -- "Non-blocking email" --> Resend
    EmailMod -- "Service-role INSERT" --> Tables
```

### Core Architectural Layers

| Layer | Location | Responsibility |
| :--- | :--- | :--- |
| **Session Proxy & Portal Guard** | `proxy.ts`, `lib/supabase/proxy.ts` | Runs on every matched request (Next.js 16 replacement for `middleware.ts`). Calls `supabase.auth.getUser()` to refresh auth cookies and enforces role-to-portal routing (`/client`, `/photographer`, `/vendor`, `/admin`) by reading `public.profiles.role` from the database. |
| **Supabase Client Boundary** | `lib/supabase/server.ts`, `lib/supabase/client.ts`, `lib/supabase/admin.ts` | Separates RLS-scoped user clients (`NEXT_PUBLIC_SUPABASE_ANON_KEY` + HTTP-only cookies) from the `server-only` service-role client (`SUPABASE_SERVICE_ROLE_KEY`). The `server-only` import causes build failure if the admin client is ever imported into client bundles. |
| **Validation Layer** | `lib/validators/*.ts` | Strict **Zod v4** schemas validate every Server Action payload on the server (auth, booking, gigs/bids, packages, portfolio, profile, verification, preview-lab), including magic-byte image sniffing (`sniffImageType`) for CNIC uploads. Client-calculated prices or roles are never trusted. |
| **Domain Actions & Queries** | `app/(auth)/actions.ts`, `lib/booking/`, `lib/verification/`, `lib/gigs/`, `lib/search/`, `lib/account/` | Feature-scoped Server Actions and read queries using generated types (`lib/database.types.ts`). Sensitive multi-table transitions delegate atomicity to PostgreSQL functions and triggers. |
| **Route Handlers** | `app/auth/callback/route.ts`, `app/api/cron/expire-gigs/route.ts`, `app/api/health/route.ts` | Handles Supabase PKCE/OTP email callbacks, bearer-protected cron expiry sweeps (`CRON_SECRET`) for overdue gigs, and Supabase connectivity checks. |
| **Database Layer** | `supabase/migrations/0001`–`0012` | Versioned, append-only SQL migrations defining 11 tables, 6 enums, 2 security-barrier views, 5 storage buckets, RLS policies, state-machine triggers, and RPC functions. |
| **Notifications & Email** | `lib/email/send.ts`, `lib/email/notifications.ts`, `lib/email/templates.ts` | Dispatches transactional emails via **Resend** (falling back to structured console output in dev mode when `RESEND_API_KEY` is absent) and writes matching rows into `public.notifications`. Executed non-blockingly via Next.js `after()` so email errors never break auth, bookings, or gig awards. |

### Key Backend Design Decisions

1. **Identity & Role Model**: `public.profiles.id` is a 1:1 primary/foreign key to `auth.users.id`, and `public.photographer_profiles.profile_id` reuses that same UUID. This allows RLS predicates across all tables to compare `photographer_id = (select auth.uid())` directly without extra joins. Roles are `client`, `agency`, `photographer`, `vendor`, and `admin`; self-service signup accepts only the first four, while `admin` accounts are promoted manually via SQL/service role.
2. **Server-Derived Pricing & Mock Payments**: All monetary values are stored in whole Pakistani Rupees (`integer`, PKR). On booking creation and counter-proposal acceptance, `prepare_booking_insert()` and `enforce_booking_update()` derive `price` from `public.packages` (or the winning `public.bids.price` for gig-awarded bookings) and compute the 25% mock `deposit_amount` (rounded to the nearest 1,000 PKR) inside PostgreSQL.
3. **Race-Free Double-Booking Prevention**: A partial unique index (`bookings_one_committed_per_photographer_date`) guarantees at most one committed booking (`accepted`, `deposit_paid`, `shoot_done`, `delivered`, `completed`) per photographer per date, paired with triggers that synchronize `public.availability` automatically.
4. **History-Preserving Account Deletion** (`0005_account_deletion.sql`, `lib/account/delete-account.ts`): Deleting an account is blocked by `guard_profile_deletion` / `account_deletion_blockers()` if active bookings or in-progress awarded gigs exist. Once clear, `gigs.client_id`, `bookings.client_id`, `bookings.photographer_id`, `bids.photographer_id`, and `reviews` party references use `ON DELETE SET NULL` so counterparties retain completed history ("Deleted user"), while storage folders are cleaned up best-effort.
5. **Storage Bucket Segmentation**: Five Supabase Storage buckets enforce 5 MB file limits, MIME type allowlists, and folder-prefix RLS (`{user_id}/` or `{gig_id}/`):
   - **Public buckets** (served by public URL, no public directory listing): `portfolio`, `avatars`.
   - **Private buckets** (signed URLs only): `verification-docs` (CNIC front/back, 120s signed URLs for admins), `gig-references` (client moodboards readable by owner + verified photographers), `preview-lab` (JPEG-only previews uploaded directly from browser Web Worker via signed upload URLs).

---

## 2. Entity-Relationship (ER) Diagram

The schema consists of **11 tables** in `public` anchored to Supabase's `auth.users` table, supported by **6 PostgreSQL enums** (`user_role`, `verification_status`, `booking_status`, `gig_status`, `bid_status`, `availability_status`).

```mermaid
erDiagram
    auth_users {
        uuid id PK
        text email
        jsonb raw_user_meta_data
    }

    profiles {
        uuid id PK,FK "refs auth.users"
        user_role role
        text full_name
        text phone
        text city
        text avatar_url
        text business_name
        timestamptz created_at
        timestamptz updated_at
    }

    photographer_profiles {
        uuid profile_id PK,FK "refs profiles"
        text bio
        text_array specializations
        text_array styles
        jsonb social_links
        integer years_experience
        boolean is_videographer
        verification_status verification_status
        timestamptz created_at
        timestamptz updated_at
    }

    portfolio_images {
        uuid id PK
        uuid photographer_id FK
        text storage_path
        text caption
        integer sort_order
        timestamptz created_at
        timestamptz updated_at
    }

    packages {
        uuid id PK
        uuid photographer_id FK
        text name
        integer price "PKR"
        integer hours
        integer num_photographers
        integer edited_photos
        integer delivery_days
        jsonb addons
        timestamptz created_at
        timestamptz updated_at
    }

    availability {
        uuid id PK
        uuid photographer_id FK
        date date UK "unique with photographer_id"
        availability_status status
        timestamptz created_at
        timestamptz updated_at
    }

    gigs {
        uuid id PK
        uuid client_id FK "nullable ON DELETE SET NULL"
        text title
        text event_type
        date event_date
        text city
        integer hours
        integer budget_min "PKR"
        integer budget_max "PKR"
        text description
        text_array reference_images "max 10"
        timestamptz bid_deadline
        gig_status status
        timestamptz created_at
        timestamptz updated_at
    }

    bids {
        uuid id PK
        uuid gig_id FK
        uuid photographer_id FK "nullable ON DELETE SET NULL"
        uuid package_id FK "nullable"
        integer price "PKR"
        text message
        uuid_array portfolio_image_ids "max 6"
        bid_status status
        timestamptz created_at
        timestamptz updated_at
    }

    bookings {
        uuid id PK
        uuid client_id FK "nullable ON DELETE SET NULL"
        uuid photographer_id FK "nullable ON DELETE SET NULL"
        uuid package_id FK "nullable"
        uuid proposed_package_id FK "nullable"
        uuid source_gig_id FK "nullable, unique partial"
        text event_type
        date event_date
        time start_time
        text location
        integer duration_hours
        integer guests
        integer budget "PKR"
        integer price "PKR, server-derived"
        integer deposit_amount "PKR, 25% server-derived"
        text requirements
        date proposed_date
        text proposal_note
        booking_status status
        timestamptz created_at
        timestamptz updated_at
    }

    verification_requests {
        uuid id PK
        uuid user_id FK
        user_role role_requested
        text cnic_front_path
        text cnic_back_path
        jsonb submitted_details
        verification_status status
        text decision
        text admin_note
        uuid reviewed_by FK "nullable"
        timestamptz reviewed_at
        timestamptz created_at
        timestamptz updated_at
    }

    reviews {
        uuid id PK
        uuid booking_id UK,FK
        uuid reviewer_id FK "nullable ON DELETE SET NULL"
        uuid photographer_id FK "nullable ON DELETE SET NULL"
        smallint rating "1 to 5"
        text comment
        timestamptz created_at
        timestamptz updated_at
    }

    notifications {
        uuid id PK
        uuid user_id FK
        text type
        jsonb payload
        timestamptz read_at
        timestamptz created_at
        timestamptz updated_at
    }

    auth_users ||--|| profiles : "provisions via trigger"
    profiles ||--o| photographer_profiles : "extends when role=photographer"
    photographer_profiles ||--o{ portfolio_images : "owns"
    photographer_profiles ||--o{ packages : "offers"
    photographer_profiles ||--o{ availability : "manages calendar"

    profiles ||--o{ gigs : "posts as client/agency"
    gigs ||--o{ bids : "receives"
    photographer_profiles ||--o{ bids : "submits (1 per gig)"
    packages ||--o{ bids : "optionally attached"

    profiles ||--o{ bookings : "books as client"
    photographer_profiles ||--o{ bookings : "fulfills as photographer"
    packages ||--o{ bookings : "selected / proposed package"
    gigs ||--o| bookings : "spawns on award (source_gig_id)"

    profiles ||--o{ verification_requests : "submits"
    profiles ||--o{ verification_requests : "reviews as admin"

    bookings ||--o| reviews : "receives at most one"
    profiles ||--o{ reviews : "authors"
    photographer_profiles ||--o{ reviews : "rated by"

    profiles ||--o{ notifications : "receives"
```

---

## 3. Database Tables, Views & Storage Buckets

### Core Tables (`public` schema)

Every table uses `uuid` primary keys, `created_at`/`updated_at` timestamps maintained by the `set_updated_at()` `BEFORE UPDATE` trigger, and Row Level Security enabled.

| Table | Key Constraints & Indexes | Foreign Keys & Delete Behaviour | Purpose |
| :--- | :--- | :--- | :--- |
| **`profiles`** | PK `id`; indexes on `role`, `city`, `lower(city)` | `id` -> `auth.users(id)` `CASCADE` | Core account profile created automatically on sign-up via `handle_new_user()`. Stores role, full name, phone (private), city, avatar URL, and agency `business_name`. |
| **`photographer_profiles`** | PK `profile_id`; `years_experience` `0..80`; GIN indexes on `specializations` & `styles`; indexes on `verification_status`, `is_videographer` | `profile_id` -> `profiles(id)` `CASCADE` | 1:1 extension for photographer accounts holding bio, event specializations, visual styles, social links, experience, videographer flag, and admin-controlled `verification_status`. |
| **`portfolio_images`** | PK `id`; composite index `(photographer_id, sort_order)` | `photographer_id` -> `photographer_profiles(profile_id)` `CASCADE` | Ordered gallery metadata referencing objects stored in the public `portfolio` bucket (`{photographer_id}/{file}`). |
| **`packages`** | PK `id`; checks `price >= 0`, `hours > 0`, `num_photographers >= 1`, `edited_photos >= 0`, `delivery_days > 0`; indexes on `(photographer_id, price)` | `photographer_id` -> `photographer_profiles(profile_id)` `CASCADE` | Structured photography packages priced in whole PKR, including hours, team size, edited photo count, delivery SLA, and JSONB add-ons. |
| **`availability`** | PK `id`; `UNIQUE (photographer_id, date)`; indexes on `(date, status)` and `(photographer_id, date, status)` | `photographer_id` -> `photographer_profiles(profile_id)` `CASCADE` | Day-level photographer calendar (`available`, `booked`, `unavailable`). Automatically synchronized when bookings are accepted or cancelled. |
| **`gigs`** | PK `id`; `budget_min <= budget_max`; max 10 `reference_images` all under `{id}/`; indexes on `client_id`, `city`, `event_type`, `event_date`, `(status, bid_deadline)` | `client_id` -> `profiles(id)` `SET NULL` | Client/agency job postings open for competitive bidding until `bid_deadline`, transitioning across `open`, `closed`, `awarded`, and `expired`. |
| **`bids`** | PK `id`; `UNIQUE (gig_id, photographer_id)`; `price >= 0`; max 6 `portfolio_image_ids` validated to belong to the bidder | `gig_id` -> `gigs(id)` `CASCADE`; `photographer_id` -> `photographer_profiles(profile_id)` `SET NULL`; `package_id` -> `packages(id)` `SET NULL` | Blind proposals submitted by verified photographers on open gigs, with PKR quote, message, optional package, and up to 6 portfolio sample references. |
| **`bookings`** | PK `id`; `client_id <> photographer_id`; partial unique index `bookings_one_committed_per_photographer_date`; partial unique index `bookings_one_per_source_gig_idx` | `client_id` -> `profiles(id)` `SET NULL`; `photographer_id` -> `photographer_profiles(profile_id)` `SET NULL`; `package_id` & `proposed_package_id` -> `packages(id)` `SET NULL`; `source_gig_id` -> `gigs(id)` `SET NULL` | Unified booking records for both direct bookings and awarded gigs. Tracks event logistics, server-derived `price` and 25% `deposit_amount`, counter-proposal fields (`proposed_date`, `proposed_package_id`, `proposal_note`), and the 8-state booking lifecycle. |
| **`verification_requests`** | PK `id`; `role_requested in ('photographer','vendor')`; folder CHECK constraints on CNIC paths; partial unique index `verification_requests_one_open_per_user` (`pending`/`under_review`) | `user_id` -> `profiles(id)` `CASCADE`; `reviewed_by` -> `profiles(id)` `SET NULL` | Identity verification submissions storing private CNIC front/back storage paths, an immutable `submitted_details` snapshot, admin `decision` (`approved`/`rejected`/`more_info_requested`), audit timestamps, and notes. |
| **`reviews`** | PK `id`; `UNIQUE (booking_id)`; `rating` `1..5`; index on `photographer_id` | `booking_id` -> `bookings(id)` `CASCADE`; `reviewer_id` -> `profiles(id)` `SET NULL`; `photographer_id` -> `photographer_profiles(profile_id)` `SET NULL` | Schema foundation for verified post-booking ratings (one per booking). Publicly readable for directory aggregation; write policies deferred to FYP-II. |
| **`notifications`** | PK `id`; indexes on `(user_id, created_at desc)` and partial unread index (`where read_at is null`) | `user_id` -> `profiles(id)` `CASCADE` | In-app notification inbox storing typed JSONB payloads (`booking_request_received`, `booking_decision`, `verification_status_changed`, `gig_bid_received`, `gig_bid_awarded`, `gig_bid_rejected`, etc.) and read timestamps. |

### Views & Key SQL RPCs

| Object | Type | Access | Purpose |
| :--- | :--- | :--- | :--- |
| **`public.profiles_public`** | Security-barrier view (`security_invoker = false`) | `authenticated` | Exposes safe columns (`id`, `role`, `full_name`, `city`, `avatar_url`, `business_name`, `created_at`) for photographers, vendors, and booking counterparties while hiding private fields such as `phone`. |
| **`public.photographer_search_cards`** | Security-barrier view (`security_invoker = false`) | `anon`, `authenticated`, `service_role` | Pre-aggregates public profile fields, lowest package `starting_price`, full `packages` JSON, review stats, top 3 portfolio frames, and 60-day `next_free_date` for directory cards. |
| **`public.search_photographers(...)`** | `SECURITY DEFINER` RPC | `anon`, `authenticated`, `service_role` | Server-side directory search with city, specialization, style, budget range, role (`photographer`/`videographer`), date availability, verified-only toggle, sorting (`price_asc`, `price_desc`, `rating`, `newest`), and window-counted pagination (`total_count`). |
| **`public.get_photographers_for_compare(uuid[])`** | `SECURITY DEFINER` RPC | `anon`, `authenticated`, `service_role` | Fetches up to 3 photographer cards preserving selection order for side-by-side comparison. |
| **`public.expire_overdue_gigs()`** | `SECURITY DEFINER` RPC | `authenticated`, `service_role` | Marks any `open` gig whose `bid_deadline <= now()` as `expired`. Invoked lazily on gig reads/bids and on schedule via `/api/cron/expire-gigs`. |
| **`public.award_gig_bid(uuid, uuid, uuid)`** | `SECURITY DEFINER` RPC | `service_role` only | Atomically locks the gig and its bids, validates availability, creates the accepted booking, updates gig and bid statuses, and inserts in-app notifications in one transaction. |
| **`public.account_deletion_blockers(uuid)`** | `SECURITY DEFINER` RPC | `service_role` only | Counts active bookings and in-progress awarded gigs blocking account deletion; also called by the `guard_profile_deletion` trigger. |

### Storage Buckets (`storage.buckets`)

| Bucket | Visibility | Size / MIME Policy | Path Convention | Access Rule |
| :--- | :--- | :--- | :--- | :--- |
| **`portfolio`** | Public | 5 MB; JPEG, PNG, WebP | `{photographer_id}/{file}` | Public file fetch via URL (no public listing); photographers manage only their own folder. |
| **`avatars`** | Public | 5 MB; JPEG, PNG, WebP | `{user_id}/{file}` | Public file fetch via URL (no public listing); any signed-in user manages only their own folder. |
| **`verification-docs`** | Private | 5 MB; JPEG, PNG, WebP | `{user_id}/{file}` | Owner can upload (INSERT) and read (SELECT) own folder; admins can read all via 120s signed URLs; no UPDATE or DELETE so submitted CNIC scans stay tamper-evident. |
| **`gig-references`** | Private | 5 MB; JPEG, PNG, WebP | `{gig_id}/{file}` | Gig owner has full CRUD (`owns_gig_folder`); verified photographers can SELECT via signed URLs to evaluate briefs. |
| **`preview-lab`** | Private | 5 MB; JPEG only | `{photographer_id}/{file}` | Owning photographer (`role = 'photographer'`) has exclusive CRUD inside their own folder; original RAW files stay client-side. |

---

## 4. Row Level Security (RLS) Approach

Momnt implements **defense-in-depth authorization**: even if application code contained a bug or an attacker called the Supabase PostgREST API directly with their JWT, PostgreSQL enforces ownership, role restrictions, and business invariants.

### Core RLS Design Patterns

1. **Deny-by-Default Everywhere**: Migration `0001_core_schema.sql` enables RLS on all 11 tables with zero policies (complete lockout for `anon` and `authenticated`). Migration `0002_rls.sql` (refined in `0005`, `0007`, `0008`, `0009`) grants only minimal explicit permissions.
2. **InitPlan Optimization (`(select auth.uid())`)**: All policies wrap `auth.uid()` in a scalar subquery `(select auth.uid())` so PostgreSQL evaluates the caller's UUID once per query rather than per row.
3. **Recursion-Safe `SECURITY DEFINER` Helpers**: Cross-table checks (such as `gigs` checking whether a photographer placed a bid, while `bids` checks whether the caller owns the gig) use small `SECURITY DEFINER` SQL helpers with `SET search_path = ''`:
   - `is_admin()` — checks `profiles.role = 'admin'`
   - `current_user_role()` — returns caller's `user_role`
   - `is_verified_photographer(uuid)` — checks `photographer_profiles.verification_status = 'verified'`
   - `owns_gig(uuid)` — checks `gigs.client_id = auth.uid()`
   - `has_bid_on_gig(uuid)` — checks if caller already bid on the gig
   - `gig_open_for_bids(uuid)` — checks `status = 'open' AND bid_deadline > now()`
   - `owns_gig_folder(text)` — checks gig ownership from the first folder segment of a `storage.objects.name`
4. **Row Policies + `BEFORE UPDATE` Triggers for Column & State Integrity**: Standard RLS `USING` / `WITH CHECK` policies only see a single row version and cannot enforce transitions (`OLD -> NEW`) or per-column immutability. Momnt pairs RLS policies with dedicated triggers:
   - **Privilege escalation guards**: `prevent_role_change()` blocks users from editing `profiles.role`; `protect_verification_status()` blocks photographers from editing `photographer_profiles.verification_status`.
   - **Booking state machine & anti-tampering**: `enforce_booking_update()` allows API users to mutate only status transitions (matching `lib/booking/transitions.ts`) or counter-proposal fields while `requested`, and prevents altering `client_id`, `photographer_id`, or prices.
   - **Bid & gig transition guards**: `enforce_gig_update()` restricts API users to closing an `open` gig (`awarded` and `expired` are server-only). `enforce_bid_update()` separates bidder edits (price/message/package/samples while open, never status) from gig-owner actions (`shortlisted`/`submitted`/`rejected`, never `awarded`).
   - **Submission immutability**: `stamp_verification_review()` freezes applicant fields (`cnic_*_path`, `submitted_details`, `user_id`, `role_requested`) during admin review and stamps `reviewed_by` and `reviewed_at`.
5. **Column-Level Grants & Security-Barrier Views**:
   - `public.profiles` is never readable across users (protecting `phone`); cross-user lookups go through `public.profiles_public`, which omits `phone`.
   - `public.notifications` revokes table-level `UPDATE` from `authenticated` and grants `UPDATE (read_at)` only, preventing users from forging notification payloads.
6. **Strict Service-Role Isolation**: `createAdminClient()` is guarded with `import "server-only"` and used only after explicit server-side session & ownership verification (e.g., calling `award_gig_bid`, inserting `notifications`, running `deleteAccountAndData`, or executing `/api/cron/expire-gigs`).

### Table-by-Table RLS Policy Matrix

| Table | SELECT | INSERT | UPDATE | DELETE | Enforcing Triggers / Guards |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`profiles`** | Own row; admins read all | None (created by `handle_new_user` trigger) | Own row only | None (cascades from `auth.users`) | `prevent_role_change`, `guard_profile_deletion` |
| **`photographer_profiles`** | Public (`anon`/`auth`) if `verified`; owner & admins always | Own row (`role = 'photographer'`, `verification_status = 'pending'`) | Own row only | Own row only | `protect_verification_status` |
| **`portfolio_images`** | Public if photographer is `verified`; owner & admins always | Owner only | Owner only | Owner only | — |
| **`packages`** | Public if photographer is `verified`; owner & admins always | Owner only | Owner only | Owner only | — |
| **`availability`** | Public (`anon`/`auth`) | Owner only | Owner only | Owner only | `protect_booked_availability` (blocks overwriting booked dates) |
| **`bookings`** | Client, photographer on the row, or admins | Client/agency (`status = 'requested'`, `source_gig_id IS NULL`, verified photographer, valid package) | Client or photographer on the row | None (cancel only) | `prepare_booking_insert`, `enforce_booking_update`, `sync_availability_on_booking`, partial unique index |
| **`verification_requests`** | Applicant or admins | Applicant (`role_requested = own role`, `status = 'pending'`, review fields `NULL`) | Admins only (`is_admin()`) | None | `stamp_verification_review`, `sync_photographer_verification`, one-open-per-user unique index |
| **`gigs`** | Verified photographers (if `open`), gig owner, bidders on that gig, admins | Client/agency (`status = 'open'`) | Gig owner only | None (close instead) | `enforce_gig_update` (only `open -> closed` via API) |
| **`bids`** | Own bids (photographer), gig owner, admins (**blind bidding**: rivals cannot see each other's bids) | Verified photographer (`status = 'submitted'`, `gig_open_for_bids`, own package) | Bidder or gig owner | None | `enforce_bid_update`, `validate_bid_portfolio_samples`, unique `(gig_id, photographer_id)` |
| **`reviews`** | Public (`anon`/`auth`) | None (deferred) | None (deferred) | None (deferred) | — |
| **`notifications`** | Own rows only | None (service role / DB RPC only) | Own rows, **`read_at` column only** | None | Column-level `GRANT UPDATE (read_at)` |

---

## 5. Main Backend Flows

### 5.1 Authentication, Profile Provisioning & Portal Guard

Covers user registration with email confirmation (`signUp`), PKCE/OTP verification (`/auth/callback`), and role-verified portal access enforced by `proxy.ts`.

```mermaid
sequenceDiagram
    autonumber
    actor User as User Browser
    participant Action as Auth Server Actions<br/>(app/(auth)/actions.ts)
    participant Proxy as Session Proxy<br/>(proxy.ts -> updateSession)
    participant Callback as Auth Callback<br/>(/auth/callback)
    participant SupaAuth as Supabase Auth<br/>(GoTrue)
    participant DB as PostgreSQL<br/>(profiles + notifications)
    participant Resend as Resend Email

    rect rgb(245, 244, 240)
    note over User,Resend: A. Sign-Up & Email Confirmation Flow
    User->>Action: signUp({ full_name, email, password, role })
    Action->>Action: Validate payload with signUpSchema (Zod)<br/>(rejects "admin" role)
    Action->>SupaAuth: auth.signUp({ email, password, emailRedirectTo: /auth/callback, data: { full_name, role } })
    SupaAuth->>DB: INSERT auth.users -> fires on_auth_user_created trigger
    DB->>DB: handle_new_user() sanitizes role<br/>(non-self-service roles -> 'client')<br/>INSERT INTO public.profiles
    SupaAuth-->>User: Sends confirmation link email (PKCE code / OTP)
    SupaAuth-->>Action: Returns user (no session until email confirmed)
    Action-->>DB: [after()] notifyEmailVerificationNote() -> INSERT notifications
    Action-->>Resend: [after()] Send branded verification note email
    Action-->>User: Redirect to /sign-in?check=email

    User->>Callback: GET /auth/callback?code=... (or ?token_hash=...&type=...)
    Callback->>SupaAuth: exchangeCodeForSession(code) or verifyOtp(...)
    SupaAuth-->>Callback: Sets HTTP-only session cookies
    Callback->>DB: SELECT role FROM public.profiles WHERE id = user.id
    DB-->>Callback: role (e.g., photographer)
    Callback-->>User: Redirect to dashboardPathForRole(role) (e.g., /photographer)
    end

    rect rgb(245, 244, 240)
    note over User,DB: B. Portal Request Guard (Every Protected Navigation)
    User->>Proxy: GET /photographer/requests (with session cookies)
    Proxy->>SupaAuth: auth.getUser() (validates JWT & refreshes cookies)
    alt Unauthenticated
        Proxy-->>User: Redirect to /sign-in
    else Authenticated
        Proxy->>DB: SELECT role FROM public.profiles WHERE id = user.id
        DB-->>Proxy: role
        alt Requested portal matches dashboardPathForRole(role)
            Proxy-->>User: Forward request with refreshed cookies
        else Wrong portal for role
            Proxy-->>User: Redirect to own role home portal (keeping cookies)
        end
    end
    end
```

---

### 5.2 Direct Booking Lifecycle & Double-Booking Prevention

Covers direct client booking requests (`submitBookingRequest`), server-calculated pricing, optional counter-proposals, and enforced status transitions (`transitionBookingStatus`) with automatic calendar locking.

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / Agency
    actor Photo as Verified Photographer
    participant BookingAct as Booking Server Actions<br/>(lib/booking/actions.ts)
    participant DB as PostgreSQL<br/>(bookings + availability + triggers)
    participant Notify as Email & Notifications<br/>(lib/email/* + Resend)

    rect rgb(245, 244, 240)
    note over Client,Notify: 1. Submit Booking Request
    Client->>BookingAct: submitBookingRequest(payload)
    BookingAct->>BookingAct: Zod validation (createBookingRequestSchema)<br/>Verify session, role in (client, agency), not self
    BookingAct->>DB: Verify photographer_profiles.verification_status = 'verified'<br/>Fetch package row & check availability / committed bookings
    BookingAct->>DB: INSERT INTO public.bookings (status = 'requested', ...)
    DB->>DB: RLS check + prepare_booking_insert() trigger:<br/>- Confirms verified photographer & free date<br/>- Validates package ownership<br/>- Computes server price & 25% deposit_amount (PKR)
    DB-->>BookingAct: Inserted booking row
    BookingAct-->>Notify: [after()] notifyBookingRequestReceived()<br/>(INSERT notifications + Resend email to photographer)
    BookingAct-->>Client: { ok: true, booking }
    end

    opt Optional Counter-Proposal (while status = 'requested')
        Photo->>BookingAct: proposeBookingAlternative({ booking_id, proposed_date, proposed_package_id, proposal_note })
        BookingAct->>DB: UPDATE bookings SET proposed_* (validated by enforce_booking_update)
        Client->>BookingAct: acceptPhotographerProposal({ booking_id })
        BookingAct->>DB: UPDATE bookings (trigger recalculates price, 25% deposit, duration_hours & clears proposal)
    end

    rect rgb(245, 244, 240)
    note over Client,Notify: 2. Accept Request & Lock Calendar (Race-Free)
    Photo->>BookingAct: transitionBookingStatus({ booking_id, next_status: 'accepted' })
    BookingAct->>BookingAct: validateBookingTransition(requested -> accepted, photographer)
    BookingAct->>DB: UPDATE public.bookings SET status = 'accepted'
    DB->>DB: enforce_booking_update() verifies actor & valid transition<br/>Partial unique index prevents double-booking on (photographer_id, event_date)
    DB->>DB: sync_availability_on_booking() trigger:<br/>UPSERT availability (status = 'booked')
    DB-->>BookingAct: Committed
    BookingAct-->>Notify: [after()] notifyBookingDecision()<br/>(INSERT notifications + Resend email to client)
    BookingAct-->>Photo: { ok: true, status: 'accepted' }
    end

    rect rgb(245, 244, 240)
    note over Client,DB: 3. Deposit, Fulfillment & Completion (or Cancellation)
    Client->>BookingAct: transitionBookingStatus(accepted -> deposit_paid) [25% mock deposit]
    BookingAct->>DB: UPDATE bookings SET status = 'deposit_paid' (enforce_booking_update)
    Photo->>BookingAct: transitionBookingStatus(deposit_paid -> shoot_done)
    BookingAct->>DB: UPDATE bookings SET status = 'shoot_done'
    Photo->>BookingAct: transitionBookingStatus(shoot_done -> delivered)
    BookingAct->>DB: UPDATE bookings SET status = 'delivered'
    Client->>BookingAct: transitionBookingStatus(delivered -> completed)
    BookingAct->>DB: UPDATE bookings SET status = 'completed'
    note over Client,DB: If cancelled from accepted/deposit_paid, sync_availability_on_booking() releases the calendar date back to 'available'.
    end
```

---

### 5.3 Photographer / Vendor Verification & Admin Review

Covers CNIC document upload to the private `verification-docs` bucket (`submitVerificationRequest`), dual-gated admin authorization (`requireAdmin`), 120-second signed URL viewing, and trigger-driven status synchronization.

```mermaid
sequenceDiagram
    autonumber
    actor Applicant as Photographer / Vendor
    actor Admin as Admin Reviewer
    participant SubAct as Verification Action<br/>(lib/verification/actions.ts)
    participant AdminAct as Admin Actions<br/>(lib/verification/admin-actions.ts)
    participant Storage as Supabase Storage<br/>(private: verification-docs)
    participant DB as PostgreSQL<br/>(verification_requests + photographer_profiles)
    participant Notify as Email & Notifications<br/>(lib/email/* + Resend)

    rect rgb(245, 244, 240)
    note over Applicant,DB: 1. Applicant Submits Verification Documents
    Applicant->>SubAct: submitVerificationRequest(FormData)
    SubAct->>SubAct: Authenticate user & check role in (photographer, vendor)<br/>Verify not already verified and no open request
    SubAct->>SubAct: Validate fields with Zod + sniffImageType() magic bytes<br/>(<= 5 MB, JPEG/PNG/WebP)
    SubAct->>Storage: Upload CNIC front & back to verification-docs/{user_id}/...<br/>(RLS enforces own folder; INSERT-only, immutable)
    Storage-->>SubAct: Upload confirmed
    SubAct->>DB: UPDATE profiles (phone) & upsert photographer_profiles details
    SubAct->>DB: INSERT INTO verification_requests<br/>(status = 'pending', cnic_*_path, submitted_details snapshot)
    DB->>DB: RLS + folder CHECK + partial unique index<br/>(verification_requests_one_open_per_user)
    DB->>DB: sync_photographer_verification() trigger (SECURITY DEFINER):<br/>Sets photographer_profiles.verification_status = 'pending'
    DB-->>SubAct: { id, status: 'pending' }
    SubAct-->>Applicant: Submission queued for review
    end

    rect rgb(245, 244, 240)
    note over Admin,Notify: 2. Admin Inspection & Decision
    Admin->>AdminAct: Open review / refreshVerificationDocumentUrls({ requestId })
    AdminAct->>DB: requireAdmin(): checks BOTH is_admin() RPC AND profiles.role = 'admin'
    AdminAct->>Storage: createSignedUrl(cnic_front_path & cnic_back_path, TTL = 120s)
    Storage-->>AdminAct: Short-lived signed URLs (storage RLS checks is_admin())
    AdminAct-->>Admin: Render CNIC scans + submitted details snapshot

    opt Mark Under Review
        Admin->>AdminAct: markVerificationUnderReview({ requestId })
        AdminAct->>DB: UPDATE verification_requests SET status = 'under_review'
        DB->>DB: stamp_verification_review() + sync_photographer_verification()
        AdminAct->>Notify: sendVerificationStatusChanged(under_review)
    end

    Admin->>AdminAct: decideVerificationRequest({ requestId, decision, adminNote })<br/>(approved | rejected | more_info_requested)
    AdminAct->>AdminAct: requireAdmin() + adminDecisionSchema (Zod)<br/>Maps decision -> nextStatus ('verified' or 'rejected')
    AdminAct->>DB: UPDATE verification_requests SET status, decision, admin_note
    DB->>DB: RLS checks is_admin()
    DB->>DB: stamp_verification_review() trigger:<br/>- Blocks edits to applicant submission fields<br/>- Stamps reviewed_by = auth.uid() & reviewed_at = now()
    DB->>DB: sync_photographer_verification() trigger (SECURITY DEFINER):<br/>Updates photographer_profiles.verification_status = nextStatus<br/>(bypasses protect_verification_status safely)
    DB-->>AdminAct: Updated request row
    AdminAct->>Notify: sendVerificationStatusChanged()<br/>(INSERT notifications + Resend email to applicant)
    AdminAct-->>Admin: Decision recorded (photographer now visible in directory if verified)
    end
```

---

### 5.4 Gig Posting, Blind Bidding & Atomic Gig Award

Covers posting a gig with private reference images (`createGigAction`), verified-only blind bidding (`submitBidAction`), and single-transaction awarding via the `award_gig_bid` PostgreSQL RPC (`awardBidAction`).

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / Agency
    actor Photo as Verified Photographer(s)
    participant GigAct as Gig Server Actions<br/>(lib/gigs/actions.ts)
    participant Storage as Supabase Storage<br/>(private: gig-references)
    participant DB as PostgreSQL<br/>(gigs + bids + bookings +<br/>availability + notifications)
    participant Notify as Resend Email<br/>(lib/email/notifications.ts)

    rect rgb(245, 244, 240)
    note over Client,Storage: 1. Client Posts Gig with Optional Reference Images
    Client->>GigAct: createGigAction(FormData)
    GigAct->>GigAct: Check role in (client, agency) + createGigSchema (Zod)<br/>Validate up to 10 images (<= 5 MB, JPEG/PNG/WebP)
    GigAct->>DB: INSERT INTO public.gigs (status = 'open', bid_deadline, ...)
    opt Reference images attached
        GigAct->>Storage: Upload to gig-references/{gig_id}/... (RLS: owns_gig_folder)
        GigAct->>DB: UPDATE gigs SET reference_images = uploadedPaths<br/>(CHECK constraint verifies paths sit in {gig_id}/)
    end
    GigAct-->>Client: { ok: true, gigId }
    end

    rect rgb(245, 244, 240)
    note over Photo,Notify: 2. Verified Photographers Place Blind Bids
    Photo->>GigAct: submitBidAction({ gigId, price, message, packageId, portfolioImageIds })
    GigAct->>GigAct: Validate submitBidSchema (Zod) + verify photographer is 'verified'
    GigAct->>DB: RPC expire_overdue_gigs() (marks overdue open gigs as 'expired')
    GigAct->>DB: INSERT INTO public.bids (status = 'submitted')
    DB->>DB: RLS checks is_verified_photographer + gig_open_for_bids + own package<br/>validate_bid_portfolio_samples() checks <= 6 owned portfolio images<br/>UNIQUE (gig_id, photographer_id) enforces one bid per photographer
    DB-->>GigAct: Created bid ID
    GigAct-->>Notify: [after()] notifyGigBidReceived() (notification + email to client)
    note over Photo,DB: RLS on public.bids restricts SELECT to own bids, gig owner, or admin.<br/>Photographers cannot read competing bids.
    end

    rect rgb(245, 244, 240)
    note over Client,Notify: 3. Single-Transaction Gig Award (award_gig_bid RPC)
    Client->>GigAct: awardBidAction({ gigId, bidId })
    GigAct->>GigAct: Validate awardBidSchema (Zod) & verify session
    GigAct->>DB: RLS-scoped SELECT gigs WHERE id = gigId AND client_id = user.id
    GigAct->>DB: [service_role] RPC award_gig_bid(p_gig_id, p_bid_id, p_actor_id)
    activate DB
    DB->>DB: 1. Perform expire_overdue_gigs()
    DB->>DB: 2. Lock gig row (SELECT ... FOR UPDATE)<br/>Verify owner, status != awarded/closed, no existing booking
    DB->>DB: 3. Lock all bids on gig ORDER BY id (FOR UPDATE)<br/>Verify winning bid active, photographer verified & date free
    DB->>DB: 4. INSERT INTO bookings (status = 'accepted', source_gig_id = gig.id,<br/>price = bid.price, deposit_amount = 25% rounded PKR)<br/>-> prepare_booking_insert + sync_availability_on_booking ('booked')<br/>-> bookings_one_per_source_gig_idx & double-booking index enforced
    DB->>DB: 5. UPDATE winning bid -> 'awarded'<br/>UPDATE all other bids -> 'rejected'<br/>UPDATE gig -> 'awarded'
    DB->>DB: 6. INSERT notifications rows:<br/>'gig_bid_awarded' (winner) & 'gig_bid_rejected' (other bidders)
    DB-->>GigAct: COMMIT -> { booking_id, winning_photographer_id, rejected_photographer_ids, price, deposit_amount }
    deactivate DB
    GigAct-->>Notify: [after()] notifyGigAwardEmails()<br/>(Resend emails to winning & rejected photographers)
    GigAct-->>Client: { ok: true, bookingId, price, depositAmount }
    end
```

---

## 6. Migration History Reference

| Migration | Scope |
| :--- | :--- |
| `0001_core_schema.sql` | 6 enums, 11 core tables, indexes, `set_updated_at()` triggers, `handle_new_user()` auth trigger, RLS enabled (deny-all) on all tables. |
| `0002_rls.sql` | `SECURITY DEFINER` RLS helpers, `profiles_public` view, explicit RLS policies for all 11 tables, and state/role/column protection triggers. |
| `0003_storage.sql` | `portfolio`, `verification-docs`, and `gig-references` buckets (5 MB, image MIME allowlist), `owns_gig_folder()` helper, and `storage.objects` RLS policies. |
| `0004_gig_references_and_avatars.sql` | `gigs.reference_images` array with folder-ownership `CHECK` constraint (`paths_in_folder`) and `avatars` public bucket + RLS policies. |
| `0005_account_deletion.sql` | History-preserving `ON DELETE SET NULL` FKs on `gigs`, `bookings`, `reviews`, and `bids`; `account_deletion_blockers()` RPC and `guard_profile_deletion` trigger. |
| `0006_photographer_search.sql` | Search indexes, `photographer_search_cards` security-barrier view, `search_photographers(...)` paginated filter/sort RPC, and `get_photographers_for_compare(uuid[])`. |
| `0007_availability_and_bookings.sql` | Booking `price`, `deposit_amount`, and counter-proposal columns; `bookings_one_committed_per_photographer_date` unique index; `prepare_booking_insert()`, `enforce_booking_update()`, `sync_availability_on_booking()`, and `protect_booked_availability()`. |
| `0008_verification_review.sql` | `verification_requests.submitted_details` snapshot, `decision` column, CNIC folder-ownership CHECK constraints, immutable review trigger, and INSERT+UPDATE photographer status sync. |
| `0009_gigs_bidding_and_award.sql` | `bids.portfolio_image_ids` ownership trigger, shortlist toggling, `bookings_one_per_source_gig_idx`, `expire_overdue_gigs()`, and atomic `award_gig_bid()` RPC. |
| `0010_fix_award_gig_bid_column_ref.sql` | Qualifies column references (`#variable_conflict use_column`) inside `award_gig_bid()` to avoid output-parameter ambiguity. |
| `0011_fix_prepare_booking_insert_no_package.sql` | Fixes `prepare_booking_insert()` record handling when awarding a gig bid without an attached `package_id`. |
| `0012_preview_lab_bucket.sql` | Private `preview-lab` bucket (5 MB, JPEG-only) with photographer-only folder RLS policies. |
