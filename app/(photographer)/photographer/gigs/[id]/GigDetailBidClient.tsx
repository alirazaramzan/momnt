"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  Card,
  Chip,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui";
import { submitBidAction } from "@/lib/gigs/actions";
import type {
  BidDateAvailability,
  BidPackageOption,
  BidPortfolioSample,
  GigBoardItem,
} from "@/lib/gigs/queries";
import {
  bidStatusChipVariant,
  formatBidStatusLabel,
  formatGigStatusLabel,
  formatPkr,
  formatPkrRange,
  gigStatusChipVariant,
  MAX_BID_PORTFOLIO_SAMPLES,
} from "@/lib/validators/gigs";

export interface GigDetailBidClientProps {
  gig: GigBoardItem;
  packages: BidPackageOption[];
  portfolioImages: BidPortfolioSample[];
  availabilityOnDate: BidDateAvailability;
}

export function GigDetailBidClient({
  gig,
  packages,
  portfolioImages,
  availabilityOnDate,
}: GigDetailBidClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [price, setPrice] = useState(
    gig.ownBid
      ? String(gig.ownBid.price)
      : gig.budgetMin
      ? String(gig.budgetMin)
      : ""
  );
  const [message, setMessage] = useState(gig.ownBid?.message ?? "");
  const [packageId, setPackageId] = useState(gig.ownBid?.packageId ?? "");
  const [selectedSamples, setSelectedSamples] = useState<string[]>(
    gig.ownBid?.portfolioImageIds ?? []
  );
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canBid =
    gig.status === "open" &&
    !gig.isExpired &&
    (!gig.ownBid ||
      gig.ownBid.status === "submitted" ||
      gig.ownBid.status === "shortlisted");

  const toggleSample = (id: string) => {
    setSelectedSamples((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= MAX_BID_PORTFOLIO_SAMPLES) return prev;
      return [...prev, id];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const res = await submitBidAction({
        gigId: gig.id,
        price: Number(price),
        message,
        packageId: packageId || null,
        portfolioImageIds: selectedSamples,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setSuccess(
        res.updated
          ? "Your bid has been updated."
          : "Your bid has been submitted. Only the gig owner can see it."
      );
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError("Could not submit your bid. Try again in a moment.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/photographer/gigs"
          className="font-sans text-xs text-slate hover:text-midnight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px] inline-block mb-3"
        >
          &larr; Back to gig board
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-serif text-[32px] leading-tight text-midnight">
                {gig.title}
              </h1>
              <Chip variant={gigStatusChipVariant(gig.status)}>
                {formatGigStatusLabel(gig.status)}
              </Chip>
            </div>
            <p className="font-sans text-sm text-slate tabular-nums">
              {gig.eventType} &bull; {gig.city} &bull; {gig.eventDateLabel}
              {gig.hours ? ` · ${gig.hours} hours` : ""}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="font-sans text-lg font-semibold text-midnight tabular-nums">
              {formatPkrRange(gig.budgetMin, gig.budgetMax)}
            </div>
            <p className="font-sans text-xs text-slate tabular-nums">
              {gig.countdownLabel} &bull; Deadline {gig.bidDeadlineLabel}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-8 items-start">
        {/* Left: Gig Brief */}
        <div className="space-y-6">
          <Card className="p-6 space-y-4">
            <h2 className="font-sans text-base font-semibold text-midnight">
              Event brief
            </h2>
            <dl className="grid grid-cols-2 gap-4 text-sm font-sans border-b border-[#CFCFCB] pb-4">
              <div>
                <dt className="text-xs text-slate">Client</dt>
                <dd className="text-midnight font-medium mt-0.5">
                  {gig.clientDisplayName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Your calendar</dt>
                <dd className="mt-0.5">
                  {availabilityOnDate === "free" ? (
                    <Chip variant="verified" size="sm">
                      Free on {gig.eventDateLabel}
                    </Chip>
                  ) : availabilityOnDate === "booked" ? (
                    <Chip variant="alert" size="sm">
                      Booked on this date
                    </Chip>
                  ) : (
                    <Chip variant="neutral" size="sm">
                      Marked unavailable
                    </Chip>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Coverage</dt>
                <dd className="text-midnight tabular-nums mt-0.5">
                  {gig.hours ? `${gig.hours} hours` : "Flexible"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Budget range</dt>
                <dd className="text-midnight tabular-nums mt-0.5">
                  {formatPkrRange(gig.budgetMin, gig.budgetMax)}
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5">
              <h3 className="font-sans text-xs font-medium text-slate">
                Requirements
              </h3>
              <p className="font-sans text-sm text-midnight leading-relaxed whitespace-pre-line">
                {gig.description || "No additional brief notes were provided."}
              </p>
            </div>
          </Card>

          {gig.referenceImages.length > 0 && (
            <Card className="p-6 space-y-3">
              <h2 className="font-sans text-base font-semibold text-midnight">
                Reference images
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {gig.referenceImages.map((img) => (
                  <a
                    key={img.path}
                    href={img.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block aspect-[4/3] rounded-[2px] overflow-hidden border border-[#CFCFCB] bg-mist/40"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt={`Reference frame: ${img.name}`}
                      className="size-full object-cover"
                    />
                  </a>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right: Your Bid Form / Status */}
        <Card className="p-6 space-y-5 border-t-2 border-t-[#C2A267]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-sans text-base font-semibold text-midnight">
              {gig.ownBid ? "Your bid" : "Place a bid"}
            </h2>
            {gig.ownBid && (
              <Chip variant={bidStatusChipVariant(gig.ownBid.status)} size="sm">
                {formatBidStatusLabel(gig.ownBid.status)}
              </Chip>
            )}
          </div>

          <p className="font-sans text-xs text-slate">
            One bid per photographer per gig. Other photographers cannot see
            your price or proposal.
          </p>

          {availabilityOnDate !== "free" && canBid && (
            <div className="border border-[#CFCFCB] bg-mist/30 p-3 rounded-[2px] text-xs font-sans text-midnight">
              Your calendar currently marks {gig.eventDateLabel} as{" "}
              {availabilityOnDate}. Update your calendar before accepting an
              award if this date is free.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="border border-alert px-3 py-2 rounded-[2px] text-xs font-sans text-alert"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="border border-verified px-3 py-2 rounded-[2px] text-xs font-sans text-verified"
            >
              {success}
            </div>
          )}

          {!canBid ? (
            <div className="space-y-4">
              {gig.ownBid ? (
                <div className="space-y-3 text-sm font-sans border-t border-[#CFCFCB] pt-4">
                  <div className="flex justify-between">
                    <span className="text-slate">Your price</span>
                    <span className="font-semibold text-midnight tabular-nums">
                      {formatPkr(gig.ownBid.price)}
                    </span>
                  </div>
                  {gig.ownBid.packageName && (
                    <div className="flex justify-between">
                      <span className="text-slate">Package</span>
                      <span className="text-midnight">
                        {gig.ownBid.packageName}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-xs text-slate block mb-1">
                      Proposal message
                    </span>
                    <p className="text-midnight whitespace-pre-line">
                      {gig.ownBid.message}
                    </p>
                  </div>
                  {gig.ownBid.status === "awarded" && (
                    <div className="pt-2">
                      <Link href="/photographer/projects" tabIndex={-1}>
                        <Button variant="primary" size="md">
                          Open confirmed booking
                        </Button>
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                <p className="font-sans text-sm text-slate">
                  Bidding on this gig has closed because the deadline passed or
                  the gig is no longer open.
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="detail-bid-price">Your price (PKR)</Label>
                <Input
                  id="detail-bid-price"
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="120000"
                />
              </div>

              <div>
                <Label htmlFor="detail-bid-message">Proposal message</Label>
                <Textarea
                  id="detail-bid-message"
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Outline what is included, crew size, editing turnaround, and why your style fits this brief."
                />
              </div>

              <div>
                <Label htmlFor="detail-bid-package" optional>
                  Attach a package
                </Label>
                <Select
                  id="detail-bid-package"
                  value={packageId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setPackageId(nextId);
                    const pkg = packages.find((p) => p.id === nextId);
                    if (pkg && !price) {
                      setPrice(String(pkg.price));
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
                  <div className="grid grid-cols-3 gap-2">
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

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={submitting}
                className="w-full"
              >
                {gig.ownBid ? "Save bid changes" : "Submit bid"}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
