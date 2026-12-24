/**
 * Centralised marketing & brand copy for Momnt.
 * Edit strings here to update headlines, CTAs, empty states, and voice across the app.
 */

export const BRAND_COPY = {
  tagline: "Every moment, in trusted hands.",
  subTagline: "Pakistan's verified photography platform.",

  nav: {
    signIn: "Sign in",
    signUp: "Be in Momnt",
    signUpAriaLabel: "Create your Momnt account",
    backToHomepage: "Back to homepage",
  },

  hero: {
    headline: "Every moment, in trusted hands.",
    subline:
      "Find verified photographers, compare prices and book your next shoot with ease.",
    searchButton: "Find my photographer",
    trustChips: [
      "Verified photographers",
      "Transparent pricing",
      "Secure bookings",
    ] as const,
  },

  categories: {
    heading: "Explore photography categories",
    lede: "Find the visual language that fits your celebration, brand, or story.",
    browseAll: "Browse all",
    items: [
      {
        id: "weddings",
        title: "Weddings & Mehndi",
        href: "/photographers?eventType=Weddings",
        imageSrc: "/images/categories/weddings.jpg",
        alt: "Pakistani wedding and Mehndi celebration photography",
        tone: "warm" as const,
        caption: { number: "01", event: "Weddings", aperture: "f/1.4" },
      },
      {
        id: "portraits",
        title: "Portraits",
        href: "/photographers?eventType=Portraits",
        imageSrc: "/images/categories/portraits.jpg",
        alt: "Editorial portrait photography in natural light",
        tone: "rose" as const,
        caption: { number: "02", event: "Portraits", aperture: "f/1.8" },
      },
      {
        id: "fashion",
        title: "Fashion & Editorial",
        href: "/photographers?eventType=Fashion",
        imageSrc: "/images/categories/fashion.jpg",
        alt: "Pakistani fashion and editorial campaign shoot",
        tone: "midnight" as const,
        caption: { number: "03", event: "Editorial", aperture: "f/2.0" },
      },
      {
        id: "product",
        title: "Product",
        href: "/photographers?eventType=Commercial",
        imageSrc: "/images/categories/product.jpg",
        alt: "Studio product and commercial still-life photography",
        tone: "dune" as const,
        caption: { number: "04", event: "Product", aperture: "f/2.8" },
      },
      {
        id: "corporate",
        title: "Events & Corporate",
        href: "/photographers?eventType=Corporate",
        imageSrc: "/images/categories/corporate.jpg",
        alt: "Stage lighting at a live corporate event and concert",
        tone: "slate" as const,
        caption: { number: "05", event: "Events", aperture: "f/2.8" },
      },
      {
        id: "travel",
        title: "Travel & Lifestyle",
        href: "/photographers?style=Documentary",
        imageSrc: "/images/categories/travel.jpg",
        alt: "Northern Pakistan mountain landscape and lifestyle photography",
        tone: "warm" as const,
        caption: { number: "06", event: "Lifestyle", aperture: "f/4.0" },
      },
    ],
  },

  featured: {
    heading: "Featured photographers",
    lede: "Verified storytellers across Pakistan, ready for your date.",
    viewAll: "View all photographers",
    viewPortfolioCta: "View Portfolio",
    emptyState:
      "Verified photographers are getting their portfolios ready. Check back shortly or explore the full directory.",
  },

  howItWorks: {
    heading: "How Momnt works",
    lede: "Clear steps from first look to final gallery, built for both sides of the lens.",
    forClients: {
      title: "For Clients",
      cta: "Find a photographer",
      steps: [
        "Discover verified photographers by city, style, and live availability.",
        "Compare clear PKR packages, portfolios, and response times side by side.",
        "Book your date with transparent terms and calendar protection.",
      ] as const,
    },
    forPhotographers: {
      title: "For Photographers",
      cta: "Show your work. Get booked.",
      steps: [
        "Create your profile, upload your best work, and get verified.",
        "Set clear packages and keep your calendar accurate in seconds.",
        "Receive direct bookings and submit private bids on open gigs.",
      ] as const,
    },
  },

  gigsShowcase: {
    heading: "Photography gigs",
    lede: "Open client briefs where verified photographers bid privately — and winning turns straight into a booking.",
    viewAll: "View all gigs",
    applyNow: "Apply Now",
    postAGig: "Post a gig",
    emptyState: "No gigs yet. Be the first to post one.",
  },

  comingSoon: {
    badge: "Coming soon",
    academy: {
      title: "Momnt Academy",
      lede: "Craft lessons, lighting breakdowns, and business workshops led by working Pakistani photographers.",
      note: "Launching in FYP-II.",
    },
    vendors: {
      title: "Vendors and Locations",
      lede: "Curated studios, heritage venues, daylight rooftops, and print houses ready to book alongside your shoot.",
      note: "Launching in FYP-II.",
    },
  },

  closingCta: {
    headline: "Your next moment deserves the right photographer.",
    subline: "Explore verified portfolios, post a brief, or step behind the lens.",
    primaryButton: "Find a photographer",
    secondaryButton: "Show your work. Get booked.",
  },

  auth: {
    splitHeadline: "Every moment, in trusted hands.",
    splitSubline: "Verified photography, warm craft, and clear bookings across Pakistan.",
    signIn: {
      heading: "Welcome back to your moment.",
      subheading: "Pick up right where you left off with your bookings, bids, and shoots.",
      submit: "Sign in",
    },
    signUp: {
      heading: "Step into Momnt.",
      subheading: "Book trusted photographers. Find work. Learn from the best.",
      submit: "Create my account",
    },
    resetPassword: {
      heading: "Choose a new password.",
      subheading: "Set a fresh password and step right back into your account.",
      submit: "Save new password",
    },
  },

  emptyStates: {
    noBookingsClient:
      "Your calendar is wide open. Find a verified photographer and claim your date.",
    noGigsClient: "No gigs yet. Be the first to post one.",
    noRequestsPhotographer:
      "All caught up for now. Keep your calendar fresh so clients can request your open dates.",
    noProjectsPhotographer:
      "No active shoots on deck yet. Accept a booking request or bid on an open gig to get started.",
    noMatchingGigs:
      "No matching open gigs right now. Check the full gig board to see every active brief.",
    noSearchResults:
      "No photographers matched those filters yet. Widen your city, date, or budget to see more talent.",
    noVendorQuotes:
      "No quote requests yet. Keep your studio profile ready for when vendor listings open.",
  },

  footer: {
    copyright: "Momnt. Crafted for visual storytellers across Pakistan.",
  },
} as const;
