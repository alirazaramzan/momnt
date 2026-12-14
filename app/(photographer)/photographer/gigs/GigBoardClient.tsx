"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { EmptyState } from "@/components/patterns";
import {
  Button,
  Card,
  Chip,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui";
import { submitBidAction } from "@/lib/gigs/actions";
import type {
  BidPackageOption,
  BidPortfolioSample,
  GigBoardItem,
} from "@/lib/gigs/queries";
import {
  bidStatusChipVariant,
  formatBidStatusLabel,
  formatPkr,
  formatPkrRange,
  GIG_CITIES,
  GIG_EVENT_TYPES,
  MAX_BID_PORTFOLIO_SAMPLES,
  type GigBudgetPreset,
} from "@/lib/validators/gigs";

export interface GigBoardClientProps {
  gigs: GigBoardItem[];
  packages: BidPackageOption[];
  portfolioImages: BidPortfolioSample[];
  appliedFilters: {
    city: string;
    eventType: string;
    budget: GigBudgetPreset;
  };
  baseDetailHref?: string;
}

export function GigBoardClient({
  gigs,
  packages,
  portfolioImages,
  appliedFilters,
  baseDetailHref = "/photographer/gigs",
}: GigBoardClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  const [city, setCity] = useState(appliedFilters.city);
  const [eventType, setEventType] = useState(appliedFilters.eventType);
  const [budget, setBudget] = useState<GigBudgetPreset>(appliedFilters.budget);

  // Bid modal state
  const [activeGig, setActiveGig] = useState<GigBoardItem | null>(null);
  const [bidPrice, setBidPrice] = useState("");
  const [bidMessage, setBidMessage] = useState("");
  const [bidPackageId, setBidPackageId] = useState("");
  const [selectedSamples, setSelectedSamples] = useState<string[]>([]);
  const [bidError, setBidError] = useState<string | null>(null);
  const [bidNotice, setBidNotice] = useState<string | null>(null);
  const [submittingBid, setSubmittingBid] = useState(false);

  const applyFilters = (next: {
    city?: string;
    eventType?: string;
    budget?: GigBudgetPreset;
  }) => {
    const nextCity = next.city ?? city;
    const nextEvent = next.eventType ?? eventType;
    const nextBudget = next.budget ?? budget;

    const params = new URLSearchParams();
    if (nextCity && nextCity !== "all") params.set("city", nextCity);
    if (nextEvent && nextEvent !== "all") params.set("eventType", nextEvent);
    if (nextBudget && nextBudget !== "all") params.set("budget", nextBudget);

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  };

  const resetFilters = () => {
    setCity("all");
    setEventType("all");
    setBudget("all");
    startTransition(() => {
      router.push(pathname);
    });
  };

  const openBidModal = (gig: GigBoardItem) => {
    setActiveGig(gig);
    setBidError(null);
    if (gig.ownBid) {
      setBidPrice(String(gig.ownBid.price));
      setBidMessage(gig.ownBid.message);
      setBidPackageId(gig.ownBid.packageId ?? "");
      setSelectedSamples(gig.ownBid.portfolioImageIds);
    } else {
      const suggested = gig.budgetMin ?? gig.budgetMax ?? "";
      setBidPrice(suggested ? String(suggested) : "");
      setBidMessage("");
      setBidPackageId("");
      setSelectedSamples([]);
    }
  };

  const toggleSample = (id: string) => {
    setSelectedSamples((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= MAX_BID_PORTFOLIO_SAMPLES) return prev;
      return [...prev, id];
    });
  };

  const handleSubmitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGig) return;
    setBidError(null);
    setSubmittingBid(true);

    try {
      const res = await submitBidAction({
        gigId: activeGig.id,
        price: Number(bidPrice),
        message: bidMessage,
        packageId: bidPackageId || null,
        portfolioImageIds: selectedSamples,
      });

      if (!res.ok) {
        setBidError(res.error);
        return;
      }

      setBidNotice(
        res.updated
          ? `Your bid on "${activeGig.title}" has been updated.`
          : `Your bid on "${activeGig.title}" has been submitted. Only the gig owner can view it.`
      );
      setActiveGig(null);
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setBidError("Could not submit your bid. Try again in a moment.");
    } finally {
      setSubmittingBid(false);
    }
  };

  const hasActiveFilters =
    city !== "all" || eventType !== "all" || budget !== "all";

  return (
    <div className="space-y-6">
      {bidNotice && (
        <div
          role="status"
          className="border border-verified bg-chalk px-4 py-3 rounded-[2px] flex items-center justify-between gap-4"
        >
          <p className="font-sans text-sm text-midnight">{bidNotice}</p>
          <button
            type="button"
            onClick={() => setBidNotice(null)}
            className="font-sans text-xs text-slate hover:text-midnight"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_auto] gap-4 items-end">
          <div>
            <Label htmlFor="gig-filter-city">City</Label>
            <Select
              id="gig-filter-city"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                applyFilters({ city: e.target.value });
              }}
            >
              <option value="all">All cities</option>
              {GIG_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="gig-filter-event">Event type</Label>
            <Select
              id="gig-filter-event"
              value={eventType}
              onChange={(e) => {
                setEventType(e.target.value);
                applyFilters({ eventType: e.target.value });
              }}
            >
              <option value="all">All event types</option>
              {GIG_EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="gig-filter-budget">Budget</Label>
            <Select
              id="gig-filter-budget"
              value={budget}
              onChange={(e) => {
                const val = e.target.value as GigBudgetPreset;
                setBudget(val);
                applyFilters({ budget: val });
              }}
            >
              <option value="all">Any budget</option>
              <option value="under_75k">Under PKR 75,000</option>
              <option value="75k_150k">PKR 75,000 – 150,000</option>
              <option value="above_150k">Above PKR 150,000</option>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <Button
                type="button"
                variant="quiet"
                size="md"
                onClick={resetFilters}
                disabled={isPending}
              >
                Clear filters
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Results count */}
      <div className="flex items-center justify-between text-xs font-sans text-slate">
        <span className="tabular-nums">
          {gigs.length} open {gigs.length === 1 ? "gig" : "gigs"}
          {isPending ? " · Updating..." : ""}
        </span>
        <span>Bids are private between you and the gig owner.</span>
      </div>

      {/* Gig list */}
      {gigs.length === 0 ? (
        <EmptyState
          message="No open gigs match these filters yet. Adjust your filters or check back later."
          actionLabel={hasActiveFilters ? "Clear filters" : undefined}
          onAction={hasActiveFilters ? resetFilters : undefined}
        />
      ) : (
        <div className="space-y-4">
          {gigs.map((gig) => (
            <Card key={gig.id} className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`${baseDetailHref}/${gig.id}`}
                      className="font-sans text-[18px] leading-[26px] font-semibold text-midnight hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px]"
                    >
                      {gig.title}
                    </Link>
                    {gig.ownBid && (
                      <Chip
                        variant={bidStatusChipVariant(gig.ownBid.status)}
                        size="sm"
                      >
                        Your bid: {formatBidStatusLabel(gig.ownBid.status)}
                      </Chip>
                    )}
                  </div>

                  <p className="font-sans text-sm text-slate tabular-nums">
                    {gig.eventType} &bull; {gig.city} &bull;{" "}
                    {gig.eventDateLabel}
                    {gig.hours ? ` · ${gig.hours} hours` : ""}
                  </p>
                  <p className="font-sans text-xs text-slate">
                    Posted by {gig.clientDisplayName} &bull;{" "}
                    {gig.countdownLabel} (deadline {gig.bidDeadlineLabel})
                  </p>
                </div>

                <div className="shrink-0 flex flex-col sm:items-end gap-2">
                  <div className="font-sans text-base font-semibold text-midnight tabular-nums">
                    {formatPkrRange(gig.budgetMin, gig.budgetMax)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`${baseDetailHref}/${gig.id}`} tabIndex={-1}>
                      <Button variant="secondary" size="sm">
                        View brief
                      </Button>
                    </Link>
                    <Button
                      type="button"
                      variant={gig.ownBid ? "secondary" : "primary"}
                      size="sm"
                      onClick={() => openBidModal(gig)}
                    >
                      {gig.ownBid ? "Edit bid" : "Place bid"}
                    </Button>
                  </div>
                </div>
              </div>

              {gig.description && (
                <p className="font-sans text-sm text-midnight/90 leading-relaxed line-clamp-3">
                  {gig.description}
                </p>
              )}

              {gig.referenceImages.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {gig.referenceImages.slice(0, 4).map((img) => (
                    <a
                      key={img.path}
                      href={img.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block size-14 rounded-[2px] overflow-hidden border border-[#CFCFCB] bg-mist/40"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url}
                        alt={`Reference image for ${gig.title}`}
                        className="size-full object-cover"
                      />
                    </a>
                  ))}
                  {gig.referenceImages.length > 4 && (
                    <span className="inline-flex items-center px-2.5 text-xs font-sans text-slate">
                      +{gig.referenceImages.length - 4} more
                    </span>
                  )}
                </div>
              )}

              {gig.ownBid && (
                <div className="pt-3 border-t border-[#CFCFCB] flex flex-wrap items-center justify-between gap-2 text-xs font-sans text-slate">
                  <span className="tabular-nums">
                    Your proposal:{" "}
                    <strong className="text-midnight font-semibold">
                      {formatPkr(gig.ownBid.price)}
                    </strong>
                    {gig.ownBid.packageName
                      ? ` · Package: ${gig.ownBid.packageName}`
                      : ""}
                    {gig.ownBid.portfolioSamples.length > 0
                      ? ` · ${gig.ownBid.portfolioSamples.length} portfolio samples`
                      : ""}
                  </span>
                  <span>Hidden from other photographers</span>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Bid Modal */}
      <Dialog
        open={Boolean(activeGig)}
        onOpenChange={(open) => {
          if (!open) setActiveGig(null);
        }}
      >
        <DialogContent
          className="max-w-xl max-h-[90vh] overflow-y-auto"
          onClose={() => setActiveGig(null)}
        >
          {activeGig && (
            <form onSubmit={handleSubmitBid} className="space-y-4">
              <DialogHeader>
                <DialogTitle>
                  {activeGig.ownBid ? "Edit your bid" : "Place a bid"}
                </DialogTitle>
                <DialogDescription>
                  {activeGig.title} &bull; {activeGig.city} &bull;{" "}
                  {activeGig.eventDateLabel} &bull; Budget{" "}
                  {formatPkrRange(activeGig.budgetMin, activeGig.budgetMax)}
                </DialogDescription>
              </DialogHeader>

              {bidError && (
                <div
                  role="alert"
                  className="border border-alert px-3 py-2 rounded-[2px] text-xs font-sans text-alert"
                >
                  {bidError}
                </div>
              )}

              <div>
                <Label htmlFor="modal-bid-price">Your price (PKR)</Label>
                <Input
                  id="modal-bid-price"
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={bidPrice}
                  onChange={(e) => setBidPrice(e.target.value)}
                  placeholder="120000"
                />
              </div>

              <div>
                <Label htmlFor="modal-bid-message">Proposal message</Label>
                <Textarea
                  id="modal-bid-message"
                  rows={4}
                  required
                  value={bidMessage}
                  onChange={(e) => setBidMessage(e.target.value)}
                  placeholder="Share your approach, deliverables, crew size, and availability details."
                />
              </div>

              <div>
                <Label htmlFor="modal-bid-package" optional>
                  Attach a package
                </Label>
                <Select
                  id="modal-bid-package"
                  value={bidPackageId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setBidPackageId(nextId);
                    const pkg = packages.find((p) => p.id === nextId);
                    if (pkg && !bidPrice) {
                      setBidPrice(String(pkg.price));
                    }
                  }}
                >
                  <option value="">No package attached (custom quote)</option>
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} — {formatPkr(pkg.price)} ({pkg.hours}h,{" "}
                      {pkg.editedPhotos} edited)
                    </option>
                  ))}
                </Select>
              </div>

              {portfolioImages.length > 0 && (
                <div className="space-y-2">
                  <Label optional>
                    Portfolio samples ({selectedSamples.length}/
                    {MAX_BID_PORTFOLIO_SAMPLES})
                  </Label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {portfolioImages.slice(0, 12).map((img) => {
                      const checked = selectedSamples.includes(img.id);
                      return (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => toggleSample(img.id)}
                          aria-pressed={checked}
                          className={`relative aspect-square rounded-[2px] overflow-hidden border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight ${
                            checked
                              ? "border-midnight ring-2 ring-midnight"
                              : "border-[#CFCFCB]"
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.publicUrl}
                            alt={img.caption}
                            className="size-full object-cover"
                          />
                          {checked && (
                            <span
                              className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-[#C2A267] ring-2 ring-chalk"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setActiveGig(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={submittingBid}
                >
                  {activeGig.ownBid ? "Save bid changes" : "Submit bid"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
