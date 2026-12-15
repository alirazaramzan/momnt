"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@/components/ui";
import { calculateDepositAmount } from "@/lib/booking/config";
import {
  awardBidAction,
  closeGigAction,
  messageBidderAction,
  updateBidStatusAction,
} from "@/lib/gigs/actions";
import type {
  BidDateAvailability,
  ClientGigCompareData,
  CompareBidItem,
} from "@/lib/gigs/queries";
import {
  bidStatusChipVariant,
  formatBidStatusLabel,
  formatGigStatusLabel,
  formatPkr,
  formatPkrRange,
  gigStatusChipVariant,
} from "@/lib/validators/gigs";

export interface CompareBidsClientProps {
  data: ClientGigCompareData;
}

function AvailabilityLabel({ status }: { status: BidDateAvailability }) {
  if (status === "free") {
    return (
      <span className="font-sans text-sm font-medium text-verified">Free</span>
    );
  }
  if (status === "booked") {
    return (
      <span className="font-sans text-sm font-medium text-alert">Booked</span>
    );
  }
  return (
    <span className="font-sans text-sm text-slate">Unavailable</span>
  );
}

export function CompareBidsClient({ data }: CompareBidsClientProps) {
  const { gig, bids } = data;
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [expandedBidId, setExpandedBidId] = useState<string | null>(
    bids[0]?.id ?? null
  );
  const [busyBidId, setBusyBidId] = useState<string | null>(null);
  const [closingGig, setClosingGig] = useState(false);

  // Award confirmation dialog
  const [awardTarget, setAwardTarget] = useState<CompareBidItem | null>(null);
  const [awarding, setAwarding] = useState(false);

  // Message dialog
  const [messageTarget, setMessageTarget] = useState<CompareBidItem | null>(
    null
  );
  const [messageBody, setMessageBody] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);

  // Page-level feedback
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canDecide = gig.status === "open" || gig.status === "expired";

  const handleToggleShortlist = async (bid: CompareBidItem) => {
    setError(null);
    setNotice(null);
    setBusyBidId(bid.id);
    const nextStatus = bid.status === "shortlisted" ? "submitted" : "shortlisted";

    try {
      const res = await updateBidStatusAction({
        gigId: gig.id,
        bidId: bid.id,
        status: nextStatus,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNotice(
        nextStatus === "shortlisted"
          ? `${bid.photographerName} added to your shortlist.`
          : `${bid.photographerName} removed from your shortlist.`
      );
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError("Could not update bid status. Try again.");
    } finally {
      setBusyBidId(null);
    }
  };

  const handleRejectBid = async (bid: CompareBidItem) => {
    setError(null);
    setNotice(null);
    setBusyBidId(bid.id);

    try {
      const res = await updateBidStatusAction({
        gigId: gig.id,
        bidId: bid.id,
        status: "rejected",
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNotice(`${bid.photographerName}'s bid marked as not selected.`);
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError("Could not update bid status. Try again.");
    } finally {
      setBusyBidId(null);
    }
  };

  const handleConfirmAward = async () => {
    if (!awardTarget) return;
    setError(null);
    setNotice(null);
    setAwarding(true);

    try {
      const res = await awardBidAction({
        gigId: gig.id,
        bidId: awardTarget.id,
      });
      if (!res.ok) {
        setError(res.error);
        setAwardTarget(null);
        return;
      }

      setNotice(
        `Awarded to ${awardTarget.photographerName}. A confirmed booking has been created and all bidders have been notified.`
      );
      setAwardTarget(null);
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError("Could not award this bid. Try again.");
    } finally {
      setAwarding(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageTarget) return;
    setError(null);
    setSendingMessage(true);

    try {
      const res = await messageBidderAction({
        gigId: gig.id,
        bidId: messageTarget.id,
        message: messageBody,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }

      setNotice(`Message sent to ${messageTarget.photographerName}.`);
      setMessageTarget(null);
      setMessageBody("");
    } catch {
      setError("Could not send your message. Try again.");
    } finally {
      setSendingMessage(false);
    }
  };

  const handleCloseGig = async () => {
    setError(null);
    setClosingGig(true);
    try {
      const res = await closeGigAction({ gigId: gig.id });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNotice("This gig has been closed to new bids.");
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError("Could not close this gig. Try again.");
    } finally {
      setClosingGig(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="space-y-3">
        <Link
          href="/client/gigs"
          className="font-sans text-xs text-slate hover:text-midnight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px] inline-block"
        >
          &larr; Back to my gigs
        </Link>

        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-[#CFCFCB]">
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
              {gig.hours ? ` · ${gig.hours} hours` : ""} &bull; Budget{" "}
              {formatPkrRange(gig.budgetMin, gig.budgetMax)}
            </p>
            <p className="font-sans text-xs text-slate tabular-nums">
              {bids.length} {bids.length === 1 ? "bid" : "bids"} &bull;{" "}
              {gig.status === "open"
                ? `${gig.countdownLabel} (deadline ${gig.bidDeadlineLabel})`
                : `Bid deadline ${gig.bidDeadlineLabel}`}
            </p>
          </div>

          <div className="shrink-0 flex flex-wrap items-center gap-2">
            {gig.status === "open" && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={closingGig}
                onClick={handleCloseGig}
              >
                Close gig
              </Button>
            )}
            {gig.awardedBookingId && (
              <Link href="/client/bookings" tabIndex={-1}>
                <Button variant="primary" size="md">
                  Open booking
                </Button>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Awarded banner */}
      {gig.status === "awarded" && (
        <Card className="p-5 border-verified bg-chalk flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-sans text-sm font-semibold text-verified">
              Gig awarded and booking created
            </p>
            <p className="font-sans text-sm text-slate">
              The winning photographer&apos;s calendar has been reserved and all
              bidders were notified. Submit the 25% mock deposit from your
              bookings page.
            </p>
          </div>
          <Link href="/client/bookings" tabIndex={-1}>
            <Button variant="primary" size="md">
              Go to bookings
            </Button>
          </Link>
        </Card>
      )}

      {error && (
        <div
          role="alert"
          className="border border-alert px-4 py-3 rounded-[2px] text-sm font-sans text-alert"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="border border-verified px-4 py-3 rounded-[2px] text-sm font-sans text-midnight"
        >
          {notice}
        </div>
      )}

      {/* Brief & reference images */}
      {(gig.description || gig.referenceImages.length > 0) && (
        <Card className="p-5 sm:p-6 space-y-4">
          {gig.description && (
            <div className="space-y-1">
              <h2 className="font-sans text-xs font-medium text-slate">
                Your brief
              </h2>
              <p className="font-sans text-sm text-midnight leading-relaxed whitespace-pre-line">
                {gig.description}
              </p>
            </div>
          )}
          {gig.referenceImages.length > 0 && (
            <div className="space-y-2">
              <h2 className="font-sans text-xs font-medium text-slate">
                Reference images ({gig.referenceImages.length})
              </h2>
              <div className="flex flex-wrap gap-2.5">
                {gig.referenceImages.map((img) => (
                  <a
                    key={img.path}
                    href={img.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block size-16 rounded-[2px] overflow-hidden border border-[#CFCFCB] bg-mist/40"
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
            </div>
          )}
        </Card>
      )}

      {/* Compare bids section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-sans text-[22px] leading-[30px] font-semibold text-midnight">
            Compare bids
          </h2>
          <p className="font-sans text-xs text-slate">
            Bids are private and never shown to other photographers.
          </p>
        </div>

        {bids.length === 0 ? (
          <EmptyState message="No bids received yet. Verified photographers in your city can submit private proposals before the deadline." />
        ) : (
          <>
            {/* Desktop comparison table */}
            <Card className="hidden md:block overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Photographer</TableHead>
                    <TableHead>Bid</TableHead>
                    <TableHead>Rating</TableHead>
                    <TableHead>Replies in</TableHead>
                    <TableHead>On the date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bids.map((bid) => {
                    const isExpanded = expandedBidId === bid.id;
                    const isActionable =
                      canDecide &&
                      (bid.status === "submitted" ||
                        bid.status === "shortlisted");
                    const canAwardThis =
                      isActionable && bid.availabilityOnDate === "free";

                    return (
                      <React.Fragment key={bid.id}>
                        <TableRow
                          className={
                            bid.status === "awarded"
                              ? "bg-mist/25"
                              : bid.status === "shortlisted"
                              ? "bg-chalk"
                              : undefined
                          }
                        >
                          <TableCell className="align-top">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                {bid.photographerId ? (
                                  <Link
                                    href={`/photographers/${bid.photographerId}`}
                                    className="font-semibold text-midnight hover:underline"
                                  >
                                    {bid.photographerName}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-midnight">
                                    {bid.photographerName}
                                  </span>
                                )}
                                <Chip
                                  variant={bidStatusChipVariant(bid.status)}
                                  size="sm"
                                >
                                  {formatBidStatusLabel(bid.status)}
                                </Chip>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate">
                                {bid.photographerVerified && (
                                  <span className="text-verified font-medium">
                                    Verified
                                  </span>
                                )}
                                {bid.photographerCity && (
                                  <span>{bid.photographerCity}</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedBidId(
                                      isExpanded ? null : bid.id
                                    )
                                  }
                                  className="text-midnight underline underline-offset-2 hover:opacity-80"
                                >
                                  {isExpanded ? "Hide proposal" : "View proposal"}
                                </button>
                              </div>
                            </div>
                          </TableCell>

                          <TableCell className="align-top font-semibold text-midnight whitespace-nowrap">
                            {formatPkr(bid.price)}
                          </TableCell>

                          <TableCell className="align-top whitespace-nowrap">
                            {bid.rating !== null ? (
                              <span>
                                {bid.rating.toFixed(1)}{" "}
                                <span className="text-slate text-xs">
                                  ({bid.reviewCount})
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate">New</span>
                            )}
                          </TableCell>

                          <TableCell className="align-top whitespace-nowrap">
                            {bid.responseTimeLabel}
                          </TableCell>

                          <TableCell className="align-top whitespace-nowrap">
                            <AvailabilityLabel
                              status={bid.availabilityOnDate}
                            />
                          </TableCell>

                          <TableCell className="align-top text-right">
                            <div className="flex flex-wrap justify-end gap-2">
                              {isActionable && (
                                <>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    loading={busyBidId === bid.id}
                                    onClick={() => handleToggleShortlist(bid)}
                                  >
                                    {bid.status === "shortlisted"
                                      ? "Shortlisted"
                                      : "Shortlist"}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="quiet"
                                    size="sm"
                                    onClick={() => {
                                      setMessageTarget(bid);
                                      setMessageBody("");
                                    }}
                                  >
                                    Message
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="quiet"
                                    size="sm"
                                    loading={busyBidId === bid.id}
                                    onClick={() => handleRejectBid(bid)}
                                  >
                                    Decline
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    disabled={!canAwardThis}
                                    title={
                                      !canAwardThis
                                        ? "This photographer is not free on the event date"
                                        : undefined
                                    }
                                    onClick={() => setAwardTarget(bid)}
                                  >
                                    Award
                                  </Button>
                                </>
                              )}
                              {!isActionable && bid.status === "awarded" && (
                                <Link href="/client/bookings" tabIndex={-1}>
                                  <Button variant="secondary" size="sm">
                                    View booking
                                  </Button>
                                </Link>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>

                        {isExpanded && (
                          <TableRow className="bg-mist/15 hover:bg-mist/15">
                            <TableCell colSpan={6} className="py-4 px-5">
                              <div className="space-y-3 max-w-3xl">
                                <p className="font-sans text-sm text-midnight leading-relaxed whitespace-pre-line">
                                  {bid.message || "No proposal message attached."}
                                </p>
                                {bid.packageSummary && (
                                  <div className="border-t border-[#CFCFCB] pt-2.5 text-xs font-sans text-slate flex flex-wrap gap-x-4 gap-y-1">
                                    <span className="font-semibold text-midnight">
                                      Package: {bid.packageSummary.name}
                                    </span>
                                    <span className="tabular-nums">
                                      {bid.packageSummary.hours} hours &bull;{" "}
                                      {bid.packageSummary.numPhotographers}{" "}
                                      {bid.packageSummary.numPhotographers === 1
                                        ? "photographer"
                                        : "photographers"}{" "}
                                      &bull; {bid.packageSummary.editedPhotos}{" "}
                                      edited photos &bull; Delivery{" "}
                                      {bid.packageSummary.deliveryLabel}
                                    </span>
                                  </div>
                                )}
                                {bid.portfolioSamples.length > 0 && (
                                  <div className="pt-1 space-y-1.5">
                                    <p className="font-sans text-xs text-slate">
                                      Attached portfolio samples
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                      {bid.portfolioSamples.map((img) => (
                                        <a
                                          key={img.id}
                                          href={img.publicUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="block size-16 rounded-[2px] overflow-hidden border border-[#CFCFCB]"
                                        >
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img
                                            src={img.publicUrl}
                                            alt={img.caption}
                                            className="size-full object-cover"
                                          />
                                        </a>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>

            {/* Mobile stacked compare cards (390px friendly) */}
            <div className="md:hidden space-y-4">
              {bids.map((bid) => {
                const isActionable =
                  canDecide &&
                  (bid.status === "submitted" || bid.status === "shortlisted");
                const canAwardThis =
                  isActionable && bid.availabilityOnDate === "free";

                return (
                  <Card key={bid.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-sans text-base font-semibold text-midnight">
                            {bid.photographerName}
                          </span>
                          <Chip
                            variant={bidStatusChipVariant(bid.status)}
                            size="sm"
                          >
                            {formatBidStatusLabel(bid.status)}
                          </Chip>
                        </div>
                        {bid.photographerVerified && (
                          <span className="font-sans text-xs font-medium text-verified block">
                            Verified
                          </span>
                        )}
                      </div>
                      <span className="font-sans text-base font-semibold text-midnight tabular-nums">
                        {formatPkr(bid.price)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 border-y border-[#CFCFCB] py-2.5 text-xs font-sans">
                      <div>
                        <span className="text-slate block">Rating</span>
                        <span className="text-midnight font-medium tabular-nums">
                          {bid.rating !== null
                            ? `${bid.rating.toFixed(1)} (${bid.reviewCount})`
                            : "New"}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate block">Replies in</span>
                        <span className="text-midnight font-medium">
                          {bid.responseTimeLabel}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate block">On the date</span>
                        <AvailabilityLabel status={bid.availabilityOnDate} />
                      </div>
                    </div>

                    {bid.message && (
                      <p className="font-sans text-sm text-midnight/90 leading-relaxed">
                        {bid.message}
                      </p>
                    )}

                    {isActionable && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={!canAwardThis}
                          onClick={() => setAwardTarget(bid)}
                        >
                          Award
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={busyBidId === bid.id}
                          onClick={() => handleToggleShortlist(bid)}
                        >
                          {bid.status === "shortlisted"
                            ? "Shortlisted"
                            : "Shortlist"}
                        </Button>
                        <Button
                          type="button"
                          variant="quiet"
                          size="sm"
                          onClick={() => {
                            setMessageTarget(bid);
                            setMessageBody("");
                          }}
                        >
                          Message
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Award Confirmation Dialog */}
      <Dialog
        open={Boolean(awardTarget)}
        onOpenChange={(open) => {
          if (!open) setAwardTarget(null);
        }}
      >
        <DialogContent onClose={() => setAwardTarget(null)}>
          {awardTarget && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>Award gig to {awardTarget.photographerName}</DialogTitle>
                <DialogDescription>
                  This creates a confirmed booking for {gig.eventDateLabel} in{" "}
                  {gig.city}, marks all other bids as not selected, and notifies
                  every photographer who bid.
                </DialogDescription>
              </DialogHeader>

              <div className="border-y border-[#CFCFCB] py-4 space-y-2 text-sm font-sans">
                <div className="flex justify-between">
                  <span className="text-slate">Photographer</span>
                  <span className="font-medium text-midnight">
                    {awardTarget.photographerName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate">Agreed bid price</span>
                  <span className="font-semibold text-midnight tabular-nums">
                    {formatPkr(awardTarget.price)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate">25% mock deposit</span>
                  <span className="font-medium text-midnight tabular-nums">
                    {formatPkr(calculateDepositAmount(awardTarget.price))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate">Event date</span>
                  <span className="text-midnight tabular-nums">
                    {gig.eventDateLabel}
                  </span>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setAwardTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  loading={awarding}
                  onClick={handleConfirmAward}
                >
                  Confirm award & create booking
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Message Bidder Dialog */}
      <Dialog
        open={Boolean(messageTarget)}
        onOpenChange={(open) => {
          if (!open) setMessageTarget(null);
        }}
      >
        <DialogContent onClose={() => setMessageTarget(null)}>
          {messageTarget && (
            <form onSubmit={handleSendMessage} className="space-y-4">
              <DialogHeader>
                <DialogTitle>
                  Message {messageTarget.photographerName}
                </DialogTitle>
                <DialogDescription>
                  Ask a clarifying question about their bid for &ldquo;{gig.title}&rdquo;.
                  They will receive an email and in-app notification.
                </DialogDescription>
              </DialogHeader>

              <div>
                <Label htmlFor="message-bidder-body">Your message</Label>
                <Textarea
                  id="message-bidder-body"
                  rows={4}
                  required
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  placeholder="Ask about deliverables, travel timing, or equipment."
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setMessageTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={sendingMessage}
                >
                  Send message
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
