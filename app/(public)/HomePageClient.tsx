"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  CalendarCheck,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
} from "lucide-react";
import { PhotoPlaceholder, VerifiedBadge } from "@/components/brand";
import { LocalImageSlot } from "@/components/brand/LocalImageSlot";
import { Reveal } from "@/components/brand/Reveal";
import {
  SearchSuggestInput,
  type SearchSuggestionItem,
} from "@/components/patterns";
import { Button, Card, Chip } from "@/components/ui";
import {
  buildHomeSearchDestination,
  type UserRole,
} from "@/lib/auth/roles";
import { BRAND_COPY } from "@/lib/brand/copy";
import type { HomePublicGigCard } from "@/lib/home/queries";
import type { SearchPhotographerItem } from "@/lib/search/photographers";
import { formatPkrRange } from "@/lib/validators/gigs";

export interface HomeImageAvailability {
  hero: boolean;
  forClients: boolean;
  forPhotographers: boolean;
  gigsShowcase: boolean;
  academyTeaser: boolean;
  vendorsTeaser: boolean;
  closingCta: boolean;
  categories: Record<string, boolean>;
  gigsCards: {
    shareBrief: boolean;
    privateBids: boolean;
    awardBooking: boolean;
  };
}

export interface HomePageClientProps {
  signedIn: boolean;
  viewerRole: UserRole | null;
  featuredPhotographers: SearchPhotographerItem[];
  openGigs: HomePublicGigCard[];
  images: HomeImageAvailability;
}

const TRUST_ICONS = [ShieldCheck, Tag, CalendarCheck] as const;

const HOME_CITY_SUGGESTIONS: readonly SearchSuggestionItem[] = [
  { id: "city-karachi", label: "Karachi", sublabel: "Sindh" },
  { id: "city-lahore", label: "Lahore", sublabel: "Punjab" },
  { id: "city-islamabad", label: "Islamabad", sublabel: "Federal Capital" },
  { id: "city-rawalpindi", label: "Rawalpindi", sublabel: "Punjab" },
  { id: "city-faisalabad", label: "Faisalabad", sublabel: "Punjab" },
  { id: "city-multan", label: "Multan", sublabel: "Punjab" },
  { id: "city-peshawar", label: "Peshawar", sublabel: "Khyber Pakhtunkhwa" },
  { id: "city-quetta", label: "Quetta", sublabel: "Balochistan" },
];

const HOME_EVENT_SUGGESTIONS: readonly SearchSuggestionItem[] = [
  { id: "event-weddings", label: "Weddings", sublabel: "Full wedding coverage" },
  { id: "event-mehndi", label: "Mehndi", sublabel: "Evening & traditional" },
  { id: "event-barat", label: "Barat", sublabel: "Ceremony & family" },
  { id: "event-walima", label: "Walima", sublabel: "Reception portraits" },
  { id: "event-nikah", label: "Nikah", sublabel: "Intimate ceremony" },
  { id: "event-portraits", label: "Portraits", sublabel: "Couples & studio" },
  { id: "event-editorial", label: "Editorial", sublabel: "Fashion & lookbooks" },
  { id: "event-corporate", label: "Corporate", sublabel: "Conferences & brand events" },
  { id: "event-traditional", label: "Traditional events", sublabel: "Dholki & milestones" },
];

export function HomePageClient({
  signedIn,
  viewerRole,
  featuredPhotographers,
  openGigs,
  images,
}: HomePageClientProps) {
  const router = useRouter();
  const [city, setCity] = useState("Karachi");
  const [event, setEvent] = useState("Weddings");
  const [date, setDate] = useState("");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(buildHomeSearchDestination({ city, event, date }, signedIn));
  };

  const postGigHref = !signedIn
    ? "/sign-in?next=%2Fgigs%2Fnew"
    : viewerRole === "client" || viewerRole === "agency"
    ? "/gigs/new"
    : viewerRole === "photographer"
    ? "/photographer/gigs"
    : "/gigs";

  const photographerCtaHref = !signedIn
    ? "/sign-up"
    : viewerRole === "photographer"
    ? "/photographer"
    : "/photographers";

  const applyHrefForGig = (gigId: string) => {
    if (!signedIn) {
      return `/sign-in?next=${encodeURIComponent(`/photographer/gigs/${gigId}`)}`;
    }
    if (viewerRole === "photographer") {
      return `/photographer/gigs/${gigId}`;
    }
    if (viewerRole === "client" || viewerRole === "agency") {
      return "/gigs/new";
    }
    return "/gigs";
  };

  const gigCardImages = [
    {
      src: "/images/gigs/share-brief.jpg",
      available: images.gigsCards.shareBrief,
      tone: "warm" as const,
      caption: { number: "01", event: "Wedding", aperture: "f/1.8" },
    },
    {
      src: "/images/gigs/private-bids.jpg",
      available: images.gigsCards.privateBids,
      tone: "rose" as const,
      caption: { number: "02", event: "Commercial", aperture: "f/2.0" },
    },
    {
      src: "/images/gigs/award-booking.jpg",
      available: images.gigsCards.awardBooking,
      tone: "midnight" as const,
      caption: { number: "03", event: "Corporate", aperture: "f/2.8" },
    },
  ];

  return (
    <div className="w-full overflow-x-clip">
      {/* =================================================================
          1. CINEMATIC HERO SECTION
      ================================================================= */}
      <section
        aria-labelledby="hero-heading"
        className="relative w-full bg-ivory border-b border-border overflow-hidden"
      >
        {/* Background full-bleed photograph (or warm cinematic backdrop) */}
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          {images.hero ? (
            <Image
              src="/images/home/hero.jpg"
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-center animate-momnt-hero-zoom"
            />
          ) : (
            <div className="size-full bg-gradient-to-br from-ivory via-blush to-saffron/25 animate-momnt-hero-zoom" />
          )}
          {/* Warm ivory-to-transparent cinematic veil keeping >=14:1 contrast on headline */}
          <div className="absolute inset-0 bg-gradient-to-r from-ivory via-ivory/92 sm:via-ivory/85 to-ivory/30 lg:to-midnight/20" />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-ivory to-transparent" />
        </div>

        <div className="relative z-10 max-w-[1160px] mx-auto px-6 py-14 sm:py-20 lg:py-24">
          <div className="max-w-[660px] space-y-6 animate-momnt-rise">
            {/* Subtle marigold-to-rose accent hairline */}
            <div className="flex items-center gap-3">
              <span
                className="inline-block h-[3px] w-10 rounded-full bg-brand-gradient"
                aria-hidden="true"
              />
              <span className="font-sans text-xs font-semibold text-rose tracking-normal">
                {BRAND_COPY.subTagline}
              </span>
            </div>

            <h1
              id="hero-heading"
              className="font-display text-[38px] sm:text-[52px] lg:text-[64px] font-normal leading-[1.06] text-midnight max-w-[14ch]"
            >
              {BRAND_COPY.hero.headline}
            </h1>

            <p className="font-sans text-[16px] sm:text-[17px] leading-[26px] text-midnight/80 max-w-[46ch]">
              {BRAND_COPY.hero.subline}
            </p>

            {/* Elevated Search Bar (preserves search gate behaviour) */}
            <div className="pt-2">
              <form
                onSubmit={handleSearch}
                role="search"
                aria-label="Search photographers"
                data-search-gated={signedIn ? "false" : "true"}
                className="w-full bg-card border border-border rounded-[6px] shadow-[var(--shadow-card-hover)] grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_auto] divide-y md:divide-y-0 md:divide-x divide-border overflow-visible"
              >
                {/* City */}
                <div className="px-4 py-3 flex items-center gap-2.5 focus-within:bg-blush/45 transition-colors rounded-t-[5px] md:rounded-tr-none md:rounded-l-[5px]">
                  <MapPin
                    className="size-4 text-saffron-deep shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="search-city"
                      className="text-[11px] font-sans font-medium text-slate block leading-none mb-1"
                    >
                      City
                    </label>
                    <SearchSuggestInput
                      id="search-city"
                      name="city"
                      type="text"
                      bare
                      showOnEmptyFocus
                      value={city}
                      onChange={setCity}
                      staticSuggestions={HOME_CITY_SUGGESTIONS}
                      placeholder="Karachi"
                      inputClassName="w-full bg-transparent font-sans text-sm font-semibold text-midnight placeholder:text-slate/70 focus:outline-none"
                      dropdownClassName="mt-3"
                    />
                  </div>
                </div>

                {/* Event */}
                <div className="px-4 py-3 flex items-center gap-2.5 focus-within:bg-blush/45 transition-colors">
                  <Sparkles
                    className="size-4 text-rose shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="search-event"
                      className="text-[11px] font-sans font-medium text-slate block leading-none mb-1"
                    >
                      Event
                    </label>
                    <SearchSuggestInput
                      id="search-event"
                      name="event"
                      type="text"
                      bare
                      showOnEmptyFocus
                      value={event}
                      onChange={setEvent}
                      staticSuggestions={HOME_EVENT_SUGGESTIONS}
                      placeholder="Weddings"
                      inputClassName="w-full bg-transparent font-sans text-sm font-semibold text-midnight placeholder:text-slate/70 focus:outline-none"
                      dropdownClassName="mt-3"
                    />
                  </div>
                </div>

                {/* Date */}
                <div className="px-4 py-3 flex items-center gap-2.5 focus-within:bg-blush/45 transition-colors">
                  <Calendar
                    className="size-4 text-saffron-deep shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="search-date"
                      className="text-[11px] font-sans font-medium text-slate block leading-none mb-1"
                    >
                      Date
                    </label>
                    <input
                      id="search-date"
                      name="date"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full bg-transparent font-sans text-sm font-semibold text-midnight placeholder:text-slate/70 focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                {/* Submit CTA */}
                <button
                  type="submit"
                  className="bg-midnight text-ivory hover:bg-midnight/92 font-sans font-semibold text-sm px-6 py-3.5 md:py-0 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-saffron whitespace-nowrap rounded-b-[5px] md:rounded-bl-none md:rounded-r-[5px]"
                >
                  <Search className="size-4 stroke-[1.75] text-saffron" aria-hidden="true" />
                  <span>{BRAND_COPY.hero.searchButton}</span>
                </button>
              </form>
            </div>

            {/* Three Trust Chips */}
            <div
              className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-1"
              aria-label="Momnt guarantees"
            >
              {BRAND_COPY.hero.trustChips.map((label, idx) => {
                const Icon = TRUST_ICONS[idx];
                return (
                  <span
                    key={label}
                    className="inline-flex items-center gap-2 font-sans text-xs sm:text-sm font-medium text-midnight/90"
                  >
                    <Icon
                      className="size-4 text-saffron-deep stroke-[1.75] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          2. EXPLORE PHOTOGRAPHY CATEGORIES
      ================================================================= */}
      <section
        aria-labelledby="categories-heading"
        className="w-full bg-ivory py-14 sm:py-16"
      >
        <div className="max-w-[1160px] mx-auto px-6 space-y-8">
          <Reveal>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <h2
                  id="categories-heading"
                  className="font-display text-[32px] sm:text-[36px] leading-tight font-normal text-midnight"
                >
                  {BRAND_COPY.categories.heading}
                </h2>
                <p className="font-sans text-sm text-slate">
                  {BRAND_COPY.categories.lede}
                </p>
              </div>
              <Link
                href="/photographers"
                className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-midnight hover:text-rose transition-colors shrink-0"
              >
                <span>{BRAND_COPY.categories.browseAll}</span>
                <ArrowRight className="size-4 stroke-[1.75]" aria-hidden="true" />
              </Link>
            </div>
          </Reveal>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {BRAND_COPY.categories.items.map((cat, idx) => {
              const hasLocal = Boolean(images.categories[cat.id]);
              return (
                <Reveal key={cat.id} delayMs={idx * 45}>
                  <Link
                    href={cat.href}
                    className="group relative block aspect-[4/5] rounded-[8px] overflow-hidden border border-border shadow-[var(--shadow-card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron"
                  >
                    <div className="size-full transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transform-none">
                      {hasLocal ? (
                        <Image
                          src={cat.imageSrc}
                          alt={cat.alt}
                          fill
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 17vw"
                          className="object-cover"
                        />
                      ) : (
                        <PhotoPlaceholder
                          tone={cat.tone}
                          aspect="4/5"
                          withCorners={false}
                          className="size-full rounded-none border-0"
                        />
                      )}
                    </div>
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-midnight/90 via-midnight/25 to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3.5">
                      <span className="font-sans text-sm font-semibold text-ivory leading-snug block">
                        {cat.title}
                      </span>
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* =================================================================
          3. FEATURED PHOTOGRAPHERS (LIVE SUPABASE DATA)
      ================================================================= */}
      <section
        aria-labelledby="featured-heading"
        className="w-full bg-blush/60 border-y border-border py-14 sm:py-16"
      >
        <div className="max-w-[1160px] mx-auto px-6 space-y-8">
          <Reveal>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <h2
                  id="featured-heading"
                  className="font-display text-[32px] sm:text-[36px] leading-tight font-normal text-midnight"
                >
                  {BRAND_COPY.featured.heading}
                </h2>
                <p className="font-sans text-sm text-slate">
                  {BRAND_COPY.featured.lede}
                </p>
              </div>
              <Link
                href="/photographers"
                className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-midnight hover:text-rose transition-colors shrink-0"
              >
                <span>{BRAND_COPY.featured.viewAll}</span>
                <ArrowRight className="size-4 stroke-[1.75]" aria-hidden="true" />
              </Link>
            </div>
          </Reveal>

          {featuredPhotographers.length === 0 ? (
            <Card className="p-8 text-center space-y-3">
              <p className="font-sans text-sm text-slate">
                {BRAND_COPY.featured.emptyState}
              </p>
              <div>
                <Link href="/photographers" tabIndex={-1}>
                  <Button variant="primary" size="md">
                    {BRAND_COPY.featured.viewAll}
                  </Button>
                </Link>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {featuredPhotographers.map((ph, idx) => {
                const coverItem = ph.portfolio[0];
                const coverSrc = coverItem?.src ?? ph.avatarSrc;
                const specs =
                  ph.specialisations.slice(0, 2).join(" · ") || "Photography";

                return (
                  <Reveal key={ph.id} delayMs={idx * 60}>
                    <Card className="group overflow-hidden flex flex-col h-full transition-shadow duration-200 hover:shadow-[var(--shadow-card-hover)]">
                      {/* Cover image */}
                      <Link
                        href={`/photographers/${ph.id}`}
                        className="relative block aspect-[4/3] w-full overflow-hidden bg-mist/40"
                      >
                        {coverSrc ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={coverSrc}
                            alt={`Portfolio cover by ${ph.name}`}
                            loading="lazy"
                            className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transform-none"
                          />
                        ) : (
                          <PhotoPlaceholder
                            tone={coverItem?.tone ?? "warm"}
                            aspect="4/3"
                            withCorners={false}
                            caption={{
                              number: String(idx + 1).padStart(3, "0"),
                              event: ph.specialisations[0] ?? "Portfolio",
                              aperture: "f/1.8",
                            }}
                            className="size-full rounded-none border-0"
                          />
                        )}
                      </Link>

                      {/* Details */}
                      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-sans text-base font-semibold text-midnight truncate">
                              {ph.name}
                            </h3>
                            {ph.verified && <VerifiedBadge variant="solid" />}
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs font-sans text-slate">
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin
                                className="size-3.5 text-saffron-deep shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{ph.city}</span>
                            </span>
                            <span className="font-semibold text-midnight tabular-nums shrink-0">
                              From PKR {ph.startingPrice.toLocaleString()}
                            </span>
                          </div>

                          <p className="font-sans text-xs text-slate truncate">
                            {specs}
                          </p>

                          <div className="flex items-center gap-1.5 text-xs font-sans text-midnight tabular-nums pt-0.5">
                            <Star
                              className="size-3.5 fill-saffron text-saffron-deep shrink-0"
                              aria-hidden="true"
                            />
                            {ph.reviewCount > 0 ? (
                              <>
                                <span className="font-semibold">
                                  {ph.rating.toFixed(1)}
                                </span>
                                <span className="text-slate">
                                  ({ph.reviewCount}{" "}
                                  {ph.reviewCount === 1 ? "review" : "reviews"})
                                </span>
                              </>
                            ) : (
                              <span className="text-slate">New on Momnt</span>
                            )}
                          </div>
                        </div>

                        <Link
                          href={`/photographers/${ph.id}`}
                          tabIndex={-1}
                          className="block"
                        >
                          <Button
                            variant="primary"
                            size="sm"
                            className="w-full h-9 text-xs"
                          >
                            {BRAND_COPY.featured.viewPortfolioCta}
                          </Button>
                        </Link>
                      </div>
                    </Card>
                  </Reveal>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* =================================================================
          4. HOW MOMNT WORKS (FOR CLIENTS / FOR PHOTOGRAPHERS)
      ================================================================= */}
      <section
        aria-labelledby="how-it-works-heading"
        className="w-full bg-ivory py-14 sm:py-16"
      >
        <div className="max-w-[1160px] mx-auto px-6 space-y-10">
          <Reveal>
            <div className="space-y-1.5 max-w-xl">
              <h2
                id="how-it-works-heading"
                className="font-display text-[32px] sm:text-[36px] leading-tight font-normal text-midnight"
              >
                {BRAND_COPY.howItWorks.heading}
              </h2>
              <p className="font-sans text-sm text-slate">
                {BRAND_COPY.howItWorks.lede}
              </p>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* For Clients */}
            <Reveal>
              <Card className="p-6 h-full grid grid-cols-1 sm:grid-cols-[0.9fr_1.1fr] gap-6 items-center">
                <LocalImageSlot
                  src="/images/home/for-clients.jpg"
                  available={images.forClients}
                  alt="Photographer capturing a celebratory moment for clients"
                  width={800}
                  height={600}
                  sizes="(max-width: 640px) 100vw, 260px"
                  tone="warm"
                  aspect="4/3"
                  caption={{ number: "01", event: "For clients", aperture: "f/1.8" }}
                  className="rounded-[6px]"
                />
                <div className="space-y-4">
                  <h3 className="font-sans text-lg font-semibold text-midnight">
                    {BRAND_COPY.howItWorks.forClients.title}
                  </h3>
                  <ol className="space-y-3">
                    {BRAND_COPY.howItWorks.forClients.steps.map((step, i) => (
                      <li
                        key={step}
                        className="flex items-start gap-3 font-sans text-sm text-midnight/85 leading-snug"
                      >
                        <span className="size-6 rounded-full bg-saffron/20 border border-saffron text-midnight font-semibold text-xs flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                          {i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="pt-1">
                    <Link
                      href="/photographers"
                      className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-rose hover:underline underline-offset-4"
                    >
                      <span>{BRAND_COPY.howItWorks.forClients.cta}</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </Card>
            </Reveal>

            {/* For Photographers */}
            <Reveal delayMs={80}>
              <Card className="p-6 h-full grid grid-cols-1 sm:grid-cols-[0.9fr_1.1fr] gap-6 items-center">
                <LocalImageSlot
                  src="/images/home/for-photographers.jpg"
                  available={images.forPhotographers}
                  alt="Photographer curating portfolio frames and bookings at a studio desk"
                  width={800}
                  height={600}
                  sizes="(max-width: 640px) 100vw, 260px"
                  tone="midnight"
                  aspect="4/3"
                  caption={{ number: "02", event: "For photographers", aperture: "f/2.0" }}
                  className="rounded-[6px]"
                />
                <div className="space-y-4">
                  <h3 className="font-sans text-lg font-semibold text-midnight">
                    {BRAND_COPY.howItWorks.forPhotographers.title}
                  </h3>
                  <ol className="space-y-3">
                    {BRAND_COPY.howItWorks.forPhotographers.steps.map(
                      (step, i) => (
                        <li
                          key={step}
                          className="flex items-start gap-3 font-sans text-sm text-midnight/85 leading-snug"
                        >
                          <span className="size-6 rounded-full bg-rose/15 border border-rose/50 text-rose font-semibold text-xs flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      )
                    )}
                  </ol>
                  <div className="pt-1">
                    <Link
                      href={photographerCtaHref}
                      className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-midnight hover:text-rose underline-offset-4 hover:underline"
                    >
                      <span>{BRAND_COPY.howItWorks.forPhotographers.cta}</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </Card>
            </Reveal>
          </div>
        </div>
      </section>

      {/* =================================================================
          5. PHOTOGRAPHY GIGS SHOWCASE (LIVE OPEN GIGS)
      ================================================================= */}
      <section
        aria-labelledby="gigs-heading"
        className="w-full bg-blush/60 border-y border-border py-14 sm:py-16"
      >
        <div className="max-w-[1160px] mx-auto px-6 space-y-8">
          <Reveal>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-xl">
                <h2
                  id="gigs-heading"
                  className="font-display text-[32px] sm:text-[36px] leading-tight font-normal text-midnight"
                >
                  {BRAND_COPY.gigsShowcase.heading}
                </h2>
                <p className="font-sans text-sm text-slate">
                  {BRAND_COPY.gigsShowcase.lede}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link href={postGigHref} tabIndex={-1}>
                  <Button variant="saffron" size="sm">
                    {BRAND_COPY.gigsShowcase.postAGig}
                  </Button>
                </Link>
                <Link
                  href="/gigs"
                  className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-midnight hover:text-rose transition-colors"
                >
                  <span>{BRAND_COPY.gigsShowcase.viewAll}</span>
                  <ArrowRight className="size-4 stroke-[1.75]" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </Reveal>

          {openGigs.length === 0 ? (
            <Card className="p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="font-sans text-sm text-slate">
                {BRAND_COPY.gigsShowcase.emptyState}
              </p>
              <Link href={postGigHref} tabIndex={-1}>
                <Button variant="primary" size="md">
                  {BRAND_COPY.gigsShowcase.postAGig}
                </Button>
              </Link>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr_1fr_1fr] gap-5 items-stretch">
              {/* Feature atmospheric visual */}
              <Reveal className="hidden lg:block h-full">
                <div className="h-full rounded-[6px] overflow-hidden border border-border shadow-[var(--shadow-card)]">
                  <LocalImageSlot
                    src="/images/gigs/showcase.jpg"
                    available={images.gigsShowcase}
                    alt="Camera lens on a warm stage table surrounded by wedding lights"
                    width={900}
                    height={700}
                    sizes="28vw"
                    tone="midnight"
                    aspect="4/3"
                    caption={{ number: "014", event: "Open briefs", aperture: "f/1.4" }}
                    className="h-full border-0 rounded-none"
                  />
                </div>
              </Reveal>

              {/* Up to 3 real open gig cards */}
              {openGigs.slice(0, 3).map((gig, idx) => {
                const imgSlot = gigCardImages[idx % gigCardImages.length];
                const isClientViewer =
                  viewerRole === "client" || viewerRole === "agency";
                return (
                  <Reveal key={gig.id} delayMs={idx * 60}>
                    <Card className="overflow-hidden flex flex-col h-full transition-shadow duration-200 hover:shadow-[var(--shadow-card-hover)]">
                      <LocalImageSlot
                        src={imgSlot.src}
                        available={imgSlot.available}
                        alt={`${gig.eventType} photography gig in ${gig.city}`}
                        width={800}
                        height={500}
                        sizes="(max-width: 1024px) 100vw, 24vw"
                        tone={imgSlot.tone}
                        aspect="16/9"
                        caption={imgSlot.caption}
                        className="border-0 rounded-none"
                      />
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <h3 className="font-sans text-sm font-semibold text-midnight line-clamp-2">
                            {gig.title}
                          </h3>
                          <p className="font-sans text-xs text-slate tabular-nums">
                            {gig.city} &middot; {gig.eventDateLabel}
                          </p>
                          <p className="font-sans text-xs font-semibold text-midnight tabular-nums">
                            {formatPkrRange(gig.budgetMin, gig.budgetMax)}
                          </p>
                        </div>
                        <Link
                          href={applyHrefForGig(gig.id)}
                          className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-rose hover:underline underline-offset-4 pt-1"
                        >
                          <span>
                            {isClientViewer
                              ? BRAND_COPY.gigsShowcase.postAGig
                              : BRAND_COPY.gigsShowcase.applyNow}
                          </span>
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </Card>
                  </Reveal>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* =================================================================
          6. ACADEMY & VENDORS/LOCATIONS TEASER STRIPS (COMING SOON)
      ================================================================= */}
      <section
        aria-labelledby="coming-soon-heading"
        className="w-full bg-ivory py-14 sm:py-16"
      >
        <div className="max-w-[1160px] mx-auto px-6 space-y-6">
          <h2 id="coming-soon-heading" className="sr-only">
            Upcoming Momnt spaces
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Academy Teaser */}
            <Reveal>
              <Card className="p-6 h-full grid grid-cols-1 sm:grid-cols-[1.15fr_0.85fr] gap-5 items-center">
                <div className="space-y-3">
                  <Chip variant="saffron" size="sm">
                    {BRAND_COPY.comingSoon.badge}
                  </Chip>
                  <h3 className="font-display text-[26px] leading-tight text-midnight">
                    {BRAND_COPY.comingSoon.academy.title}
                  </h3>
                  <p className="font-sans text-sm text-slate leading-relaxed">
                    {BRAND_COPY.comingSoon.academy.lede}
                  </p>
                  <p className="font-sans text-xs font-medium text-rose">
                    {BRAND_COPY.comingSoon.academy.note}
                  </p>
                </div>
                <LocalImageSlot
                  src="/images/home/academy-teaser.jpg"
                  available={images.academyTeaser}
                  alt="Photography mentor leading a hands-on lighting workshop"
                  width={720}
                  height={540}
                  sizes="(max-width: 640px) 100vw, 240px"
                  tone="slate"
                  aspect="4/3"
                  caption={{ number: "01", event: "Academy", aperture: "f/2.0" }}
                  className="rounded-[6px]"
                />
              </Card>
            </Reveal>

            {/* Vendors & Locations Teaser */}
            <Reveal delayMs={80}>
              <Card className="p-6 h-full grid grid-cols-1 sm:grid-cols-[1.15fr_0.85fr] gap-5 items-center">
                <div className="space-y-3">
                  <Chip variant="saffron" size="sm">
                    {BRAND_COPY.comingSoon.badge}
                  </Chip>
                  <h3 className="font-display text-[26px] leading-tight text-midnight">
                    {BRAND_COPY.comingSoon.vendors.title}
                  </h3>
                  <p className="font-sans text-sm text-slate leading-relaxed">
                    {BRAND_COPY.comingSoon.vendors.lede}
                  </p>
                  <p className="font-sans text-xs font-medium text-rose">
                    {BRAND_COPY.comingSoon.vendors.note}
                  </p>
                </div>
                <LocalImageSlot
                  src="/images/home/vendors-teaser.jpg"
                  available={images.vendorsTeaser}
                  alt="Daylight photography studio and backdrop setup"
                  width={720}
                  height={540}
                  sizes="(max-width: 640px) 100vw, 240px"
                  tone="dune"
                  aspect="4/3"
                  caption={{ number: "02", event: "Studios", aperture: "f/2.8" }}
                  className="rounded-[6px]"
                />
              </Card>
            </Reveal>
          </div>
        </div>
      </section>

      {/* =================================================================
          7. CLOSING DARK CTA BANNER WITH GOLD OUTLINED BUTTON
      ================================================================= */}
      <section aria-labelledby="closing-cta-heading" className="w-full bg-ivory pb-16">
        <div className="max-w-[1160px] mx-auto px-6">
          <Reveal>
            <div
              data-surface="dark"
              className="relative overflow-hidden rounded-[10px] bg-dark-stage-glow text-ivory border border-dark-hairline px-6 py-12 sm:px-12 sm:py-16"
            >
              {images.closingCta && (
                <>
                  <Image
                    src="/images/home/closing-cta.jpg"
                    alt=""
                    fill
                    sizes="(max-width: 1160px) 100vw, 1160px"
                    className="object-cover opacity-35"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-r from-midnight via-midnight/85 to-midnight/40"
                    aria-hidden="true"
                  />
                </>
              )}

              {/* Subtle marigold-to-rose top accent line */}
              <div
                className="absolute inset-x-0 top-0 h-[3px] bg-brand-gradient"
                aria-hidden="true"
              />

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                <div className="space-y-3 max-w-xl">
                  <h2
                    id="closing-cta-heading"
                    className="font-display text-[32px] sm:text-[42px] leading-[1.12] font-normal text-ivory"
                  >
                    {BRAND_COPY.closingCta.headline}
                  </h2>
                  <p className="font-sans text-sm sm:text-base text-dark-secondary leading-relaxed">
                    {BRAND_COPY.closingCta.subline}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <Link href="/photographers" tabIndex={-1}>
                    <Button variant="gold-outline" size="lg">
                      <span>{BRAND_COPY.closingCta.primaryButton}</span>
                      <ArrowRight className="size-4 stroke-[1.75]" aria-hidden="true" />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
