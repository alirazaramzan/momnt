"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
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
  Textarea,
  Toast,
} from "@/components/ui";
import type {
  AdminGigDetail,
  AdminGigReferenceImage,
} from "@/lib/admin/gigs";
import {
  closeAdminGigAction,
  refreshAdminGigReferenceUrlsAction,
} from "@/app/(admin)/admin/gigs/actions";
import {
  bookingStatusChipVariant,
  formatBookingStatusLabel,
} from "@/lib/booking/transitions";
import {
  MAX_GIG_CLOSE_REASON_LENGTH,
  MIN_GIG_CLOSE_REASON_LENGTH,
  adminBidStatusChip,
  adminGigStatusChip,
} from "@/lib/validators/admin-gigs";
import { formatPkrRange } from "@/lib/validators/gigs";

type ToastState = {
  variant: "verified" | "alert";
  title: string;
  description?: string;
} | null;

function formatDateTime(iso: string | null): string {
  if (!iso) return "Not recorded";
  try {
    return new Intl.DateTimeFormat("en-PK", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatPkr(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return "Not set";
  return `PKR ${new Intl.NumberFormat("en-PK").format(amount)}`;
}

export function AdminGigDetailClient({ detail }: { detail: AdminGigDetail }) {
  const router = useRouter();
  const [closeOpen, setCloseOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [isClosing, startClosing] = useTransition();
  const [isRefreshingRefs, startRefreshingRefs] = useTransition();
  const [refreshedRefs, setRefreshedRefs] = useState<{
    items: AdminGigReferenceImage[];
    generatedAt: string;
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const statusChip = adminGigStatusChip(detail.status);
  const referenceImages = refreshedRefs
    ? refreshedRefs.items
    : detail.referenceImages;
  const generatedAt = refreshedRefs
    ? refreshedRefs.generatedAt
    : detail.signedUrlGeneratedAt;

  const pendingBidCount = detail.bids.filter(
    (b) => b.status === "submitted" || b.status === "shortlisted"
  ).length;

  const handleRefreshRefs = () => {
    startRefreshingRefs(async () => {
      const result = await refreshAdminGigReferenceUrlsAction({
        gigId: detail.id,
      });
      if (result.ok) {
        setRefreshedRefs({
          items: result.referenceImages,
          generatedAt: result.generatedAt,
        });
        setToast({
          variant: "verified",
          title: "Reference links refreshed",
          description: `Signed URLs expire in ${result.expiresInSeconds} seconds.`,
        });
      } else {
        setToast({
          variant: "alert",
          title: "Could not refresh links",
          description: result.error,
        });
      }
    });
  };

  const resetCloseDialog = () => {
    if (isClosing) return;
    setCloseOpen(false);
    setReason("");
    setReasonError(null);
  };

  const handleConfirmClose = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < MIN_GIG_CLOSE_REASON_LENGTH) {
      setReasonError(
        `Enter a reason of at least ${MIN_GIG_CLOSE_REASON_LENGTH} characters.`
      );
      return;
    }
    if (trimmed.length > MAX_GIG_CLOSE_REASON_LENGTH) {
      setReasonError(`Use ${MAX_GIG_CLOSE_REASON_LENGTH} characters or fewer.`);
      return;
    }

    setReasonError(null);
    startClosing(async () => {
      const result = await closeAdminGigAction({
        gigId: detail.id,
        reason: trimmed,
      });

      if (result.ok) {
        setCloseOpen(false);
        setReason("");
        setToast({
          variant: "verified",
          title: "Gig closed",
          description:
            result.rejectedBidCount > 0
              ? `Closed gig, rejected ${result.rejectedBidCount} pending ${
                  result.rejectedBidCount === 1 ? "bid" : "bids"
                }, and notified owner and bidders.`
              : "Closed gig and notified the owner.",
        });
        router.refresh();
      } else {
        setReasonError(result.fieldErrors?.reason ?? result.error);
        setToast({
          variant: "alert",
          title: "Could not close gig",
          description: result.error,
        });
      }
    });
  };

  const remainingChars = MAX_GIG_CLOSE_REASON_LENGTH - reason.length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <SectionHeader
          title={detail.title}
          lede={[
            detail.eventType,
            detail.city,
            `Event ${detail.eventDateLabel}`,
          ].join(" · ")}
        />

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Chip variant={statusChip.variant} dot>
            {statusChip.label}
          </Chip>
          {detail.canClose && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setCloseOpen(true)}
            >
              Close gig
            </Button>
          )}
        </div>
      </div>

      {/* Gig details & description */}
      <Card className="p-6 space-y-4">
        <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
          Gig details
        </h2>

        <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Poster</dt>
            <dd className="sm:col-span-2 text-midnight font-medium space-y-0.5">
              <div>
                {detail.poster.id ? (
                  <Link
                    href={`/admin/users/${detail.poster.id}`}
                    className="underline underline-offset-4 hover:text-midnight/80"
                  >
                    {detail.poster.name}
                  </Link>
                ) : (
                  detail.poster.name
                )}
                {detail.poster.businessName &&
                detail.poster.businessName !== detail.poster.name
                  ? ` (${detail.poster.businessName})`
                  : ""}
              </div>
              {(detail.poster.city || detail.poster.phone) && (
                <p className="text-xs text-slate font-normal tabular-nums">
                  {[detail.poster.city, detail.poster.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Status</dt>
            <dd className="sm:col-span-2 flex flex-wrap items-center gap-2">
              <Chip variant={statusChip.variant} dot size="sm">
                {statusChip.label}
              </Chip>
              {detail.status === "expired" && detail.storedStatus === "open" && (
                <span className="text-xs text-slate">
                  Deadline passed
                </span>
              )}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Event type</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.eventType}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">City</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.city}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Event date</dt>
            <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
              {detail.eventDateLabel}
              {detail.hours !== null ? ` · ${detail.hours} hrs` : ""}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Budget range</dt>
            <dd className="sm:col-span-2 text-midnight font-semibold tabular-nums">
              {formatPkrRange(detail.budgetMin, detail.budgetMax)}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Bid deadline</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {formatDateTime(detail.bidDeadline)}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Description</dt>
            <dd className="sm:col-span-2 text-midnight whitespace-pre-line leading-relaxed">
              {detail.description ?? "No description provided"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Posted</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {formatDateTime(detail.createdAt)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* Linked booking (if awarded) */}
      {detail.linkedBooking && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
                Linked booking
              </h2>
              <Chip
                variant={bookingStatusChipVariant(detail.linkedBooking.status)}
                dot
                size="sm"
              >
                {formatBookingStatusLabel(detail.linkedBooking.status)}
              </Chip>
            </div>
            <Link
              href={`/admin/bookings/${detail.linkedBooking.id}`}
              tabIndex={-1}
            >
              <Button variant="secondary" size="sm">
                Open booking
              </Button>
            </Link>
          </div>

          <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Photographer</dt>
              <dd className="sm:col-span-2 text-midnight font-medium">
                {detail.linkedBooking.photographerId ? (
                  <Link
                    href={`/admin/users/${detail.linkedBooking.photographerId}`}
                    className="underline underline-offset-4"
                  >
                    {detail.linkedBooking.photographerName}
                  </Link>
                ) : (
                  detail.linkedBooking.photographerName
                )}
              </dd>
            </div>
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Event</dt>
              <dd className="sm:col-span-2 text-midnight tabular-nums">
                {detail.linkedBooking.eventType} ·{" "}
                {detail.linkedBooking.eventDateLabel} ·{" "}
                {detail.linkedBooking.location}
              </dd>
            </div>
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Agreed amount</dt>
              <dd className="sm:col-span-2 text-midnight font-semibold tabular-nums">
                {formatPkr(detail.linkedBooking.price)}
                {detail.linkedBooking.depositAmount !== null
                  ? ` · Deposit: ${formatPkr(detail.linkedBooking.depositAmount)}`
                  : ""}
              </dd>
            </div>
          </dl>
        </Card>
      )}

      {/* Reference images (short-lived signed URLs) */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight tabular-nums">
              Reference images ({referenceImages.length})
            </h2>
            {referenceImages.length > 0 && (
              <p className="font-sans text-xs text-slate tabular-nums">
                Private bucket links expire {detail.signedUrlExpiresInSeconds}s
                after generation (generated {formatDateTime(generatedAt)}).
              </p>
            )}
          </div>
          {referenceImages.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={isRefreshingRefs}
              onClick={handleRefreshRefs}
            >
              Refresh signed URLs
            </Button>
          )}
        </div>

        {referenceImages.length === 0 ? (
          <p className="font-sans text-sm text-slate">
            No reference images were attached to this gig.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {referenceImages.map((img, idx) => (
              <figure
                key={img.path}
                className="border border-[#CFCFCB] rounded-[2px] overflow-hidden bg-chalk"
              >
                {img.signedUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img.signedUrl}
                    alt={`Gig reference image ${idx + 1}: ${img.name}`}
                    className="w-full h-48 object-cover"
                  />
                ) : (
                  <div className="h-48 flex items-center justify-center text-xs font-sans text-slate">
                    Signed URL unavailable
                  </div>
                )}
                <figcaption className="px-3 py-2 font-sans text-xs text-slate border-t border-[#CFCFCB] flex items-center justify-between gap-2">
                  <span className="truncate">{img.name}</span>
                  {img.signedUrl && (
                    <a
                      href={img.signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-midnight underline underline-offset-4 shrink-0"
                    >
                      Open
                    </a>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </Card>

      {/* All bids */}
      <Card className="p-6 space-y-4">
        <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight tabular-nums">
          Bids ({detail.bids.length})
        </h2>

        {detail.bids.length === 0 ? (
          <p className="font-sans text-sm text-slate">
            No photographers have placed bids on this gig.
          </p>
        ) : (
          <div className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB]">
            {detail.bids.map((bid) => {
              const chip = adminBidStatusChip(bid.status);
              return (
                <div key={bid.id} className="py-4 space-y-3 text-sm font-sans">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {bid.photographerId ? (
                          <Link
                            href={`/admin/users/${bid.photographerId}`}
                            className="font-medium text-midnight underline underline-offset-4"
                          >
                            {bid.photographerName}
                          </Link>
                        ) : (
                          <span className="font-medium text-midnight">
                            {bid.photographerName}
                          </span>
                        )}
                        <Chip variant={chip.variant} dot size="sm">
                          {chip.label}
                        </Chip>
                      </div>
                      <p className="text-xs text-slate tabular-nums">
                        {[
                          bid.photographerCity,
                          bid.packageName
                            ? `Package: ${bid.packageName} (${formatPkr(
                                bid.packagePrice
                              )})`
                            : null,
                          `Submitted ${formatDateTime(bid.createdAt)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {bid.message && (
                        <p className="text-xs text-midnight whitespace-pre-line pt-1 max-w-2xl">
                          {bid.message}
                        </p>
                      )}
                    </div>
                    <span className="font-semibold text-midnight tabular-nums shrink-0">
                      {formatPkr(bid.price)}
                    </span>
                  </div>

                  {bid.portfolioSamples.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
                      {bid.portfolioSamples.map((sample, idx) => (
                        <div
                          key={sample.id}
                          className="border border-[#CFCFCB] rounded-[2px] overflow-hidden"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={sample.publicUrl}
                            alt={sample.caption || `Bid sample ${idx + 1}`}
                            className="w-full h-20 object-cover"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Moderation note when not closable */}
      {!detail.canClose && (
        <Card className="p-6 space-y-1.5">
          <h2 className="font-sans text-base font-semibold text-midnight">
            Moderation status
          </h2>
          <p className="font-sans text-sm text-slate">
            {detail.status === "awarded"
              ? "Awarded gigs cannot be closed. Manage the linked booking directly if cancellation is required."
              : detail.status === "closed"
              ? "This gig is already closed."
              : "This gig has passed its bid deadline and is expired."}
          </p>
        </Card>
      )}

      {/* Close gig confirmation dialog (open gigs only) */}
      {detail.canClose && (
        <Dialog
          open={closeOpen}
          onOpenChange={(next) =>
            next ? setCloseOpen(true) : resetCloseDialog()
          }
        >
          <DialogContent
            onClose={resetCloseDialog}
            aria-labelledby="admin-close-gig-title"
          >
            <form onSubmit={handleConfirmClose} className="space-y-4" noValidate>
              <DialogHeader>
                <DialogTitle id="admin-close-gig-title">
                  Close open gig
                </DialogTitle>
                <DialogDescription className="text-sm text-slate">
                  Close{" "}
                  <strong className="text-midnight">{detail.title}</strong> as
                  fake or abusive. The gig will stay on record as{" "}
                  <strong className="text-midnight">Closed</strong> (never
                  deleted)
                  {pendingBidCount > 0
                    ? `, ${pendingBidCount} pending ${
                        pendingBidCount === 1 ? "bid" : "bids"
                      } will be marked rejected, and both the poster and affected bidders will be notified with your reason.`
                    : ", and the poster will be notified with your reason."}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1.5">
                <Label htmlFor="admin-close-gig-reason">
                  Moderation reason
                </Label>
                <Textarea
                  id="admin-close-gig-reason"
                  value={reason}
                  maxLength={MAX_GIG_CLOSE_REASON_LENGTH}
                  autoFocus
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (reasonError) setReasonError(null);
                  }}
                  placeholder="Describe why this gig is being closed (e.g. spam listing, abusive content, or fake brief)."
                  className="min-h-[96px]"
                  aria-invalid={Boolean(reasonError)}
                  aria-describedby={
                    reasonError ? "admin-close-gig-reason-error" : undefined
                  }
                />
                <div className="flex items-center justify-between gap-2">
                  {reasonError ? (
                    <p
                      id="admin-close-gig-reason-error"
                      role="alert"
                      className="text-xs text-alert font-medium font-sans"
                    >
                      {reasonError}
                    </p>
                  ) : (
                    <span />
                  )}
                  <span className="font-sans text-[11px] text-slate tabular-nums">
                    {Math.max(0, remainingChars)} characters left
                  </span>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={resetCloseDialog}
                  disabled={isClosing}
                >
                  Keep gig open
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  loading={isClosing}
                  disabled={reason.trim().length < MIN_GIG_CLOSE_REASON_LENGTH}
                >
                  Close gig
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <div
        className="fixed bottom-20 md:bottom-6 right-6 left-6 sm:left-auto z-50 flex justify-end"
        aria-live="polite"
      >
        {toast && (
          <Toast
            variant={toast.variant}
            title={toast.title}
            description={toast.description}
            onClose={() => setToast(null)}
          />
        )}
      </div>
    </div>
  );
}
