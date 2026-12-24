# Momnt Local Image Asset Needs

All public visual slots load local assets from `public/images/` via `next/image` (`LocalImageSlot` or direct `Image` with disk-presence checks). Until a local file is placed at the path below, the UI automatically renders Momnt's warm cinematic `PhotoPlaceholder` gradient with zero broken images and zero third-party hotlinks.

---

## 1. Homepage & Auth (`public/images/home/`)
| File path | Aspect ratio | Minimum size | Slot & creative direction |
| :--- | :--- | :--- | :--- |
| `public/images/home/hero.jpg` | `16:9` (landscape, subject right-weighted) | `1920 x 1080` px | Full-bleed hero photograph: Pakistani wedding / Mehndi couple or photographer capturing a candid bridal moment in warm evening light; keep left third uncluttered for headline contrast. |
| `public/images/home/for-clients.jpg` | `4:3` | `800 x 600` px | "How Momnt works — For Clients" editorial photo (photographer framing a joyful moment). |
| `public/images/home/for-photographers.jpg` | `4:3` | `800 x 600` px | "How Momnt works — For Photographers" studio desk / laptop portfolio curation shot. |
| `public/images/home/academy-teaser.jpg` | `4:3` | `720 x 540` px | Momnt Academy "Coming soon" card — photography mentor leading a lighting workshop. |
| `public/images/home/vendors-teaser.jpg` | `4:3` | `720 x 540` px | Vendors & Locations "Coming soon" card — clean daylight studio / backdrop space. |
| `public/images/home/closing-cta.jpg` | `16:6` (wide cinematic) | `1600 x 640` px | Closing dark CTA banner — silhouette of a photographer shooting in golden stage light. |
| `public/images/home/auth-split.jpg` | `3:4` (vertical) | `1200 x 1600` px | Left split panel background on `/sign-in`, `/sign-up`, and `/reset-password` (rendered under a dark midnight scrim). |

---

## 2. Category Tiles (`public/images/categories/`)
| File path | Aspect ratio | Minimum size | Slot & creative direction |
| :--- | :--- | :--- | :--- |
| `public/images/categories/weddings.jpg` | `4:5` (portrait) | `640 x 800` px | **Weddings & Mehndi** category tile |
| `public/images/categories/portraits.jpg` | `4:5` (portrait) | `640 x 800` px | **Portraits** category tile |
| `public/images/categories/fashion.jpg` | `4:5` (portrait) | `640 x 800` px | **Fashion & Editorial** category tile |
| `public/images/categories/product.jpg` | `4:5` (portrait) | `640 x 800` px | **Product** category tile |
| `public/images/categories/corporate.jpg` | `4:5` (portrait) | `640 x 800` px | **Events & Corporate** category tile |
| `public/images/categories/travel.jpg` | `4:5` (portrait) | `640 x 800` px | **Travel & Lifestyle** category tile |

---

## 3. Gig Board Showcase & Landing (`public/images/gigs/`)
| File path | Aspect ratio | Minimum size | Slot & creative direction |
| :--- | :--- | :--- | :--- |
| `public/images/gigs/showcase.jpg` | `4:3` | `900 x 700` px | Homepage "Photography gigs" left feature photo — camera & lens with warm bokeh lights. |
| `public/images/gigs/share-brief.jpg` | `4:3` / `16:9` | `800 x 600` px | `/gigs` card 1 ("1. Share your brief") & homepage gig card 1 — event preparation / wedding venue. |
| `public/images/gigs/private-bids.jpg` | `4:3` / `16:9` | `800 x 600` px | `/gigs` card 2 ("2. Receive private bids") & homepage gig card 2 — studio/product photography setup. |
| `public/images/gigs/award-booking.jpg` | `4:3` / `16:9` | `800 x 600` px | `/gigs` card 3 ("3. Award into a booking") & homepage gig card 3 — live corporate/stage event coverage. |

---

## How to Drop Photos In
1. Export optimized `.jpg` (or `.webp` if matching filename) images at or above the minimum sizes above (keep under ~300 KB each for fast LCP).
2. Save them directly into `public/images/home/`, `public/images/categories/`, and `public/images/gigs/`.
3. Restart `npm run dev` (or run `npm run build`). Every slot automatically upgrades from `PhotoPlaceholder` to optimized `next/image` with lazy loading below the fold and explicit `sizes` + `alt` text.
