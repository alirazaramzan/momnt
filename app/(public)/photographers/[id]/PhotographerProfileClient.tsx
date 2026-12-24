"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import type { Photographer, PortfolioItem } from "@/lib/types";
import { VerifiedBadge, PhotoPlaceholder } from "@/components/brand";
import { MonthCalendar, PackageRow } from "@/components/patterns";
import { Button, Chip } from "@/components/ui";
import { formatPackageDetail } from "@/lib/validators/packages";

export interface PhotographerProfileClientProps {
  photographer: Photographer;
}

const DEFAULT_PLACEHOLDERS: PortfolioItem[] = [
  {
    id: "placeholder-1",
    tone: "warm",
    caption: "Mehndi",
    number: "014",
    event: "Mehndi",
    aperture: "f/1.8",
    aspect: "3/2",
  },
  {
    id: "placeholder-2",
    tone: "midnight",
    caption: "Portrait",
    number: "015",
    event: "Portrait",
    aperture: "f/1.4",
    aspect: "4/3",
  },
  {
    id: "placeholder-3",
    tone: "slate",
    caption: "Couple",
    number: "016",
    event: "Couple",
    aperture: "f/2.0",
    aspect: "4/3",
  },
  {
    id: "placeholder-4",
    tone: "dune",
    caption: "Mehndi",
    number: "017",
    event: "Mehndi",
    aperture: "f/2.8",
    aspect: "4/3",
  },
];

function PortfolioFrame({
  item,
  photographerName,
  hero = false,
}: {
  item: PortfolioItem;
  photographerName: string;
  hero?: boolean;
}) {
  const frameNumber =
    typeof item.number === "number"
      ? String(item.number).padStart(3, "0")
      : item.number || "001";

  // When a real uploaded image URL exists, render the untouched photograph
  // with photographer credit and frame caption (AGENTS.md: never tint, filter,
  // or watermark photographs; always credit the photographer beside their work).
  if (item.src) {
    return (
      <figure className="space-y-1.5 w-full">
        <div
          className={`relative w-full overflow-hidden rounded-[2px] border border-[#CFCFCB] bg-mist/20 ${
            hero
              ? "aspect-[3/2] min-h-[300px] sm:min-h-[360px] lg:min-h-[380px]"
              : "aspect-[4/3]"
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.src}
            alt={
              item.caption
                ? `${item.caption} by ${photographerName}`
                : `Portfolio frame ${frameNumber} by ${photographerName}`
            }
            className="size-full object-cover"
          />
        </div>
        <figcaption className="flex items-center justify-between gap-2 font-sans text-xs text-slate tabular-nums">
          <span className="truncate">
            No. {frameNumber}
            {item.caption ? `, ${item.caption}` : ""}
          </span>
          <span className="shrink-0">{item.credit || photographerName}</span>
        </figcaption>
      </figure>
    );
  }

  return (
    <PhotoPlaceholder
      tone={item.tone || "warm"}
      aspect={hero ? "3/2" : item.aspect || "4/3"}
      withCorners={false}
      credit={item.credit || photographerName}
      caption={
        item.event && item.aperture
          ? {
              number: frameNumber,
              event: item.event,
              aperture: item.aperture,
            }
          : item.caption
          ? `No. ${frameNumber}, ${item.caption}`
          : `No. ${frameNumber}`
      }
      className={
        hero
          ? "w-full min-h-[300px] sm:min-h-[360px] lg:min-h-[380px]"
          : "w-full"
      }
    />
  );
}

export function PhotographerProfileClient({
  photographer,
}: PhotographerProfileClientProps) {
  const router = useRouter();

  // Packages read from the server component via `photographer.packages`
  const packages = photographer.packages.map((pkg, index) => ({
    id: pkg.id || `pkg-${index}`,
    name: pkg.name,
    detail: formatPackageDetail({
      hours: pkg.hours,
      photographers: pkg.photographers,
      editedPhotos: pkg.editedPhotos,
      deliveryTime: pkg.deliveryTime,
      addons: pkg.addons,
    }),
    price: pkg.price,
  }));

  // State for selected package (default to first package)
  const [selectedPackageId, setSelectedPackageId] = useState<string>(
    packages[0]?.id ?? ""
  );

  // Availability summary from the server component + month navigation
  const initialAvailability = photographer.availabilitySummary ?? {
    month: "December",
    year: 2026,
    daysCount: 31,
    firstDayOffset: 1,
    bookedDates: [4, 5, 11, 12, 19, 26],
    defaultSelectedDate: 14,
  };

  const MONTH_NAMES = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const initialMonthIdx = Math.max(
    0,
    MONTH_NAMES.indexOf(initialAvailability.month)
  );
  const [viewYear, setViewYear] = useState<number>(initialAvailability.year);
  const [viewMonthIdx, setViewMonthIdx] = useState<number>(initialMonthIdx);

  const daysInViewMonth = new Date(
    Date.UTC(viewYear, viewMonthIdx + 1, 0)
  ).getUTCDate();
  const firstDow = new Date(Date.UTC(viewYear, viewMonthIdx, 1)).getUTCDay();
  const firstDayOffset = (firstDow + 6) % 7;

  const ymPrefix = `${viewYear}-${String(viewMonthIdx + 1).padStart(2, "0")}-`;
  const viewBookedDates =
    photographer.unavailableIsoDates !== undefined
      ? photographer.unavailableIsoDates
          .filter((iso) => iso.startsWith(ymPrefix))
          .map((iso) => Number(iso.slice(ymPrefix.length)))
          .filter((d) => Number.isInteger(d) && d >= 1 && d <= daysInViewMonth)
      : viewYear === initialAvailability.year &&
        viewMonthIdx === initialMonthIdx
      ? initialAvailability.bookedDates
      : [];

  const availability = {
    month: MONTH_NAMES[viewMonthIdx],
    year: viewYear,
    daysCount: daysInViewMonth,
    firstDayOffset,
    bookedDates: viewBookedDates,
  };

  // State for selected calendar date
  const [selectedDate, setSelectedDate] = useState<number | null>(
    initialAvailability.defaultSelectedDate
  );

  const changeCalendarMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonthIdx + delta, 1));
    const nextY = next.getUTCFullYear();
    const nextM = next.getUTCMonth();
    const nextDays = new Date(Date.UTC(nextY, nextM + 1, 0)).getUTCDate();
    const nextPrefix = `${nextY}-${String(nextM + 1).padStart(2, "0")}-`;
    const nextBooked = new Set(
      (photographer.unavailableIsoDates ?? [])
        .filter((iso) => iso.startsWith(nextPrefix))
        .map((iso) => Number(iso.slice(nextPrefix.length)))
    );
    let firstFree: number | null = null;
    for (let d = 1; d <= nextDays; d++) {
      if (!nextBooked.has(d)) {
        firstFree = d;
        break;
      }
    }
    setViewYear(nextY);
    setViewMonthIdx(nextM);
    setSelectedDate(firstFree);
  };

  // Portfolio frames: real uploaded portfolio images when present, otherwise placeholders
  const portfolioItems =
    photographer.portfolio && photographer.portfolio.length > 0
      ? photographer.portfolio
      : DEFAULT_PLACEHOLDERS;

  const THUMBS_PER_PAGE = 9;
  const totalPhotos = portfolioItems.length;
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [thumbPage, setThumbPage] = useState<number>(0);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const touchStartX = useRef<number | null>(null);

  const safeActiveIndex = Math.min(activeIndex, Math.max(0, totalPhotos - 1));
  const activeFrame = portfolioItems[safeActiveIndex] ?? portfolioItems[0];
  const totalThumbPages = Math.max(1, Math.ceil(totalPhotos / THUMBS_PER_PAGE));
  const safeThumbPage = Math.min(thumbPage, totalThumbPages - 1);
  const thumbStart = safeThumbPage * THUMBS_PER_PAGE;
  const visibleThumbnails = portfolioItems.slice(
    thumbStart,
    thumbStart + THUMBS_PER_PAGE
  );

  const selectPhotoIndex = useCallback(
    (nextIndex: number) => {
      if (totalPhotos === 0) return;
      const wrapped = ((nextIndex % totalPhotos) + totalPhotos) % totalPhotos;
      setActiveIndex(wrapped);
      setThumbPage(Math.floor(wrapped / THUMBS_PER_PAGE));
    },
    [totalPhotos]
  );

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        selectPhotoIndex(safeActiveIndex + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        selectPhotoIndex(safeActiveIndex - 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxOpen, safeActiveIndex, selectPhotoIndex]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (typeof endX === "number") {
      const delta = endX - touchStartX.current;
      if (Math.abs(delta) >= 40) {
        selectPhotoIndex(delta < 0 ? safeActiveIndex + 1 : safeActiveIndex - 1);
      }
    }
    touchStartX.current = null;
  };

  // Review stats (average rating and count, which can be zero)
  const reviewCount =
    photographer.reviewStats?.reviewCount ??
    photographer.reviews?.length ??
    0;
  const averageRating =
    photographer.reviewStats?.averageRating ??
    (reviewCount > 0 ? photographer.rating : 0);

  const handleRequestDate = () => {
    const isoDate = selectedDate
      ? `${availability.year}-${String(viewMonthIdx + 1).padStart(
          2,
          "0"
        )}-${String(selectedDate).padStart(2, "0")}`
      : photographer.nextFree.replace(/\s+/g, "-");
    const pkgQuery = selectedPackageId
      ? `&package=${encodeURIComponent(selectedPackageId)}`
      : "";
    router.push(`/book/${photographer.id}?date=${isoDate}${pkgQuery}`);
  };

  const subtitleParts = [
    photographer.city,
    photographer.specialisations.length > 0
      ? photographer.specialisations.join(" and ").toLowerCase()
      : null,
  ].filter(Boolean);

  return (
    <div className="w-full bg-chalk text-midnight py-6 sm:py-8 lg:py-10">
      <div className="max-w-[1120px] mx-auto px-6 space-y-12">
        {/* Owner / Admin preview notice when photographer is not yet verified */}
        {photographer.isPreviewForOwnerOrAdmin && (
          <div
            role="status"
            aria-label="Unverified profile preview notice"
            className="border border-brass rounded-[2px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <p className="font-sans text-sm text-midnight">
              Preview mode ({photographer.status.replace("_", " ")}). This profile is only visible to you and Momnt admins until verification is approved.
            </p>
            <Chip variant="brass-outline" size="sm">
              {photographer.status === "under_review"
                ? "Under review"
                : photographer.status === "rejected"
                ? "Rejected"
                : "Pending verification"}
            </Chip>
          </div>
        )}

        {/* Top 2-column profile layout (1.3fr and 1fr at >=1024px, 1 column below) */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-8 lg:gap-12 items-start">
          {/* Left Column: Interactive Portfolio Gallery (at 390px, this comes first) */}
          <div className="space-y-4 w-full">
            {activeFrame && (
              <div className="relative w-full group">
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={`Open full-screen viewer for photo ${safeActiveIndex + 1} of ${totalPhotos}`}
                  className="block w-full text-left cursor-zoom-in rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight"
                >
                  <div
                    key={activeFrame.id}
                    className="transition-opacity duration-200 motion-reduce:transition-none animate-in fade-in motion-reduce:animate-none"
                  >
                    <PortfolioFrame
                      item={activeFrame}
                      photographerName={photographer.name}
                      hero
                    />
                  </div>
                </button>

                {totalPhotos > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => selectPhotoIndex(safeActiveIndex - 1)}
                      aria-label="Previous portfolio photo"
                      className="absolute left-3 top-[42%] -translate-y-1/2 size-10 flex items-center justify-center rounded-[2px] border border-[#CFCFCB] bg-chalk/90 text-midnight hover:bg-chalk transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight cursor-pointer"
                    >
                      <ChevronLeft className="size-4 stroke-[1.5]" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => selectPhotoIndex(safeActiveIndex + 1)}
                      aria-label="Next portfolio photo"
                      className="absolute right-3 top-[42%] -translate-y-1/2 size-10 flex items-center justify-center rounded-[2px] border border-[#CFCFCB] bg-chalk/90 text-midnight hover:bg-chalk transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight cursor-pointer"
                    >
                      <ChevronRight className="size-4 stroke-[1.5]" aria-hidden="true" />
                    </button>
                  </>
                )}

                <div className="flex items-center justify-between pt-2">
                  <span className="font-sans text-xs text-slate tabular-nums">
                    {safeActiveIndex + 1} / {totalPhotos}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="inline-flex items-center gap-1.5 font-sans text-xs text-slate hover:text-midnight transition-colors rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight cursor-pointer"
                  >
                    <Expand className="size-3.5 stroke-[1.5]" aria-hidden="true" />
                    <span>View full screen</span>
                  </button>
                </div>
              </div>
            )}

            {totalPhotos > 1 && (
              <div className="space-y-3">
                <div
                  className="grid grid-cols-3 gap-3 w-full"
                  role="listbox"
                  aria-label="Portfolio thumbnails"
                >
                  {visibleThumbnails.map((frame, offset) => {
                    const actualIndex = thumbStart + offset;
                    const isSelected = actualIndex === safeActiveIndex;
                    return (
                      <button
                        key={frame.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        aria-label={`Select photo ${actualIndex + 1} of ${totalPhotos}${
                          frame.caption ? `: ${frame.caption}` : ""
                        }`}
                        onClick={() => selectPhotoIndex(actualIndex)}
                        className={`block w-full text-left rounded-[2px] p-0.5 transition-all duration-150 motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight ${
                          isSelected
                            ? "ring-2 ring-midnight border-b-2 border-b-brass"
                            : "opacity-80 hover:opacity-100"
                        }`}
                      >
                        <PortfolioFrame
                          item={frame}
                          photographerName={photographer.name}
                        />
                      </button>
                    );
                  })}
                </div>

                {totalPhotos > THUMBS_PER_PAGE && (
                  <div className="flex items-center justify-between pt-1 border-t border-[#CFCFCB]">
                    <span className="font-sans text-xs text-slate tabular-nums">
                      Showing {thumbStart + 1}–
                      {Math.min(thumbStart + THUMBS_PER_PAGE, totalPhotos)} of{" "}
                      {totalPhotos}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={safeThumbPage === 0}
                        onClick={() => setThumbPage((p) => Math.max(0, p - 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={safeThumbPage >= totalThumbPages - 1}
                        onClick={() =>
                          setThumbPage((p) => Math.min(totalThumbPages - 1, p + 1))
                        }
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Name, VerifiedBadge, Bio, Packages, Calendar, Action button */}
          <div className="space-y-6 text-left">
            {/* Name, VerifiedBadge, Location & Review Summary */}
            <div className="space-y-2">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="font-display text-[32px] leading-tight font-normal text-midnight">
                  {photographer.name}
                </h1>
                {photographer.verified && <VerifiedBadge variant="solid" />}
              </div>
              <p className="font-sans text-xs sm:text-sm text-slate">
                {subtitleParts.join(", ")}
              </p>
              <p className="font-sans text-xs text-slate tabular-nums">
                {reviewCount > 0
                  ? `${averageRating.toFixed(1)} average rating · ${reviewCount} ${
                      reviewCount === 1 ? "review" : "reviews"
                    } · Next free ${photographer.nextFree}`
                  : `No reviews yet (0 reviews) · Next free ${photographer.nextFree}`}
              </p>
              {photographer.bio && (
                <p className="font-sans text-sm text-midnight leading-relaxed pt-1">
                  {photographer.bio}
                </p>
              )}
            </div>

            {/* Packages Section */}
            <div className="space-y-2 pt-2 border-t border-[#CFCFCB]">
              <div className="font-sans text-xs font-semibold text-slate">
                Packages
              </div>
              {packages.length === 0 ? (
                <p className="font-sans text-xs text-slate py-2">
                  No packages listed yet. Contact {photographer.name} for custom coverage.
                </p>
              ) : (
                <div
                  className="space-y-1.5"
                  role="radiogroup"
                  aria-label="Available packages"
                >
                  {packages.map((pkg) => {
                    const isSelected = selectedPackageId === pkg.id;
                    return (
                      <PackageRow
                        key={pkg.id}
                        name={pkg.name}
                        detail={pkg.detail}
                        price={pkg.price}
                        selected={isSelected}
                        onClick={() => setSelectedPackageId(pkg.id)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* MonthCalendar Section */}
            <div className="space-y-2 pt-2 border-t border-[#CFCFCB]">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-sans text-xs font-semibold text-slate">
                    Availability
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-sans text-xs text-slate tabular-nums">
                      Next free: {photographer.nextFree}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label="Previous month"
                        onClick={() => changeCalendarMonth(-1)}
                        className="h-6 px-2 text-xs"
                      >
                        &larr;
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label="Next month"
                        onClick={() => changeCalendarMonth(1)}
                        className="h-6 px-2 text-xs"
                      >
                        &rarr;
                      </Button>
                    </div>
                  </div>
                </div>
                <MonthCalendar
                  month={availability.month}
                  year={availability.year}
                  daysCount={availability.daysCount}
                  firstDayOffset={availability.firstDayOffset}
                  bookedDates={availability.bookedDates}
                  selectedDate={selectedDate}
                  onSelect={(date) => setSelectedDate(date)}
                  className="w-full max-w-full"
                />
              </div>
              <p className="font-sans text-xs text-slate">
                Outlined is free, grey is booked.
              </p>
            </div>

            {/* Primary Action Button (Desktop: visible without scrolling at 1440px) */}
            <div className="pt-2 hidden lg:block">
              <Button
                variant="primary"
                size="lg"
                onClick={handleRequestDate}
                className="w-full"
              >
                Request this date
              </Button>
            </div>
          </div>
        </div>

        {/* Below the two columns: Reviews Section & Quiet Compare Button */}
        <div className="pt-10 border-t border-[#CFCFCB] space-y-6 text-left">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-[26px] sm:text-[28px] font-normal leading-tight text-midnight">
                Client reviews
              </h2>
              <p className="font-sans text-xs sm:text-sm text-slate tabular-nums">
                {reviewCount > 0
                  ? `${averageRating.toFixed(1)} out of 5 across ${reviewCount} verified ${
                      reviewCount === 1 ? "booking" : "bookings"
                    }.`
                  : "0 reviews yet. Reviews appear here after completed bookings."}
              </p>
            </div>

            {/* Quiet Compare Button */}
            <div>
              <Button
                variant="quiet"
                size="md"
                onClick={() => router.push("/photographers")}
                className="text-sm font-sans font-medium text-midnight hover:underline"
              >
                Compare photographer
              </Button>
            </div>
          </div>

          {/* Reviews list: real database reviews if present, empty state if 0, or mock sample reviews for mock profiles */}
          {photographer.reviews ? (
            photographer.reviews.length === 0 ? (
              <div className="p-6 rounded-[2px] border border-[#CFCFCB] bg-card">
                <p className="font-sans text-sm text-slate">
                  No client reviews yet. Book {photographer.name} to be their first verified review on Momnt.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {photographer.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-5 rounded-[2px] border border-[#CFCFCB] bg-card space-y-3 flex flex-col justify-between"
                  >
                    <p className="font-sans text-sm text-midnight leading-relaxed">
                      {rev.comment || `Rated ${rev.rating} out of 5.`}
                    </p>
                    <div className="font-sans text-xs text-slate pt-1 border-t border-border/50 tabular-nums">
                      {rev.reviewerName} &middot; {rev.rating}/5
                      {rev.dateLabel ? ` · ${rev.dateLabel}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-5 rounded-[2px] border border-[#CFCFCB] bg-card space-y-3">
                <p className="font-sans text-sm text-midnight leading-relaxed">
                  Sara was quiet, unhurried, and captured moments our family will treasure for decades. The daylight portraits turned out better than we imagined.
                </p>
                <div className="font-sans text-xs text-slate pt-1 border-t border-border/50">
                  Amina &amp; Bilal &middot; Clifton, Karachi &middot; Dec 2025
                </div>
              </div>

              <div className="p-5 rounded-[2px] border border-[#CFCFCB] bg-card space-y-3">
                <p className="font-sans text-sm text-midnight leading-relaxed">
                  Working with Sara on our three-day wedding was calm from start to finish. Delivered every edited frame well ahead of deadline.
                </p>
                <div className="font-sans text-xs text-slate pt-1 border-t border-border/50">
                  Zainab Tariq &middot; DHA, Karachi &middot; Nov 2025
                </div>
              </div>

              <div className="p-5 rounded-[2px] border border-[#CFCFCB] bg-card space-y-3">
                <p className="font-sans text-sm text-midnight leading-relaxed">
                  Honest colour, real emotions, and zero awkward posing. Worth every rupee for our family.
                </p>
                <div className="font-sans text-xs text-slate pt-1 border-t border-border/50">
                  Hamza Siddiqui &middot; PECHS, Karachi &middot; Oct 2025
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full-Screen Portfolio Lightbox */}
      {lightboxOpen && activeFrame && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full-screen portfolio viewer"
          data-surface="dark"
          className="fixed inset-0 z-50 bg-midnight/95 text-chalk flex flex-col justify-between p-4 sm:p-6 animate-in fade-in duration-150 motion-reduce:animate-none"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {/* Top bar: counter & close */}
          <div className="flex items-center justify-between gap-4 max-w-[1280px] w-full mx-auto">
            <span className="font-sans text-sm text-chalk tabular-nums">
              {safeActiveIndex + 1} / {totalPhotos}
            </span>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close lightbox"
              className="inline-flex items-center justify-center size-11 rounded-[2px] border border-[#26324A] text-chalk hover:bg-chalk/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chalk cursor-pointer"
            >
              <X className="size-5 stroke-[1.5]" aria-hidden="true" />
            </button>
          </div>

          {/* Center image with prev/next buttons */}
          <div
            className="flex-1 flex items-center justify-center relative my-4 max-w-[1280px] w-full mx-auto min-h-0"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxOpen(false);
            }}
          >
            {totalPhotos > 1 && (
              <button
                type="button"
                onClick={() => selectPhotoIndex(safeActiveIndex - 1)}
                aria-label="Previous photo"
                className="absolute left-0 sm:left-2 z-10 inline-flex items-center justify-center size-11 rounded-[2px] border border-[#26324A] bg-midnight/85 text-chalk hover:bg-midnight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chalk cursor-pointer"
              >
                <ChevronLeft className="size-5 stroke-[1.5]" aria-hidden="true" />
              </button>
            )}

            <div className="max-h-[78vh] max-w-[88vw] sm:max-w-[78vw] flex items-center justify-center">
              {activeFrame.src ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  key={activeFrame.id}
                  src={activeFrame.src}
                  alt={
                    activeFrame.caption
                      ? `${activeFrame.caption} by ${photographer.name}`
                      : `Portfolio frame ${safeActiveIndex + 1} by ${photographer.name}`
                  }
                  className="max-h-[78vh] max-w-full object-contain rounded-[2px] transition-opacity duration-200 motion-reduce:transition-none"
                />
              ) : (
                <div className="w-[320px] sm:w-[560px]">
                  <PhotoPlaceholder
                    tone={activeFrame.tone || "warm"}
                    aspect="3/2"
                    withCorners={false}
                    credit={activeFrame.credit || photographer.name}
                    caption={activeFrame.caption || `No. ${String(safeActiveIndex + 1).padStart(3, "0")}`}
                  />
                </div>
              )}
            </div>

            {totalPhotos > 1 && (
              <button
                type="button"
                onClick={() => selectPhotoIndex(safeActiveIndex + 1)}
                aria-label="Next photo"
                className="absolute right-0 sm:right-2 z-10 inline-flex items-center justify-center size-11 rounded-[2px] border border-[#26324A] bg-midnight/85 text-chalk hover:bg-midnight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chalk cursor-pointer"
              >
                <ChevronRight className="size-5 stroke-[1.5]" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Bottom caption & credit */}
          <div className="max-w-[1280px] w-full mx-auto flex items-center justify-between gap-4 border-t border-[#26324A] pt-3 font-sans text-xs text-[#9AA3B5] tabular-nums">
            <span className="truncate">
              No.{" "}
              {typeof activeFrame.number === "number"
                ? String(activeFrame.number).padStart(3, "0")
                : activeFrame.number ||
                  String(safeActiveIndex + 1).padStart(3, "0")}
              {activeFrame.caption ? `, ${activeFrame.caption}` : ""}
            </span>
            <span className="shrink-0">
              {activeFrame.credit || photographer.name}
            </span>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Button (<1024px / 390px): "Request this date" */}
      <div className="fixed bottom-0 inset-x-0 p-4 bg-chalk/95 backdrop-blur-xs border-t border-[#CFCFCB] z-30 lg:hidden shadow-menu">
        <Button
          variant="primary"
          size="lg"
          onClick={handleRequestDate}
          className="w-full"
        >
          Request this date
        </Button>
      </div>

      {/* Spacer on mobile so content is not obscured by the sticky bottom button */}
      <div className="h-20 lg:hidden" aria-hidden="true" />
    </div>
  );
}
