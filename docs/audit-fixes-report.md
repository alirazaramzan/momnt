# Momnt Website Audit — Functional Fixes Report

**Branch:** `fix/audit-functional` (created from `main` `b4aac26` with `origin/fix/routing-session` cleanly merged so migrations `0001`–`0013`, `signOutSession`, `test:qa`, and `test:routing` are included)  
**Date:** 2026-12-24  
**Migration Added:** `supabase/migrations/0014_audit_functional_fixes.sql` (applied via `supabase db push`, types regenerated in `lib/database.types.ts`)

---

## 1. Summary of All 11 Fixes Implemented

| # | Fix | Root Cause / Implementation | Acceptance Verified |
| :- | :--- | :--- | :--- |
| **1** | **Session-aware headers** | Commit `04d8319` had reverted `app/(public)/layout.tsx` to `<PublicHeader />` with no viewer prop. Restored async `PublicHeaderWithSession` wrapped in `<Suspense fallback={<PublicHeaderSkeleton />}>` and added `await connection()` in `lib/auth/session.ts` so Next.js 16 Cache Components reads session dynamically per request with zero flash of Sign in/Sign up. | Verified via `npm run test:routing` on `/`, `/photographers`, `/gigs`, `/gigs/new`: signed-in users never see Sign in/Sign up and always see avatar menu; logged-out visitors never see avatar menu. |
| **2** | **Avatar dropdown menu in every header** | Added Base UI-backed `components/ui/dropdown-menu.tsx` (`@base-ui/react/menu`) and `components/layout/UserAvatarMenu.tsx` (avatar or initials fallback, keyboard accessible, closes on outside click & Escape). Menu items: **Profile** (`/photographers/[id]` for photographers, role settings/portal for others), **Account settings**, and **Sign out** (`signOutSession` + `router.replace("/")` + `router.refresh()`). Replaced loose Sign out buttons in `PublicHeader` and all portal headers via `PortalSessionGuard` -> `PortalLayout`. | Verified `data-testid="user-avatar-menu"` present on public pages (when signed in) and portal headers; absent when logged out. |
| **3** | **Password show/hide eye icon** | Added reusable `components/ui/password-input.tsx` (`type="button"`, `aria-label="Show password"` / `"Hide password"`, `aria-pressed`, visible focus ring, never submits form). Wired into `/sign-in`, `/sign-up`, and `/reset-password`. Fixed SSR `<Suspense>` boundaries on `/sign-in` and `/sign-up` so forms render immediately in SSR HTML. | Verified `aria-label="Show password"` present in SSR HTML on `/sign-in`, `/sign-up`, and `/reset-password`. |
| **4** | **Sign-up role dropdown + Agency field** | Replaced role radio cards on `/sign-up` with existing `<Select id="signup-role" name="role">` (`Client`, `Agency`, `Photographer`, `Vendor`; `admin` impossible in UI, Zod, and DB trigger). Selecting `Agency` reveals required `Business or agency name` field; `signUpSchema` validates it and `handle_new_user()` in migration `0014` persists `profiles.business_name`. | Verified via `test:routing` (HTML `<select>` options, no `admin`) and `test:qa` (Zod & DB trigger persistence of `role='agency'` + `business_name`, `admin` rejected/downgraded). |
| **5** | **Photographer profile gallery & lightbox** | Replaced static `PhotographerProfileClient` grid with interactive gallery: clicking any thumbnail switches the main hero frame with smooth fade transition (`motion-reduce:transition-none`), clicking main frame opens full-screen lightbox (`role="dialog"`, prev/next buttons, `ArrowLeft`/`ArrowRight`, `Escape`, touch swipe, `"n / total"` counter), and > 9 images paginate cleanly in pages of 9 thumbnails. | Verified build & TypeScript cleanly; interactive gallery/lightbox respects `prefers-reduced-motion`. |
| **6** | **Booking cancellation reason & optional decline reason** | Added migration `0014_audit_functional_fixes.sql` (`bookings.cancellation_reason`, `cancelled_by`, `cancelled_at`; updated `enforce_booking_update()` requiring 1..300 char reason on cancel, stamping `cancelled_by` + `cancelled_at`, rejecting post-cancel edits while preserving `ON DELETE SET NULL`). Updated `lib/validators/booking.ts`, `lib/booking/actions.ts`, `lib/booking/queries.ts`, `lib/email/templates.ts` (`bookingCancelledTemplate`), `lib/email/notifications.ts` (`notifyBookingCancelled`), and created `components/booking/BookingCancelDialog.tsx` (presets: *Change of plans*, *Found another photographer*, *Date or location changed*, *Budget issue*, *Other* + required detail for Other, max 300 chars; plus optional decline reason mode). Wired into `/client/bookings`, `/photographer/projects`, `/photographer/requests`, and `/photographer` dashboard; reason shown to counterparty. | Verified in both `test:qa` and `test:routing`: Zod & DB reject missing/blank reason, stamp `cancelled_by`/`cancelled_at`, reject post-cancel modification, and allow account deletion (`ON DELETE SET NULL`). |
| **7** | **Submit for verification CTA on `/photographer/portfolio`** | Extended `loadPortfolio()` to load `loadUserVerificationBanner()`. Renders a clear primary `"Submit for verification"` button linking to `/photographer/verification` when status is unverified (`not_submitted`) or `rejected`, and a status `<Chip>` when `pending`, `under_review`, `more_info_requested`, or `verified`. Added non-blocking `"X portfolio images added (10 recommended)"` hint. | Verified build, types, and non-blocking workflow. |
| **8** | **Label renames** | Renamed `"Public site"` -> `"Back to homepage"` in `PortalLayout.tsx` (desktop header & mobile More drawer; confirmed zero remaining occurrences of `"Public site"`). Renamed `"Professional"` -> `"Profession"` in `PhotographersSearchClient.tsx`. | Verified via `test:routing` assertions (`Back to homepage`, no `Public site`; `>Profession<`, no `>Professional<`). |
| **9** | **"View Profile" button on photographer cards** | Added `profileHref` prop and secondary `"View Profile"` button to `PhotographerCard.tsx` alongside `"Book this date"`, passed `profileHref={`/photographers/${ph.id}`}` in `PhotographersSearchClient.tsx`, and aligned compare modal button label to `"View Profile"`. | Verified in `test:routing` on `/photographers`. |
| **10** | **Homepage search gate** | Split `app/(public)/page.tsx` into Server Component + `HomePageClient.tsx` passing live `signedIn` boolean (`getServerSessionUser()`). Added `buildHomeSearchDestination()` in `lib/auth/roles.ts`: signed-in submits to `/photographers?...`; logged-out submits to `/sign-in?next=<encoded /photographers?...>`. Confirmed `?next=/photographers?...` is allowed for all roles while blocking external and cross-role portal URLs. | Verified in `test:routing` (`data-search-gated="true"` logged out, `"false"` signed in, `buildHomeSearchDestination`, and `/auth/callback?next=/photographers?...` for client, photographer, and vendor). |
| **11** | **`/gigs` landing card images & local image slots** | Created `public/images/home/`, `public/images/gigs/`, and `public/images/categories/`. Added `lib/images/local-slots.ts` and `components/brand/LocalImageSlot.tsx` (renders `next/image` with `width`, `height`, `alt`, `sizes` when local file exists; falls back to `PhotoPlaceholder` when missing). Wired into the 3 `/gigs` cards and 3 homepage tiles. Documented every missing file path and size in `docs/image-needs.md`. | Verified zero broken images, zero hotlinks, and complete asset checklist in `docs/image-needs.md`. |

---

## 2. Files Changed & Created

### Database & Types
- `supabase/migrations/0014_audit_functional_fixes.sql` *(new)*
- `lib/database.types.ts` *(regenerated via `supabase gen types typescript --linked`)*

### Backend, Auth, Booking, Email & Image Helpers
- `lib/auth/session.ts` — added `await connection()` and `avatarUrl` selection
- `lib/auth/roles.ts` — added `buildHomeSearchDestination()`
- `lib/validators/auth.ts` — added `business_name` requirement for `role === "agency"`
- `lib/validators/booking.ts` — added `CANCELLATION_REASON_PRESETS`, `MAX_CANCELLATION_REASON_LENGTH`, required `cancellation_reason` validation when `next_status === "cancelled"`
- `lib/booking/queries.ts` — selected & enriched `cancellationReason`, `cancelledBy`, `cancelledByName`, `cancelledAt`
- `lib/booking/actions.ts` — persisted `cancellation_reason` + `cancelled_by` on cancel, dispatched `notifyBookingCancelled`, returned `cancellationReason`/`note`
- `lib/email/templates.ts` — added `bookingCancelledTemplate`
- `lib/email/notifications.ts` — added `sendBookingCancelled` & `notifyBookingCancelled`
- `lib/images/local-slots.ts` *(new)* — local `public/images/` disk presence check
- `app/(auth)/actions.ts` — passed agency `business_name` in signup metadata
- `app/(photographer)/photographer/portfolio/data.ts` — loaded `verificationBanner`

### UI Components & Pages
- `components/ui/dropdown-menu.tsx` *(new)* — Base UI `@base-ui/react/menu` accessible dropdown
- `components/ui/password-input.tsx` *(new)* — accessible password show/hide eye toggle
- `components/ui/index.ts` — exported `dropdown-menu` and `password-input`
- `components/layout/UserAvatarMenu.tsx` *(new)* — avatar/initials dropdown menu (Profile, Account settings, Sign out)
- `components/layout/PublicHeader.tsx` — replaced loose Sign out with `UserAvatarMenu`
- `components/layout/PortalLayout.tsx` — renamed `"Public site"` -> `"Back to homepage"` (desktop & mobile), replaced loose Sign out with `UserAvatarMenu`
- `components/layout/PortalSessionGuard.tsx` — passes real authenticated user (`id`, `role`, `fullName`, `avatarUrl`) to `PortalLayout`
- `components/booking/BookingCancelDialog.tsx` *(new)* — cancellation reason dialog (required) & optional decline reason dialog
- `components/brand/LocalImageSlot.tsx` *(new)* — `next/image` with `PhotoPlaceholder` fallback
- `components/patterns/PhotographerCard.tsx` — added `profileHref` + `"View Profile"` button
- `app/(public)/layout.tsx` — restored `PublicHeaderWithSession` + `PublicHeaderSkeleton`
- `app/(public)/page.tsx` & `app/(public)/HomePageClient.tsx` *(new)* — search gate + local hero image slots
- `app/(public)/gigs/page.tsx` — added `LocalImageSlot` image headers to the 3 step cards
- `app/(public)/photographers/PhotographersSearchClient.tsx` — `"Profession"` label + `"View Profile"` button on cards & compare
- `app/(public)/photographers/[id]/PhotographerProfileClient.tsx` — interactive thumbnail gallery, pagination (> 9), full-screen lightbox
- `app/(auth)/sign-in/page.tsx`, `app/(auth)/sign-up/page.tsx`, `app/(auth)/reset-password/page.tsx` — password eye toggles, role `<Select>` dropdown + agency field, non-blank SSR forms
- `app/(client)/client/layout.tsx`, `app/(photographer)/photographer/layout.tsx`, `app/(vendor)/vendor/layout.tsx`, `app/(admin)/admin/layout.tsx` — wired `PortalSessionGuard` with `portalName` + `navItems`
- `app/(client)/client/page.tsx`, `app/(photographer)/photographer/page.tsx` — restored `?next=` + role-resolved redirects
- `app/(client)/client/bookings/ClientBookingsClient.tsx`, `app/(photographer)/photographer/projects/ProjectsClient.tsx`, `app/(photographer)/photographer/requests/RequestsClient.tsx`, `app/(photographer)/photographer/PhotographerDashboardClient.tsx` — cancellation & decline reason dialogs + counterparty reason display
- `app/(photographer)/photographer/portfolio/PortfolioClient.tsx` — `"Submit for verification"` CTA, status chip, and `"X portfolio images added (10 recommended)"` hint
- `public/images/{home,gigs,categories}/.gitkeep` *(new)*

### Tests, Config & Documentation
- `package.json` — restored `"test:routing"` script
- `scripts/qa/routing.test.ts` — extended from 9 to 12 tests (headers across 4 routes, portal labels/avatar, search gate, auth UI toggles & role dropdown, cancellation reason DB/Zod/immutability)
- `scripts/qa/scenarios-a-c.ts` — added Agency `business_name` + role validation tests
- `scripts/qa/scenarios-d-e.ts` — updated cancel calls & added DB-level cancellation reason & immutability assertions
- `scripts/qa/scenarios-f-i.ts` — passed `cancellation_reason` in account-deletion test (also validates `cancelled_by ON DELETE SET NULL`)
- `docs/image-needs.md` *(new)* — missing local image inventory and recommended sizes
- `docs/audit-fixes-report.md` *(new)* — this report

---

## 3. Verification Results

| Check / Suite | Result | Details |
| :--- | :--- | :--- |
| `npx tsc --noEmit` | **PASS** | 0 errors |
| `npm run lint` | **PASS** | 0 errors (2 pre-existing warnings in `MonthCalendar.tsx` and `postcss.config.mjs`) |
| `npm run build` | **PASS** | 37/37 routes compiled & generated cleanly |
| `npm run test:routing` | **PASS (12/12)** | Live `next start` server + browser cookie jar |
| `npm run test:qa` | **PASS (21/21)** | Full RLS-scoped FYP-I suite (including Agency signup & cancellation reason DB enforcement) |
| `npm run test:gigs` | **PASS (6/6)** | Gig validators & Phase 9 RLS |
| Post-run DB hygiene | **PASS** | `0` leftover `@momnt-qa.local` test users |

---

## 4. Remaining / Follow-Up Items
- **Local photographs:** Drop final `.jpg` files into `public/images/home/` and `public/images/gigs/` using the exact paths in `docs/image-needs.md` (currently rendering clean `PhotoPlaceholder` gradients automatically).
- **Separate brand revamp pass:** Visual restyling intentionally deferred to the follow-up branch as requested.
- **Next.js `16.4.0` security advisory:** `next build` continues to recommend upgrading Next.js via `next upgrade --agent=security` (left untouched to avoid unrequested dependency upgrades).
- **Untracked reference folder:** `docs/design-reference/` remains untracked in the working tree (not modified).
