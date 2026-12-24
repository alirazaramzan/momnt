# Momnt FYP-I Backend Progress

Last updated: 2026-12-15

## Done (FYP-I Complete & QA Verified)

- **Database schema, RLS, storage & triggers (`supabase/migrations/0001`–`0013`):**
  - Core tables, enums, `updated_at` triggers, `handle_new_user()` role sanitization (`admin` blocked on signup), and deny-by-default RLS on all 11 tables.
  - 5 Storage buckets (`portfolio`, `avatars`, `verification-docs`, `gig-references`, `preview-lab`) with 5 MB limits, MIME allowlists, and folder/role/gig-status RLS.
  - Migration `0013_qa_hardening.sql`: strictly positive `packages.price > 0`, tightened `gig-references` SELECT policy (owner, admin, or verified photographer on open gig or gig they bid on), derived `avg_response_hours` & `availability_on_date` in search/compare RPCs, transaction advisory locking (`pg_advisory_xact_lock`) for concurrent accepts/awards, and explicit rejection of client price/deposit edits.
  - Generated Supabase TypeScript types up to date in `lib/database.types.ts`.
- **Accounts, auth & portal protection:**
  - Email/password sign-up, sign-in, sign-out, PKCE/OTP callback (`/auth/callback`), password reset, `proxy.ts` session refresh & DB-verified role portal guards (`/client`, `/photographer`, `/vendor`, `/admin`).
  - History-preserving account deletion (`deleteAccountAndData` + `guard_profile_deletion`), blocking active bookings and anonymizing finished counterparty history as `"Deleted user"`.
- **Profiles, portfolio & packages:**
  - Settings editor (`/client/settings`, `/photographer/settings`, `/vendor/settings`) with avatar upload & magic-byte image sniffing.
  - Portfolio CRUD & reorder (`/photographer/portfolio`) and package CRUD with positive integer PKR validation (`/photographer/packages`).
  - Unverified photographers hidden from public RLS and default directory search; visible to owner and admin.
- **Search, filters & side-by-side compare:**
  - Server-side `search_photographers` RPC supporting city, event type, style, budget range, photographer/videographer role, date availability, verified-only toggle, 4 sorts (`rating`, `price_asc`, `price_desc`, `newest`), and 12/page pagination.
  - 3-photographer compare (`get_photographers_for_compare`) with bid-derived response time and selected event-date availability.
  - Demo seed (`scripts/seed.ts`) populates 15 photographers, 5 clients, 1 agency, 1 admin, 10 gigs, 20 bids, 25 bookings, and 18 reviews via service role.
- **Availability calendar & booking lifecycle:**
  - Photographer calendar management (`/photographer/calendar`), protected booked dates, automatic calendar locking on accept and release on cancel.
  - Direct booking requests (`/book/[photographerId]`) with server-derived price & 25% mock deposit, single centralized cancellation/rescheduling config (`BOOKING_RULES_CONFIG`), counter-proposal workflow, and enforced 8-state machine (`/client/bookings`, `/photographer/requests`, `/photographer/projects`).
- **Verification & admin review:**
  - Photographer/vendor verification submission (`/photographer/verification`) with private CNIC uploads, duplicate open request blocking, and immutable applicant snapshots.
  - Dual-gated admin queue & detail review (`/admin`, `/admin/verification/[id]`) with 120s signed CNIC URLs, approve / reject / request-more-info decisions, automatic reviewer stamping, and profile status sync.
- **Gig board, blind bidding & atomic award:**
  - Client gig posting (`/gigs/new`, `/client/gigs`), private reference uploads, verified-only photographer gig board (`/gigs`, `/photographer/gigs`, `/photographer/bids`), strict blind bidding RLS, lazy expiry (`expire_overdue_gigs`) on all reads/bids/awards plus `/api/cron/expire-gigs`.
  - Single-transaction `award_gig_bid` RPC creating an accepted booking with `source_gig_id`, marking winner/losers, locking calendar, and inserting in-app notifications.
- **Notifications & transactional email:**
  - Resend integration with dev-mode console fallback when `RESEND_API_KEY` is absent, non-blocking `after()` dispatch, error isolation, and `read_at`-only user updates on `public.notifications`.
- **Preview Lab prototype:**
  - Client Web Worker RAW/JPEG preview extraction (`/photographer/preview-lab`) with graceful fallback for RAW files lacking embedded previews, signed upload URLs to private JPEG-only `preview-lab` bucket, and CSV metrics export.
- **Automated QA & static checks:**
  - `scripts/qa/` full RLS-scoped suite (`npm run test:qa`, 21/21 passing), `npm run test:gigs` (6/6 passing), `scripts/test-preview-lab.ts` (6/6 passing), `npx tsc --noEmit`, `npm run lint` (0 errors), and `npm run build` all passing. See `docs/qa-report.md`.

## Pending

- **FYP-II features (intentionally deferred):**
  - Vendor marketplace quotes & orders (`/vendor/*` beyond `/vendor/settings`, `/vendors`)
  - Locations directory & bookings
  - Proofing galleries & client sharing (`/client/galleries`)
  - In-app messaging (`/client/messages`)
  - Academy courses & workshops (`/academy`, `/client/academy`, `/photographer/academy`)
  - Post-booking client review submission flow (table & public read/aggregation ready; write policies deferred to FYP-II)
  - Extended admin management pages (`/admin/users`, `/admin/bookings`, `/admin/gigs`, `/admin/courses`, `/admin/reports`)
- **Ops & UI partner follow-ups:**
  - Add `vercel.json` daily cron entry for `/api/cron/expire-gigs` if scheduled sweeps are desired in addition to lazy expiry.
  - Remove temporary `app/api/health/route.ts` before final production deployment.
  - Upgrade Next.js (`16.4.0` -> patched release) to clear the security advisory.
  - Frontend partner items: add explicit "Agency" option on `/sign-up`, support `?next=` redirect on `/sign-in`, add `/photographer/preview-lab` to `PHOTOGRAPHER_NAV_ITEMS`, show portal link instead of "Sign in" in `PublicHeader` for signed-in users.

## Known Bugs / Warnings

- **Zero open FYP-I backend bugs.** All 33 automated tests pass with 0 failures.
- **Pre-existing lint warnings (2, intentionally untouched):**
  - `components/patterns/MonthCalendar.tsx:72` (`jsx-a11y/role-supports-aria-props` on `<button aria-selected>`)
  - `postcss.config.mjs:1` (`import/no-anonymous-default-export`)
- **Next.js `16.4.0` build advisory:** known framework security advisory logged during `next build`; awaiting explicit decision to run `next upgrade --agent=security`.
