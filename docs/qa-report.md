# Momnt FYP-I Backend QA & Hardening Report

Date: 2026-12-15
Stack: Next.js 16.4.0 (App Router, Cache Components), TypeScript 5, Zod 4, Supabase (PostgreSQL, Auth, Storage, RLS, migrations `0001`–`0013`), Resend, Vercel.

---

## 1. Executive Summary & Test Counts

| Suite / Check | Result | Pass / Fail | Notes |
| :--- | :--- | :--- | :--- |
| `npx tsc --noEmit` | **PASS** | 0 errors | Clean after all edits |
| `npm run lint` | **PASS** | 0 errors, 2 warnings | Fixed 2 empty-interface errors; 2 pre-existing warnings intentionally left (see §2) |
| `npm run build` | **PASS** | 37/37 static/partial shells | Mock `ph-*` static params removed; Next.js 16.4.0 security advisory noted below |
| `npm run test:qa` (`scripts/qa/run-all.ts`) | **PASS** | **21 / 21** passed (0 failed) | Real RLS-scoped signed-in users (`client`, `agency`, 2+ photographers, `admin`); 0 leftover QA users |
| `npm run test:gigs` | **PASS** | **6 / 6** passed (0 failed) | Validators + Phase 9 end-to-end gig RLS & award |
| `scripts/test-preview-lab.ts` | **PASS** | **6 / 6** passed (0 failed) | RAW IFD extraction, CSV metrics, `preview-lab` bucket RLS |
| **Total Automated Tests** | **PASS** | **33 / 33** passed (0 failed) | Zero regressions |

---

## 2. Step 1: Static Checks & Intentionally Left Warnings

### Errors Fixed
1. `components/ui/skeleton.tsx:4` — `@typescript-eslint/no-empty-object-type` (`export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {}` changed to `export type SkeletonProps = ...`).
2. `components/ui/tabs.tsx:47` — `@typescript-eslint/no-empty-object-type` (`export interface TabsListProps extends React.HTMLAttributes<HTMLDivElement> {}` changed to `export type TabsListProps = ...`).
3. `app/(public)/layout.tsx` — Next.js 16 Cache Components prerender error on `/book/[photographerId]` after removing mock `generateStaticParams` (`PublicHeader` calls `usePathname()` outside `<Suspense>`). Wrapped `<PublicHeader />` in `<Suspense>`.

### Intentionally Left Warnings
- `components/patterns/MonthCalendar.tsx:72` — `jsx-a11y/role-supports-aria-props` (`aria-selected` on `<button>`). Left untouched to avoid altering partner-owned pattern component markup/semantics.
- `postcss.config.mjs:1` — `import/no-anonymous-default-export`. Standard Tailwind v4 PostCSS config; left untouched.
- **Next.js build advisory**: `next build` emits a reminder that Next.js `16.4.0` has a known security advisory (`next upgrade --agent=security`). Not auto-upgraded during this audit to avoid unrequested dependency changes.

---

## 3. Step 2: Route & Wiring Audit (By Portal)

### Public & Auth (`app/(public)/**`, `app/(auth)/**`)

| Route | Data Source | Loading State | Empty State | Error State | Audit Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/` (`app/(public)/page.tsx`) | Static hero copy; search now submits to `/photographers` | N/A | N/A | N/A | **Fixed**: wired search bar (`city`, `event`, `date`) to `/photographers?...` and updated "Browse photographers" (`/photographers`) & "Post a brief" (`/gigs/new`) links |
| `/photographers` | Real Supabase RPC (`search_photographers`, `get_photographers_for_compare`) | `<Suspense>` mist skeleton + transition opacity | Yes (`EmptyState`) | **Fixed**: RPC errors now render an alert banner instead of silently falling back to `MOCK_PHOTOGRAPHERS` | **Fixed**: removed mock fallback, added Zod validation to compare action, added response time & event-date availability rows to compare dialog, rendered real uploaded `item.src` frames |
| `/photographers/[id]` | Real Supabase (`loadPublicPhotographerWithPackages`) | **Fixed**: `<Suspense>` mist skeleton | Yes (packages & DB reviews) | Not found triggers `not-found.tsx` | **Fixed**: removed mock `generateStaticParams` & legacy `ph-*` fallback; derived `replyTime` from real gig/bid response deltas |
| `/book/[photographerId]` | Real Supabase (`loadPublicPhotographerWithPackages`, `submitBookingRequest`) | **Fixed**: `<Suspense>` mist skeleton + button spinner | **Fixed**: explicit empty state when 0 packages | Field errors + `formError` alert banner | **Fixed**: removed mock `generateStaticParams` & `"demo-booking"` branch; displayed all 4 rules from `BOOKING_RULES_CONFIG` |
| `/gigs` | Real Supabase (`loadViewerGigContext`, `loadPhotographerGigBoard`, `loadClientGigs`) | `<Suspense>` mist skeleton | **Fixed**: added client empty state alongside photographer empty state | **Fixed**: renders error cards for photographer/client load failures | **Fixed** error fallthrough and client empty state |
| `/gigs/new` | Real Supabase (`createGigAction`, `gig-references` upload); static `BUDGET_GUIDE_DATA` reference card | `<Suspense>` mist skeleton + button spinner | Role guard banners | Field errors + `submitError` alert | Verified real submission & reference upload |
| `/design-system` | Static internal showcase | N/A | N/A | N/A | Internal showcase only |
| `/sign-in` | Real Supabase Auth (`signIn`, `requestPasswordReset`) | Button spinner + `<Suspense>` URL notice | N/A | Field errors + `?error=link` alert | Verified |
| `/sign-up` | Real Supabase Auth (`signUp`) | Button spinner | N/A | Field & form errors | Verified (`admin` rejected by Zod + trigger) |
| `/reset-password` | Real Supabase Auth (`updatePassword`) | Button spinner | N/A | Field & form errors | Verified |

### Client / Agency (`app/(client)/**`)

| Route | Data Source | Loading State | Empty State | Error State | Audit Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/client` | **Fixed**: 100% real Supabase (`loadClientBookings`, `gigs` + lazy expiry) | `<Suspense>` mist skeleton | Yes (`EmptyState` for bookings & gigs) | **Fixed**: redirects on auth/role mismatch; alert card on error | **Fixed**: removed `MOCK_BOOKINGS`/`MOCK_GIGS` fallback and dead `/client/messages` link; added `expireOverdueGigsSafe` |
| `/client/bookings` | Real Supabase (`loadClientBookings`, `transitionBookingStatus`, `acceptPhotographerProposal`) | `<Suspense>` `ClientBookingsSkeleton` | Yes (`EmptyState`) | Load error card + toast | Verified (`BOOKING_RULES_CONFIG` full policy shown) |
| `/client/gigs` | Real Supabase (`loadClientGigs`, `closeGigAction`) | `<Suspense>` mist skeleton | Yes (`EmptyState`) | Load error card + action alert | Verified |
| `/client/gigs/[id]` | Real Supabase (`loadClientGigCompare`, `awardBidAction`, `updateBidStatusAction`, `messageBidderAction`) | `<Suspense>` mist skeleton | Yes (`EmptyState`) | Load error card + action alert | **Fixed**: uses `calculateDepositAmount` from `lib/booking/config.ts` |
| `/client/settings` | Real Supabase (`app/_settings/*`) | `<Suspense>` `SettingsSkeleton` | N/A | Load error card + field/toast errors | Verified |

### Photographer (`app/(photographer)/**`)

| Route | Data Source | Loading State | Empty State | Error State | Audit Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/photographer` | **Fixed**: 100% real Supabase (`loadPhotographerBookingsAndPackages`, `gigs`, `loadUserVerificationBanner`) | `<Suspense>` mist skeleton | **Fixed**: empty `matchingGigs` renders `EmptyState` (no fake `INITIAL_GIGS`) | **Fixed**: redirects on signed-out/forbidden; alert card on load error | **Fixed** mock fallback on empty gigs and load errors |
| `/photographer/verification` | Real Supabase (`loadUserVerificationState`, `submitVerificationRequest`) | `<Suspense>` `VerificationSkeleton` | State-driven banner | Load error card + field/form/toast errors | Verified |
| `/photographer/portfolio` | Real Supabase (`loadPortfolio`, upload/caption/reorder/delete) | `<Suspense>` `PortfolioSkeleton` | Yes (`EmptyState`) | Load error card + inline/toast errors | Verified |
| `/photographer/packages` | Real Supabase (`loadMyPackages`, CRUD actions) | `<Suspense>` `PackagesSkeleton` | Yes (`EmptyState`) | Load error card + field/toast errors | Verified |
| `/photographer/calendar` | Real Supabase (`loadPhotographerCalendarData`, `setPhotographerAvailabilityBatch`) | `<Suspense>` `CalendarSkeleton` | Yes (`EmptyState`) | Load error card + conflict banner + toast | Verified |
| `/photographer/requests` | Real Supabase (`loadPhotographerBookingsAndPackages`, accept/reject/propose) | `<Suspense>` `RequestsSkeleton` | Yes (`EmptyState`) | Load error card + conflict banner + toast | Verified |
| `/photographer/projects` | Real Supabase (`loadPhotographerBookingsAndPackages`, `transitionBookingStatus`) | `<Suspense>` `ProjectsSkeleton` | Yes (`EmptyState`) | Load error card + toast | Verified |
| `/photographer/gigs` | Real Supabase (`loadPhotographerGigBoard`, `submitBidAction`) | `<Suspense>` mist skeleton | Yes (`EmptyState` + unverified gate) | Load error card + modal error | Verified |
| `/photographer/gigs/[id]` | Real Supabase (`loadPhotographerGigDetail`, `submitBidAction`) | `<Suspense>` mist skeleton | Unverified gate + closed state | Load error card + inline error | Verified |
| `/photographer/bids` | Real Supabase (`loadPhotographerOwnBids`) | `<Suspense>` mist skeleton | Yes (`EmptyState`) | Load error card | Verified |
| `/photographer/preview-lab` | Real Supabase signed upload URLs (`preview-lab` bucket) + Web Worker | `<Suspense>` `PreviewLabSkeleton` + progress bars | Yes (`EmptyState`) | Load error card + banner + per-row retry | Verified |
| `/photographer/settings` | Real Supabase (`app/_settings/*`) | `<Suspense>` `SettingsSkeleton` | N/A | Load error card + field/toast errors | Verified |

### Vendor (`app/(vendor)/**`)

| Route | Data Source | Loading State | Empty State | Error State | Audit Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/vendor` | Mock (`MOCK_QUOTES`, `MOCK_LOCATIONS`) | No | No | No | Left untouched — Vendor quotes & locations are FYP-II scope |
| `/vendor/settings` | Real Supabase (`app/_settings/*`) | `<Suspense>` `SettingsSkeleton` | N/A | Load error card + field/toast errors | Verified |

### Admin (`app/(admin)/**`)

| Route | Data Source | Loading State | Empty State | Error State | Audit Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/admin` | Real Supabase (`listAdminVerificationQueue`) | `<Suspense>` `AdminQueueSkeleton` | Yes (`EmptyState`) | Load error card | Verified (`requireAdmin()` + `proxy.ts`) |
| `/admin/verification/[id]` | Real Supabase (`loadAdminVerificationDetail`, 120s signed CNIC URLs, admin actions) | `<Suspense>` `AdminReviewSkeleton` | Yes (empty portfolio / missing CNIC) | Load error card + action/note errors + toast | Verified |

---

## 4. Bugs Found, Root Causes & Fixes (Steps 2, 4, 5)

1. **`gig-references` Storage SELECT RLS over-permissive (Step 5)**
   - *Root cause:* Policy in `0003_storage.sql` granted SELECT on `gig-references` to any verified photographer regardless of gig status or whether they bid. As a result, non-bidding verified photographers could sign URLs for closed, awarded, or expired gigs.
   - *Fix:* Added `public.can_read_gig_reference(text)` and tightened the `storage.objects` SELECT policy in `supabase/migrations/0013_qa_hardening.sql` to allow only the gig owner, admins, and verified photographers when the gig is `open` (before `bid_deadline`) or they have placed a bid.

2. **Compare view missing response time & event-date availability + unvalidated Server Action (Step 5)**
   - *Root cause:* `photographer_search_cards` and `get_photographers_for_compare` did not compute response time from `bids.created_at - gigs.created_at` or evaluate per-date availability, and `fetchComparePhotographersAction` accepted an unvalidated `string[]`.
   - *Fix:* Extended `photographer_search_cards`, `search_photographers`, and `get_photographers_for_compare(p_ids, p_event_date)` in `0013_qa_hardening.sql`; added Zod validation in `app/(public)/photographers/actions.ts`; wired both fields into `lib/search/photographers.ts` and `PhotographersSearchClient.tsx`.

3. **Concurrent accept / award race serialization & client price tampering during counter-proposal (Step 5)**
   - *Root cause:* Concurrent accepts or cross-gig awards on the same `(photographer_id, event_date)` passed pre-check `EXISTS` queries simultaneously before hitting the unique index, and `enforce_booking_update()` silently overwrote tampered client prices during counter-proposal acceptance rather than rejecting the tampered write.
   - *Fix:* Added transaction-scoped `pg_advisory_xact_lock` on `(photographer_id, event_date)` inside `enforce_booking_update()`, `prepare_booking_insert()`, and `award_gig_bid()` in `0013_qa_hardening.sql`, and explicitly rejected client writes that modify `price` or `deposit_amount`.

4. **`packages.price` allowed `0` PKR at DB level (Scenario b)**
   - *Root cause:* `0001_core_schema.sql` defined `check (price >= 0)`, which permitted direct PostgREST inserts of `price = 0` even though Zod required positive integers.
   - *Fix:* Replaced the constraint with `packages_price_positive_chk check (price > 0)` in `0013_qa_hardening.sql`.

5. **Leftover mock fallbacks & broken FYP-I data connections (Step 2)**
   - *Root cause:* `/client`, `/photographer`, `/photographers`, `/photographers/[id]`, and `/book/[photographerId]` retained `@/lib/mock` imports or hardcoded fixture arrays that masked database errors or empty states, and the home search bar (`/`) redirected to `/client` while ignoring inputs.
   - *Fix:* Removed all FYP-I mock fallbacks and mock `generateStaticParams`, replaced them with proper redirects/error cards/empty states, wired home search to `/photographers`, displayed all 4 `BOOKING_RULES_CONFIG` rules on `/book/[photographerId]`, and rendered real `item.src` thumbnails on search cards.

6. **Seeded demo reviews & response-time timestamps (Step 5)**
   - *Root cause:* Seeded gigs and bids had no explicit `created_at` timestamps (making derived response times near-zero), and single reviews per photographer yielded only 4.0 or 5.0 ratings.
   - *Fix:* Updated `scripts/seed.ts` (and regenerated `supabase/seed.sql`) with 18 demo reviews across completed bookings (varied averages/counts) and realistic `created_at` deltas between gigs and bids, then ran `npm run db:seed`.

7. **Account deletion storage cleanup missing `preview-lab` bucket**
   - *Root cause:* `deleteAccountAndData()` cleaned `avatars`, `portfolio`, `verification-docs`, and `gig-references`, omitting the Phase 10 `preview-lab` bucket.
   - *Fix:* Added `["preview-lab", userId]` to the best-effort cleanup list in `lib/account/delete-account.ts`.

8. **Next.js 16 Cache Components prerender error on dynamic public routes**
   - *Root cause:* Removing mock `generateStaticParams` caused Next.js 16 to prerender fallback shells for `/book/[photographerId]` and `/photographers/[id]`, where `PublicHeader`'s `usePathname()` ran outside a `<Suspense>` boundary.
   - *Fix:* Wrapped `<PublicHeader />` in `<Suspense>` inside `app/(public)/layout.tsx`.

9. **Step 5 Verification of Lazy Gig Expiry & Bundle Isolation**
   - Confirmed `expireOverdueGigsSafe` / `expire_overdue_gigs()` runs lazily on all gig read paths (`/photographer/gigs`, `/photographer/gigs/[id]`, `/photographer/bids`, `/photographer`, `/client/gigs`, `/client/gigs/[id]`, `/client`, `/gigs`) and before bids (`submitBidAction`) and awards (`award_gig_bid`), fully covering Vercel free-tier daily cron limits.
   - Confirmed `lib/supabase/admin.ts` starts with `import "server-only"`, zero `"use client"` modules import `supabase/admin`, and every `"use server"` module validates inputs with Zod.

---

## 5. Files Changed

### Database, Backend, Seed & QA Suite
- `supabase/migrations/0013_qa_hardening.sql` (new)
- `lib/database.types.ts` (regenerated from Supabase)
- `lib/search/photographers.ts`
- `lib/photographers/public-packages.ts`
- `lib/account/delete-account.ts`
- `app/(public)/photographers/actions.ts`
- `app/(public)/layout.tsx`
- `app/(public)/photographers/[id]/page.tsx`
- `app/(public)/book/[photographerId]/page.tsx`
- `app/(public)/gigs/page.tsx`
- `app/(client)/client/page.tsx`
- `app/(photographer)/photographer/page.tsx`
- `scripts/seed.ts` & `supabase/seed.sql`
- `scripts/qa/helpers.ts` (new)
- `scripts/qa/scenarios-a-c.ts` (new)
- `scripts/qa/scenarios-d-e.ts` (new)
- `scripts/qa/scenarios-f-i.ts` (new)
- `scripts/qa/run-all.ts` (new)
- `package.json` (added `test:qa` script)
- `docs/qa-report.md` (new)
- `docs/progress.md` (new)

### Minimal UI Files Touched (Wiring / Lint Fixes Only — No Restyling or Restructuring)
- `components/ui/skeleton.tsx` (1-line TS `type` alias fix for ESLint error)
- `components/ui/tabs.tsx` (1-line TS `type` alias fix for ESLint error)
- `app/(public)/page.tsx` (wired home search form to `/photographers` and FYP-I CTA links)
- `app/(public)/photographers/PhotographersSearchClient.tsx` (error banner, real `item.src` strip, compare response time & date availability rows, Zod object arg)
- `app/(public)/book/[photographerId]/BookingFormClient.tsx` (removed mock demo branch, full 4-rule `BOOKING_RULES_CONFIG` list, 0-packages empty state)
- `app/(photographer)/photographer/PhotographerDashboardClient.tsx` (stopped falling back to `INITIAL_GIGS` when DB returns `[]`; wired empty-state CTA to `/photographer/gigs`)
- `app/(client)/client/gigs/[id]/CompareBidsClient.tsx` (reused `calculateDepositAmount` from `lib/booking/config.ts`)

---

## 6. Unresolved / Deferred Items (Out of FYP-I Scope or Partner UI-Owned)

- **FYP-II routes & nav links (expected 404s until FYP-II):** `/academy`, `/vendors`, `/client/galleries`, `/client/messages`, `/client/academy`, `/photographer/academy`, `/vendor/quote-requests`, `/vendor/orders`, `/vendor/calendar`, `/vendor/reviews`, `/admin/users`, `/admin/bookings`, `/admin/gigs`, `/admin/courses`, `/admin/reports`, and mock data on `/vendor`.
- **UI-owned polish items (deferred to frontend owner):**
  - `/sign-up` does not yet render a separate "Agency" radio option (though backend supports `role: "agency"` and `business_name`).
  - `/sign-in` does not yet consume `?next=` query parameter after login (always redirects to role dashboard).
  - `/photographer/preview-lab` is not listed in `PHOTOGRAPHER_NAV_ITEMS` (`components/layout/nav-config.ts`).
  - `PublicHeader` always shows "Sign in" even when authenticated.
  - `components/patterns/MonthCalendar.tsx` `aria-selected` lint warning.
- **Deployment / ops items:**
  - `vercel.json` cron entry for `/api/cron/expire-gigs` (optional; lazy expiry already enforces expiry on every read, bid, and award).
  - Temporary connectivity route `app/api/health/route.ts` is marked for deletion before final production deploy.
  - Next.js `16.4.0` security upgrade (`next upgrade --agent=security`).
