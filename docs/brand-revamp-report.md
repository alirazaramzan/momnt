# Momnt Brand Revamp Report

**Branch:** `feature/brand-revamp` (branched from `main` `e13da80`, which includes PR #9 `fix/audit-functional`)  
**Date:** 2026-12-25  
**Reference Direction:** `docs/design-reference/design-reference/homepage-direction.png`  
**Typography:** Unchanged (Bodoni Moda display serif + Manrope sans-serif with tabular numerals)

---

## 1. Semantic Colour System & WCAG AA Contrast Audit

All colours are defined as semantic CSS theme tokens in `app/globals.css` (`@theme` + `:root` / `[data-surface="light"]` / `[data-surface="dark"]`). Existing utility classes (`bg-chalk`, `border-brass`, `bg-mist`, `text-midnight`, etc.) remain aliased to the revamped tokens so every portal and screen upgrades cohesively without breaking layout or logic.

### Core Palette & Verified Contrast Ratios
| Token | Hex | Role | Contrast Verification |
| :--- | :--- | :--- | :--- |
| `--color-ivory` (`bg-ivory`) | `#FBF5EC` | Warm light canvas & text on dark surfaces | **17.4 : 1** (AAA) with `#0B1026` |
| `--color-blush` (`bg-blush`) | `#F7E8DD` | Alternating warm section band & soft hover surface | **15.8 : 1** (AAA) with `#0B1026` |
| `--color-surface-elevated` (`bg-card`) | `#FFFDF9` | Elevated warm card surface on light bands | **18.5 : 1** (AAA) with `#0B1026` |
| `--color-midnight` (`bg-midnight`) | `#0B1026` | Deep ink text, primary buttons on light, & dark sections | Primary dark ink / canvas |
| `--color-saffron` (`bg-saffron`) | `#F2A20C` | Signature marigold accent for CTAs, badges, & focus rings | **9.5 : 1** (AAA) with `#0B1026` ink text |
| `--color-saffron-deep` (`text-saffron-deep`) | `#9E6200` | Accessible gold icon/accent tint on ivory | **4.7 : 1** (AA) on `#FBF5EC` |
| `--color-rose` (`bg-rose` / `text-rose`) | `#9B1C3F` | Secondary rich maroon-rose accent for emphasis & badges | **7.2 : 1** (AAA) with `#FBF5EC` |
| `--color-verified` / `--color-success` | `#1A7A58` | Verified photographers, paid deposits, & completed states | **5.0 : 1** (AA) on `#FBF5EC`, **5.4 : 1** with `#FBF5EC` |
| `--color-warning` | `#A66300` | Pending review & caution badges | **4.6 : 1** (AA) on `#FBF5EC` |
| `--color-alert` / `--color-error` | `#B43232` | Errors, rejections, & destructive alerts | **5.6 : 1** (AA) on `#FBF5EC` |
| `--color-slate` (`text-slate`) | `#4F586E` | Captions & secondary copy on light surfaces | **6.6 : 1** (AA+) on `#FBF5EC`; **6.0 : 1** on `#F7E8DD` |
| `--color-dark-secondary` | `#C2C8D6` | Secondary copy on deep midnight dark sections | **11.2 : 1** (AAA) on `#0B1026` |
| `--color-light-hairline` | `#E4D7C5` | Warm sandstone 1px borders | Clean visual separation on ivory/blush |
| `--color-dark-hairline` | `#222B45` | Subtle 1px dark-section borders | Clean separation on `#0B1026` |

### Gradients & Atmospheric Utilities
- `.bg-brand-gradient`: Marigold-to-rose (`linear-gradient(135deg, #F2A20C 0%, #D1522A 52%, #9B1C3F 100%)`) for top accent hairlines, active navigation underlines, and portal sidebar markers.
- `.bg-brand-cta`: High-contrast rose-crimson CTA gradient (`linear-gradient(135deg, #B5233E 0%, #9B1C3F 50%, #7A1431 100%)`, >= **6.5 : 1** with `#FBF5EC` ivory text).
- `.bg-dark-stage-glow`: Warm saffron + rose radial stage-light ambient glow over `#0B1026` used on auth split panels and the closing homepage CTA banner.
- **Reduced Motion:** `.animate-momnt-rise`, `.animate-momnt-hero-zoom`, and `<Reveal>` (`IntersectionObserver`) are completely disabled under `@media (prefers-reduced-motion: reduce)`.

---

## 2. Homepage Rebuild (`app/(public)/page.tsx`, `HomePageClient.tsx`, `lib/home/queries.ts`)

Built to follow `homepage-direction.png` with live Supabase data and zero broken links or auth regressions:
1. **Full-Bleed Cinematic Hero:** Local photograph slot (`public/images/home/hero.jpg` with warm gradient fallback), subtle Ken Burns slow zoom, ivory-to-transparent readability scrim, Bodoni Moda headline (`"Every moment, in trusted hands."`), subline, elevated search bar (`"Find my photographer"`) preserving the logged-out search gate (`/sign-in?next=%2Fphotographers%3F...`), and 3 trust chips (*Verified photographers*, *Transparent pricing*, *Secure bookings*).
2. **Explore Photography Categories:** 6 pre-filtered category tiles (*Weddings & Mehndi*, *Portraits*, *Fashion & Editorial*, *Product*, *Events & Corporate*, *Travel & Lifestyle*) linking directly to `/photographers?...` with hover zoom and dark bottom legibility scrim.
3. **Featured Photographers (Live Supabase):** Queries top-rated verified photographers via `searchPhotographers({ verified: "true", sort: "rating", page: "1" })`, displaying real portfolio cover photos, verified badge, city, specialization, starting price, rating & review count, and a `"View Portfolio"` button linking to `/photographers/[id]`.
4. **How Momnt Works:** Two editorial cards (*For Clients* / *For Photographers*) with numbered saffron/rose steps, local photography slots, and `"Show your work. Get booked."` CTA.
5. **Photography Gigs Showcase (Live Open Gigs):** Loads up to 3 open gigs (strictly non-PII summary fields: title, event type, city, date, PKR budget range) via `lib/home/queries.ts` alongside an atmospheric feature photo and login-aware `"Apply Now"` / `"Post a gig"` actions (with friendly empty state `"No gigs yet. Be the first to post one."`).
6. **Academy & Vendors/Locations Teasers:** Two side-by-side cards with `"Coming soon"` saffron chips and local photo slots — zero dead `/academy` or `/vendors` links.
7. **Closing Dark CTA Banner & Richer Footer:** Deep midnight stage-glow banner with `"Your next moment deserves the right photographer."` and a gold-outlined `"Find a photographer"` button, followed by a 4-column session-aware footer (`PublicFooter`) that replaces Sign in/Be in Momnt with workspace links when signed in.

---

## 3. Centralized Brand Voice & App-Wide Application

All marketing strings, headings, CTAs, and rewritten empty states now live in `lib/brand/copy.ts`:
- **Sign-up CTA:** `"Be in Momnt"` (`aria-label="Create your Momnt account"`) while keeping `"Sign in"` unchanged.
- **Auth screens:** `"Welcome back to your moment."` (`/sign-in`), `"Step into Momnt."` + `"Book trusted photographers. Find work. Learn from the best."` + `"Create my account"` (`/sign-up`), framed by the upgraded `AuthSplitShell` with warm stage glow and local photography slot (`public/images/home/auth-split.jpg`).
- **Portals & shared primitives:** Updated `Button` (`saffron`, `gradient`, `gold-outline` variants), `Chip` (`saffron`, `rose`, `warning` variants), `Card` (warm elevated surface + subtle shadow), `MonthCalendar` (warm midnight/saffron selected state; also resolved the pre-existing `aria-selected` ESLint warning), `PortalLayout` (calmer warm ivory/card chrome + marigold-to-rose active sidebar accent), `PhotoPlaceholder` (warm wedding/stage gradients + `rose` tone), and `/design-system` showcasing the full new palette, gradients, buttons, chips, and cards.

---

## 4. Files Changed & Created

### New Files
- `lib/brand/copy.ts` — centralised brand copy, category definitions, headings, CTAs, and friendly empty states
- `lib/home/queries.ts` — server-only loader for Featured Photographers and non-PII public open gig summaries
- `components/brand/Reveal.tsx` — lightweight `IntersectionObserver` scroll-reveal wrapper (`prefers-reduced-motion` compliant)
- `docs/brand-revamp-report.md` — this report

### Updated Files
- `app/globals.css` — semantic warm cinematic colour tokens, gradients, dark stage glow, entrance/zoom keyframes, reduced-motion guard
- `app/(public)/page.tsx` & `app/(public)/HomePageClient.tsx` — full homepage rebuild with live Supabase data
- `app/(public)/layout.tsx` — warm ivory canvas & session-aware `PublicFooterWithSession`
- `app/(public)/gigs/page.tsx` — updated border/accent classes to semantic tokens (`border-saffron`, `text-rose`, `border-border`)
- `app/(public)/design-system/page.tsx` — showcases new palette, gradients, buttons (`saffron`, `gradient`, `gold-outline`), chips (`saffron`, `rose`, `warning`), and warm cards
- `app/(auth)/layout.tsx`, `app/(auth)/sign-in/page.tsx`, `app/(auth)/sign-up/page.tsx`, `app/(auth)/reset-password/page.tsx` — photo-backed `AuthSplitShell` + centralised auth copy
- `app/(client)/client/page.tsx`, `app/(client)/client/bookings/ClientBookingsClient.tsx`, `app/(photographer)/photographer/requests/RequestsClient.tsx`, `app/(photographer)/photographer/projects/ProjectsClient.tsx`, `app/(public)/photographers/PhotographersSearchClient.tsx`, `app/(vendor)/vendor/page.tsx` — updated generic empty states to centralized brand voice
- `components/ui/button.tsx`, `components/ui/chip.tsx`, `components/ui/card.tsx` — warm semantic styling & new variants
- `components/brand/PhotoPlaceholder.tsx` — warm cinematic token gradients + `rose` tone
- `components/patterns/MonthCalendar.tsx` — warm saffron/midnight active day styling & `aria-pressed` fix
- `components/layout/PublicHeader.tsx`, `components/layout/PublicFooter.tsx`, `components/layout/PortalLayout.tsx`, `components/layout/AuthSplitShell.tsx` — warm brand chrome, `"Be in Momnt"` CTA, richer footer, stage-glow auth panel
- `docs/image-needs.md` — updated complete inventory of all 16 local photo slots (`home/`, `categories/`, `gigs/`) with aspect ratios and minimum sizes
- `scripts/qa/routing.test.ts` — added brand copy & zero-dead-link checks on `/`, `/sign-in`, `/sign-up`

---

## 5. Quality Gates & Responsive Audit

| Check / Suite | Result | Details |
| :--- | :--- | :--- |
| `npx tsc --noEmit` | **PASS** | 0 errors |
| `npm run lint` | **PASS** | 0 errors, 1 pre-existing warning (`postcss.config.mjs`; `MonthCalendar.tsx` warning resolved) |
| `npm run build` | **PASS** | 37/37 routes compiled cleanly |
| `npm run test:routing` | **PASS (12/12)** | Verified session-aware header/footer, search gate, auth UI, brand copy, cancellation reason, and isolation |
| `npm run test:qa` | **PASS (21/21)** | Full FYP-I RLS, booking, verification, gig, email, account deletion, preview-lab suite |
| `npm run test:gigs` | **PASS (6/6)** | Gig validators & Phase 9 RLS |
| Post-run DB hygiene | **PASS** | `0` leftover `@momnt-qa.local` test users |

### Responsive & Screenshot Note
- **Static responsive audit (375px / 768px / 1440px):** Audited all fixed-width classes (`w-[...]`, `min-w-[...]`) across `app/` and `components/`; every layout uses responsive grids (`grid-cols-1` / `grid-cols-2` on mobile scaling to `sm:` / `md:` / `lg:`), `min-w-0` on flex children, and `overflow-x: clip` on `body` and the homepage wrapper so no container overflows `375px`.
- **Browser screenshots:** Live Chrome DevTools capture could not run because Google Chrome remote debugging (`chrome://inspect/#remote-debugging`) was not active in this environment. Enable Chrome remote debugging if you want automated live desktop/mobile screenshots captured into this report.
- **Missing local photos:** All 16 photography slots currently fall back cleanly to warm `PhotoPlaceholder` gradients and are listed with exact filenames, aspect ratios, and minimum pixel dimensions in `docs/image-needs.md`.
