# Momnt Local Image Asset Needs

All public visual slots use local files under `public/images/` rendered via `next/image` (`LocalImageSlot`). Until a file is dropped into the path below, the page automatically renders Momnt's editorial `PhotoPlaceholder` gradient with no broken links or third-party hotlinks.

## Missing Local Photographs

### Homepage (`public/images/home/`)
| File path | Recommended size | Aspect ratio | Slot / subject |
| :--- | :--- | :--- | :--- |
| `public/images/home/mehndi-014.jpg` | `1200 x 900` px (JPEG/WebP, < 300 KB) | `4:3` | Homepage hero tile 1 — candid Mehndi celebration in warm evening light |
| `public/images/home/baraat-021.jpg` | `1200 x 900` px (JPEG/WebP, < 300 KB) | `4:3` | Homepage hero tile 2 — Baraat entrance / couple coverage |
| `public/images/home/portrait-007.jpg` | `1200 x 900` px (JPEG/WebP, < 300 KB) | `4:3` | Homepage hero tile 3 — natural-light editorial portrait |

### Gig Board Landing (`public/images/gigs/`)
| File path | Recommended size | Aspect ratio | Slot / subject |
| :--- | :--- | :--- | :--- |
| `public/images/gigs/share-brief.jpg` | `800 x 600` px (JPEG/WebP, < 200 KB) | `4:3` | `/gigs` card 1 ("1. Share your brief") — event planning / moodboard preparation |
| `public/images/gigs/private-bids.jpg` | `800 x 600` px (JPEG/WebP, < 200 KB) | `4:3` | `/gigs` card 2 ("2. Receive private bids") — photographer reviewing camera/work |
| `public/images/gigs/award-booking.jpg` | `800 x 600` px (JPEG/WebP, < 200 KB) | `4:3` | `/gigs` card 3 ("3. Award into a booking") — live event photography shoot |

### Category Cards (`public/images/categories/`) — Ready for Upcoming Brand Pass
| File path | Recommended size | Aspect ratio | Slot / subject |
| :--- | :--- | :--- | :--- |
| `public/images/categories/weddings.jpg` | `800 x 600` px | `4:3` | Weddings & Mehndi category |
| `public/images/categories/portraits.jpg` | `800 x 600` px | `4:3` | Editorial & family portraits category |
| `public/images/categories/corporate.jpg` | `800 x 600` px | `4:3` | Corporate & brand events category |
| `public/images/categories/product.jpg` | `800 x 600` px | `4:3` | Commercial & product photography category |

## How to Supply Photos
1. Drop properly sized `.jpg` files matching the exact paths above into `public/images/`.
2. Restart or rebuild the app (`npm run dev` / `npm run build`). `LocalImageSlot` automatically detects each file on disk and switches from `PhotoPlaceholder` to optimized `next/image`.
