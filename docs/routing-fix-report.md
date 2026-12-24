# Momnt Routing & Session Isolation Fix Report

**Date:** 2026-12-15  
**Scope:** Fix logged-out visitors landing in portals and eliminate cross-account bleed when signing in sequentially in the same browser.  
**Constraints followed:** No UI restyling/restructuring, no edits to applied migrations, no destructive DB commands, Supabase `auth.getUser()` + `public.profiles` is the sole identity source.

---

## 1. Diagnosis: Sources of Fake/Implicit Identity & Routing Bugs Found

### A. Fake / Implicit Identity, Default Roles, and Mock Fallbacks
| File | Issue Found |
| --- | --- |
| `lib/auth/roles.ts` | `dashboardPathForRole(role)` silently defaulted `null`/`undefined` to `"/client"`. When `profiles` lookup returned null in `proxy.ts`, an unresolved session fell through into `/client`. |
| `app/(vendor)/vendor/page.tsx` | Imported `MOCK_QUOTES` and `MOCK_LOCATIONS` from `@/lib/mock`, performed zero server session or role verification, and rendered mock vendor portal content unconditionally. |
| `app/(photographer)/photographer/PhotographerDashboardClient.tsx` | Contained hardcoded mock fixtures (`INITIAL_REQUESTS`, `INITIAL_SHOOTS`, `INITIAL_GIGS`), default `verificationStatus = "under_review"`, and a prototype `"Preview empty states"` toggle. |
| `app/(public)/gigs/new/GigPostingClient.tsx` | Defaulted component props to `signedIn = true` and `role = "client"`. |
| `app/(client)/client/layout.tsx`, `app/(photographer)/photographer/layout.tsx`, `app/(vendor)/vendor/layout.tsx` | Performed no server-side session or role check in the portal layout (and `vendor/layout.tsx` lacked `<Suspense>`). |
| `components/layout/PublicHeader.tsx` | Never checked Supabase session state; always rendered a static `"Sign in"` button even while a user was already signed in, making users think they were logged out before clicking into portals. |
| `app/(public)/gigs/page.tsx` | Rendered the live photographer bid board (`GigBoardClient`) or private client gigs list directly on the public `/gigs` URL whenever any session cookie was present. |
| Contexts / Storage / Role Switchers | Verified none existed (`localStorage`, `sessionStorage`, `document.cookie`, `RoleContext`, `AuthContext`, or demo role switchers: **0 found**). |

### B. Public Layout, Navbar, Footer & Homepage Link Audit
| File | Link / Target | Status |
| --- | --- | --- |
| `components/layout/PublicHeader.tsx` | `/`, `/photographers`, `/gigs`, `/academy`, `/vendors`, `/sign-in` | Updated: now session-aware; logged-out shows `Sign in`, `Sign up`, and routes `Gigs` (`/sign-in?next=%2Fgigs`) and `Bookings` (`/sign-in?next=%2Fclient%2Fbookings`) through sign-in; logged-in shows links to the user's own role portal only + `Sign out`. |
| `components/layout/PublicFooter.tsx` | `/`, `/photographers`, `/gigs`, `/academy`, `/vendors` | Safe (no portal links). |
| `app/(public)/page.tsx` | Hero search -> `/photographers?...`, "Browse photographers" -> `/photographers` | Safe (public). |
| `app/(public)/page.tsx` | "Post a brief" -> `/gigs/new` | Updated -> `/gigs` (public landing page; `/gigs/new` is also guarded by `proxy.ts` + server page guard). |
| `app/(public)/page.tsx` | **FLAGGED:** "Explore courses" -> `/client` | Fixed -> `/sign-in?next=%2Fclient`. |
| `app/(public)/page.tsx` | **FLAGGED:** "View directory" -> `/vendor` | Fixed -> `/sign-in?next=%2Fvendor`. |

### C. Root Causes of Account Bleed & Back-Button Stale Portals
1. **No server cache invalidation on auth transitions:** `signIn`, `signUp`, `signOut`, `updatePassword`, and `deleteAccount` did not call `revalidatePath("/", "layout")`.
2. **Missing `Cache-Control: private, no-store` on portal/auth routes:** `lib/supabase/proxy.ts` allowed browser HTTP cache / Back-button navigation to display prior portal pages after sign-out.
3. **Client state retention across sequential logins:** Portal layouts were not keyed by `session.id`, so client components holding `useState(initialBookings)` could preserve prior account state across in-browser account switches.
4. **Sign-out redirect & router cache:** `PortalLayout` submitted a plain `<form action={signOut}>` redirecting to `/sign-in` without calling `router.replace("/")` + `router.refresh()`.
5. **`?next=` dropped on redirects and ignored by auth forms:** `lib/supabase/proxy.ts` stripped query params (`url.search = ""`) on redirect to `/sign-in`, did not redirect already-signed-in visitors away from `/sign-in` or `/sign-up`, and `signIn`/`signUp` ignored `?next=`.

---

## 2. Changes Implemented

1. **Strict Server Identity & Role Helpers (`lib/auth/roles.ts`, `lib/auth/session.ts`):**
   - `dashboardPathForRole(null | undefined)` now returns `"/sign-in"` instead of defaulting to `"/client"`.
   - Added `portalPrefixForPath`, `isPathAllowedForRole`, and `resolvePostAuthRedirect` (honours validated same-origin `?next=` when permitted for the user's role; rejects external/protocol-relative/backslash URLs and cross-role targets).
   - Added `getServerSessionUser()` and `requirePortalSession(allowedRoles, nextPath)` backed strictly by `supabase.auth.getUser()` and `public.profiles`.
2. **Hardened `proxy.ts` / `lib/supabase/proxy.ts`:**
   - Confirmed `proxy.ts` matcher covers all portal routes (`/client`, `/photographer`, `/vendor`, `/admin`, subroutes), `/gigs/new`, `/sign-in`, `/sign-up`, and public routes.
   - Attaches `Cache-Control: private, no-store, no-cache, must-revalidate, max-age=0`, `Pragma: no-cache`, and `Vary: Cookie` on all portal, protected, and auth-entry responses while preserving refreshed cookies on redirects.
   - Logged-out requests to any portal route or `/gigs/new` redirect `307` to `/sign-in?next=<encoded path+query>`.
   - Wrong-role requests redirect `307` to the user's own `dashboardPathForRole(profile.role)` (never defaulting a missing profile role into `/client`).
   - Signed-in `GET`/`HEAD` visits to `/sign-in` or `/sign-up` redirect `307` to `resolvePostAuthRedirect(profile.role, next)` (leaving `POST` Server Actions intact).
3. **Portal Layout Server Guards & Per-User Subtree Keying:**
   - Added `components/layout/PortalSessionGuard.tsx` and wrapped `<PortalLayout>` in every portal layout (`client`, `photographer`, `vendor`, `admin`) inside `<Suspense>`, gating access on the server and keying the portal subtree by `session.id` so switching accounts forces a clean React remount.
   - Removed all mock data from `app/(vendor)/vendor/page.tsx` and `app/(photographer)/photographer/PhotographerDashboardClient.tsx`; removed the prototype `"Preview empty states"` toggle; changed `GigPostingClient` defaults to `signedIn = false, role = null` and guarded `app/(public)/gigs/new/page.tsx`.
4. **Public Routes & Session-Aware Navbar:**
   - Defined clear public routes (`/`, `/photographers`, `/photographers/[id]`, `/gigs`, `/sign-in`, `/sign-up`, `/auth/callback`) that render without a session and never expose portal workspaces or private user data.
   - Updated `app/(public)/gigs/page.tsx` to a strictly public read-only landing page with role-appropriate CTAs only.
   - Updated `app/(public)/layout.tsx` and `components/layout/PublicHeader.tsx` to read the real server session via `getServerSessionUser()` and render Sign in / Sign up (logged out) or own-portal links + Sign out (logged in).
   - Updated flagged homepage links in `app/(public)/page.tsx`.
5. **Auth Flow, `?next=`, and Clean Sign-Out:**
   - Updated `lib/validators/auth.ts`, `app/(auth)/actions.ts`, `app/(auth)/sign-in/page.tsx`, `app/(auth)/sign-up/page.tsx`, and `app/auth/callback/route.ts` to preserve and honour validated same-origin `?next=` and call `revalidatePath("/", "layout")` on every auth state change.
   - Added `signOutSession()` (clears Supabase session + calls `revalidatePath("/", "layout")`) and updated `PortalLayout` and `PublicHeader` sign-out handlers to run `await signOutSession(); router.replace("/"); router.refresh();`. Also updated `signOut()` fallback redirect to `"/"` and added `revalidatePath("/", "layout")` to `deleteAccount`.

> **Note on One Session per Browser:** Supabase SSR stores the authenticated session in browser cookies shared across tabs of the same browser profile. Signing in as Account B in the same browser intentionally replaces Account A's session with Account B (one active session per browser). With `revalidatePath("/", "layout")`, `Cache-Control: private, no-store`, and `key={session.id}` on portal layouts, Account B now sees strictly Account B's portal and data with zero bleed from Account A. To test two accounts simultaneously, use two separate browser profiles or an incognito window.

---

## 3. Files Touched

### Backend, Routing, Guard & QA Files
- `lib/auth/roles.ts` — removed `/client` fallback for null roles; added `portalPrefixForPath`, `isPathAllowedForRole`, `resolvePostAuthRedirect`, hardened `safeNextPath`.
- `lib/auth/session.ts` *(new)* — `getServerSessionUser()` and `requirePortalSession()`.
- `lib/supabase/proxy.ts` — `?next=` preservation, signed-in `/sign-in` & `/sign-up` redirect, `/gigs/new` guard, missing-profile safety, `Cache-Control: private, no-store` headers.
- `lib/validators/auth.ts` — optional `next` field in `signInSchema` and `signUpSchema`.
- `app/(auth)/actions.ts` — `revalidatePath("/", "layout")`, validated `?next=` redirect on `signIn`/`signUp`, `signOutSession()`, `signOut()` redirect to `"/"`.
- `app/auth/callback/route.ts` — role-checked `resolvePostAuthRedirect` and `Cache-Control: private, no-store`.
- `app/_settings/actions.ts` — `revalidatePath("/", "layout")` on account deletion.
- `components/layout/PortalSessionGuard.tsx` *(new)* — server session/role gate and `session.id`-keyed boundary for all portal layouts.
- `app/(client)/client/layout.tsx` — wrapped portal in `PortalSessionGuard(["client", "agency"])`.
- `app/(client)/client/page.tsx` — updated fallback redirects to include `?next=` and resolve actual role.
- `app/(photographer)/photographer/layout.tsx` — wrapped portal in `PortalSessionGuard(["photographer"])`.
- `app/(photographer)/photographer/page.tsx` — updated fallback redirects to include `?next=` and resolve actual role.
- `app/(vendor)/vendor/layout.tsx` — added `<Suspense>` and `PortalSessionGuard(["vendor"])`.
- `app/(vendor)/vendor/page.tsx` — removed `MOCK_QUOTES` / `MOCK_LOCATIONS` and wired `requirePortalSession(["vendor"], "/vendor")`.
- `app/(admin)/admin/layout.tsx` — unified on `PortalSessionGuard(["admin"])` wrapping `<PortalLayout>`.
- `app/(public)/layout.tsx` — passed server-resolved session viewer into `<PublicHeader>`.
- `app/(public)/gigs/page.tsx` — converted to strictly public read-only landing page with role-appropriate CTA links only.
- `app/(public)/gigs/new/page.tsx` — enforced `requirePortalSession(["client", "agency"], "/gigs/new")`.
- `scripts/qa/routing.test.ts` *(new)* — automated fetch + cookie-jar routing and session isolation suite.
- `package.json` — added `"test:routing"` script.
- `docs/routing-fix-report.md` *(new)* — this report.

### Minimal UI Files Touched (Wiring / Routing Only — Zero Restyling)
- `components/layout/PublicHeader.tsx` — wired `viewer` prop for logged-out (`Sign in`, `Sign up`, `Bookings`/`Gigs` -> `/sign-in?next=...`) vs logged-in (own role portal links + `Sign out` with `router.replace("/")` + `router.refresh()`).
- `components/layout/PortalLayout.tsx` — wired `Sign out` button to `signOutSession()` + `router.replace("/")` + `router.refresh()`.
- `app/(public)/page.tsx` — updated 3 href targets (`/gigs/new` -> `/gigs`, `/client` -> `/sign-in?next=%2Fclient`, `/vendor` -> `/sign-in?next=%2Fvendor`).
- `app/(auth)/sign-in/page.tsx` — read `?next=` via `useSearchParams()` inside `<Suspense>`, passed to `signIn`, preserved on Sign up link.
- `app/(auth)/sign-up/page.tsx` — read `?next=` via `useSearchParams()` inside `<Suspense>`, passed to `signUp`, preserved on Sign in link.
- `app/(photographer)/photographer/PhotographerDashboardClient.tsx` — removed hardcoded mock fixtures (`INITIAL_REQUESTS`, `INITIAL_SHOOTS`, `INITIAL_GIGS`) and prototype `"Preview empty states"` toggle; defaulted to empty arrays.
- `app/(public)/gigs/new/GigPostingClient.tsx` — changed default props from `signedIn = true, role = "client"` to `signedIn = false, role = null`.

---

## 4. Verification & Test Results

| Check / Suite | Result | Details |
| --- | --- | --- |
| `npx tsc --noEmit` | **PASS** | 0 errors |
| `npm run lint` | **PASS** | 0 errors (2 pre-existing warnings in `MonthCalendar.tsx` and `postcss.config.mjs`) |
| `npm run build` | **PASS** | 37/37 routes built cleanly (Next.js 16.4.0 Turbopack + Cache Components) |
| `npm run test:routing` | **PASS (9/9)** | Tested against live `next start` server with browser-accurate cookie jar & real `/auth/callback` sessions |
| `npm run test:qa` | **PASS (21/21)** | Full FYP-I backend RLS, booking, verification, gig, notification, preview-lab & security regression suite |
| `npm run test:gigs` | **PASS (6/6)** | Gig validators & RLS suite |
| Post-run DB hygiene | **PASS** | `0` leftover `@momnt-qa.local` test users |

### `npm run test:routing` Scenarios Verified (9/9)
1. **Role helpers & `?next=` safety:** `dashboardPathForRole(null|undefined) === "/sign-in"`; blocks `https://evil.com`, `//evil.com`, `/\evil.com`, and cross-role `?next=`.
2. **Logged-out portal blocking (19 routes):** `/client`, `/client/bookings`, `/client/gigs`, `/client/settings`, `/photographer`, `/photographer/calendar`, `/photographer/requests`, `/photographer/projects`, `/photographer/gigs`, `/photographer/bids`, `/photographer/packages`, `/photographer/portfolio`, `/photographer/verification`, `/photographer/preview-lab`, `/photographer/settings`, `/vendor`, `/vendor/settings`, `/admin`, `/gigs/new` all return `307` -> `/sign-in?next=<encoded>` with `Cache-Control: private, no-store`.
3. **Logged-out public pages:** `/`, `/photographers`, `/gigs`, `/sign-in`, `/sign-up` return `200` with `Sign in` / `Sign up` navbar, no direct `/client` or `/vendor` hrefs, no portal chrome, and no user/mock data.
4. **Client role guard & auth-page redirect:** Signed-in client opens `/client` (`200`), is redirected `307` -> `/client` from `/photographer`, `/photographer/requests`, `/vendor`, `/admin`, `/sign-in`, and `/sign-up`; public navbar shows `Client portal` + `Sign out` only.
5. **Photographer A vs Photographer B isolation:** Photographer A sees only A's booking on `/photographer` and `/photographer/requests` (never B's, no mock fixtures) and is blocked from `/client` and `/gigs/new`; Photographer B sees only B's booking (never A's).
6. **Vendor & Admin portals:** Vendor sees real profile name with zero mock quotes/locations and is blocked from `/admin`; Admin opens `/admin` (`200`).
7. **`?next=` handling:** Valid same-origin `/client/bookings` is honoured; external `https://evil.example/steal` and cross-role `/photographer` fall back to `/client`.
8. **Sign-out + Back-button / stale-cookie replay:** Revoking session and re-requesting `/photographer` (both with stale cookie replay and with cleared cookies) returns `307` -> `/sign-in?next=%2Fphotographer` with `no-store` and zero portal HTML.
9. **Same-browser sequential login (Account B after Account A):** Signing in as Photographer B in the same cookie jar after Photographer A shows strictly Photographer B's data with zero bleed from A; subsequently signing in as Client blocks `/photographer` (`307` -> `/client`) and renders `/client` only.

### How to Re-Run
```powershell
npm run build
npm run test:routing
npm run test:qa
```
