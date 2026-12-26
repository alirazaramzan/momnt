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
import type { AdminBookingDetail } from "@/lib/admin/bookings";
import { cancelAdminBookingAction } from "@/app/(admin)/admin/bookings/actions";
import {
  COMMITTED_BOOKING_STATUSES,
  bookingStatusChipVariant,
  formatBookingStatusLabel,
} from "@/lib/booking/transitions";
import { MAX_CANCELLATION_REASON_LENGTH } from "@/lib/validators/booking";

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

function gigStatusChip(status: "open" | "closed" | "awarded" | "expired"): {
  label: string;
  variant: "verified" | "brass-outline" | "neutral";
} {
  switch (status) {
    case "open":
      return { label: "Open", variant: "brass-outline" };
    case "awarded":
      return { label: "Awarded", variant: "verified" };
    case "closed":
      return { label: "Closed", variant: "neutral" };
    case "expired":
      return { label: "Expired", variant: "neutral" };
  }
}

export function AdminBookingDetailClient({
  detail,
}: {
  detail: AdminBookingDetail;
}) {
  const router = useRouter();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [isCancelling, startCancelling] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const statusVariant = bookingStatusChipVariant(detail.status);
  const statusLabel = formatBookingStatusLabel(detail.status);
  const willReleaseDate = COMMITTED_BOOKING_STATUSES.includes(detail.status);

  const closeCancelDialog = () => {
    if (isCancelling) return;
    setCancelOpen(false);
    setReason("");
    setReasonError(null);
  };

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError("Enter a cancellation reason.");
      return;
    }
    if (trimmed.length > MAX_CANCELLATION_REASON_LENGTH) {
      setReasonError(
        `Use ${MAX_CANCELLATION_REASON_LENGTH} characters or fewer.`
      );
      return;
    }

    setReasonError(null);
    startCancelling(async () => {
      const result = await cancelAdminBookingAction({
        bookingId: detail.id,
        cancellationReason: trimmed,
      });

      if (result.ok) {
        setCancelOpen(false);
        setReason("");
        setToast({
          variant: "verified",
          title: "Booking cancelled",
          description: result.availabilityReleased
            ? "Calendar date released and both parties notified."
            : "Booking cancelled and both parties notified.",
        });
        router.refresh();
      } else {
        setReasonError(result.fieldErrors?.cancellationReason ?? result.error);
        setToast({
          variant: "alert",
          title: "Cancellation failed",
          description: result.error,
        });
      }
    });
  };

  const remainingChars = MAX_CANCELLATION_REASON_LENGTH - reason.length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <SectionHeader
          title={detail.eventType}
          lede={[
            detail.eventDateLabel,
            detail.location,
            `Created ${formatDateTime(detail.createdAt)}`,
          ].join(" · ")}
        />

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Chip variant={statusVariant} dot>
            {statusLabel}
          </Chip>
          {detail.sourceGigId && (
            <Chip variant="neutral" size="sm">
              From gig
            </Chip>
          )}
          {detail.canCancel && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setCancelOpen(true)}
            >
              Cancel booking
            </Button>
          )}
        </div>
      </div>

      {/* Cancellation audit banner */}
      {detail.status === "cancelled" && (
        <div className="border border-alert/50 bg-alert/5 rounded-[2px] p-4 space-y-1 text-xs font-sans text-midnight tabular-nums">
          <p className="font-semibold text-alert">Booking cancelled</p>
          {detail.cancellationReason && (
            <p>Reason: {detail.cancellationReason}</p>
          )}
          <p className="text-slate">
            Cancelled by{" "}
            <strong className="text-midnight">
              {detail.cancelledByName ?? "Unknown"}
              {detail.cancelledByRole === "admin" ? " (Admin)" : ""}
            </strong>
            {detail.cancelledAt ? ` on ${formatDateTime(detail.cancelledAt)}` : ""}
          </p>
        </div>
      )}

      {/* Booking fields */}
      <Card className="p-6 space-y-4">
        <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
          Booking details
        </h2>

        <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Booking ID</dt>
            <dd className="sm:col-span-2 text-midnight font-mono text-xs break-all">
              {detail.id}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Status</dt>
            <dd className="sm:col-span-2">
              <Chip variant={statusVariant} dot size="sm">
                {statusLabel}
              </Chip>
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Client</dt>
            <dd className="sm:col-span-2 text-midnight font-medium space-y-0.5">
              <div>
                {detail.client.id ? (
                  <Link
                    href={`/admin/users/${detail.client.id}`}
                    className="underline underline-offset-4 hover:text-midnight/80"
                  >
                    {detail.client.name}
                  </Link>
                ) : (
                  detail.client.name
                )}
                {detail.client.businessName &&
                detail.client.businessName !== detail.client.name
                  ? ` (${detail.client.businessName})`
                  : ""}
              </div>
              {(detail.client.city || detail.client.phone) && (
                <p className="text-xs text-slate font-normal tabular-nums">
                  {[detail.client.city, detail.client.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Photographer</dt>
            <dd className="sm:col-span-2 text-midnight font-medium space-y-0.5">
              <div>
                {detail.photographer.id ? (
                  <Link
                    href={`/admin/users/${detail.photographer.id}`}
                    className="underline underline-offset-4 hover:text-midnight/80"
                  >
                    {detail.photographer.name}
                  </Link>
                ) : (
                  detail.photographer.name
                )}
              </div>
              {(detail.photographer.city || detail.photographer.phone) && (
                <p className="text-xs text-slate font-normal tabular-nums">
                  {[detail.photographer.city, detail.photographer.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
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
            <dt className="text-slate">Event date</dt>
            <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
              {detail.eventDateLabel}
              {detail.startTimeLabel ? ` · ${detail.startTimeLabel}` : ""}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Location</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.location}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Duration</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {detail.durationHours !== null
                ? `${detail.durationHours} ${detail.durationHours === 1 ? "hour" : "hours"}`
                : "Not specified"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Guests</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {detail.guests !== null
                ? new Intl.NumberFormat("en-PK").format(detail.guests)
                : "Not specified"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">
              {detail.amountKind === "package" ? "Package price" : "Budget"}
            </dt>
            <dd className="sm:col-span-2 text-midnight font-semibold tabular-nums">
              {detail.amountKind === "package"
                ? formatPkr(detail.displayAmountPkr)
                : detail.amountKind === "budget"
                ? `${formatPkr(detail.displayAmountPkr)} (budget)`
                : "Not set"}
            </dd>
          </div>
          {detail.amountKind === "package" && detail.budget !== null && (
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Client budget</dt>
              <dd className="sm:col-span-2 text-midnight tabular-nums">
                {formatPkr(detail.budget)}
              </dd>
            </div>
          )}
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Deposit (25% mock)</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {formatPkr(detail.depositAmount)}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Requirements</dt>
            <dd className="sm:col-span-2 text-midnight whitespace-pre-line leading-relaxed">
              {detail.requirements ?? "No requirements provided"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Created</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {formatDateTime(detail.createdAt)}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Last updated</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {formatDateTime(detail.updatedAt)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* Counter-proposal details (if present) */}
      {(detail.proposedDate || detail.proposedPackage || detail.proposalNote) && (
        <Card className="p-6 space-y-4">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
            Counter-proposal / photographer note
          </h2>
          <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
            {detail.proposedDateLabel && (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Proposed date</dt>
                <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
                  {detail.proposedDateLabel}
                </dd>
              </div>
            )}
            {detail.proposedPackage && (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Proposed package</dt>
                <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
                  {detail.proposedPackage.name} (
                  {formatPkr(detail.proposedPackage.price)})
                </dd>
              </div>
            )}
            {detail.proposalNote && (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Note</dt>
                <dd className="sm:col-span-2 text-midnight whitespace-pre-line">
                  {detail.proposalNote}
                </dd>
              </div>
            )}
          </dl>
        </Card>
      )}

      {/* Linked package */}
      <Card className="p-6 space-y-4">
        <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
          Package
        </h2>

        {!detail.package ? (
          <p className="font-sans text-sm text-slate">
            No package is linked to this booking.
            {detail.budget !== null
              ? ` Recorded budget: ${formatPkr(detail.budget)}.`
              : ""}
          </p>
        ) : (
          <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Package name</dt>
              <dd className="sm:col-span-2 text-midnight font-medium">
                {detail.package.name}
              </dd>
            </div>
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Price (server)</dt>
              <dd className="sm:col-span-2 text-midnight font-semibold tabular-nums">
                {formatPkr(detail.package.price)}
              </dd>
            </div>
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Coverage</dt>
              <dd className="sm:col-span-2 text-midnight tabular-nums">
                {detail.package.hours} hrs · {detail.package.numPhotographers}{" "}
                {detail.package.numPhotographers === 1
                  ? "photographer"
                  : "photographers"}{" "}
                · {detail.package.editedPhotos} edited photos · Delivery in{" "}
                {detail.package.deliveryTime}
              </dd>
            </div>
            {detail.package.addons.length > 0 && (
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Add-ons</dt>
                <dd className="sm:col-span-2 text-midnight tabular-nums">
                  {detail.package.addons
                    .map((a) => `${a.name} (${formatPkr(a.price)})`)
                    .join(", ")}
                </dd>
              </div>
            )}
          </dl>
        )}
      </Card>

      {/* Source gig (when source_gig_id is set) */}
      {detail.sourceGigId && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
              Source gig
            </h2>
            {detail.sourceGig && (
              <Chip
                variant={gigStatusChip(detail.sourceGig.status).variant}
                dot
                size="sm"
              >
                {gigStatusChip(detail.sourceGig.status).label}
              </Chip>
            )}
          </div>

          {!detail.sourceGig ? (
            <p className="font-sans text-sm text-slate">
              This booking originated from gig{" "}
              <span className="font-mono text-xs">{detail.sourceGigId}</span>,
              which is no longer available.
            </p>
          ) : (
            <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Title</dt>
                <dd className="sm:col-span-2 text-midnight font-medium">
                  {detail.sourceGig.title}
                </dd>
              </div>
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Event</dt>
                <dd className="sm:col-span-2 text-midnight tabular-nums">
                  {detail.sourceGig.eventType} · {detail.sourceGig.city} ·{" "}
                  {detail.sourceGig.eventDateLabel}
                  {detail.sourceGig.hours !== null
                    ? ` · ${detail.sourceGig.hours} hrs`
                    : ""}
                </dd>
              </div>
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Gig budget range</dt>
                <dd className="sm:col-span-2 text-midnight tabular-nums">
                  {detail.sourceGig.budgetMin !== null &&
                  detail.sourceGig.budgetMax !== null
                    ? `${formatPkr(detail.sourceGig.budgetMin)} – ${formatPkr(
                        detail.sourceGig.budgetMax
                      )}`
                    : detail.sourceGig.budgetMax !== null
                    ? `Up to ${formatPkr(detail.sourceGig.budgetMax)}`
                    : detail.sourceGig.budgetMin !== null
                    ? `From ${formatPkr(detail.sourceGig.budgetMin)}`
                    : "Not set"}
                </dd>
              </div>
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Bids</dt>
                <dd className="sm:col-span-2 text-midnight tabular-nums">
                  {detail.sourceGig.bidCount}{" "}
                  {detail.sourceGig.bidCount === 1 ? "bid" : "bids"}
                  {detail.sourceGig.awardedBidPrice !== null
                    ? ` · Awarded at ${formatPkr(detail.sourceGig.awardedBidPrice)}`
                    : ""}
                </dd>
              </div>
              {detail.sourceGig.awardedBidMessage && (
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Awarded bid note</dt>
                  <dd className="sm:col-span-2 text-midnight whitespace-pre-line">
                    {detail.sourceGig.awardedBidMessage}
                  </dd>
                </div>
              )}
              <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <dt className="text-slate">Bid deadline</dt>
                <dd className="sm:col-span-2 text-midnight tabular-nums">
                  {formatDateTime(detail.sourceGig.bidDeadline)}
                </dd>
              </div>
              {detail.sourceGig.description && (
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Description</dt>
                  <dd className="sm:col-span-2 text-midnight whitespace-pre-line leading-relaxed">
                    {detail.sourceGig.description}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </Card>
      )}

      {/* Admin cancel confirmation dialog (only when current status allows it) */}
      {detail.canCancel && (
        <Dialog
          open={cancelOpen}
          onOpenChange={(next) =>
            next ? setCancelOpen(true) : closeCancelDialog()
          }
        >
          <DialogContent
            onClose={closeCancelDialog}
            aria-labelledby="admin-cancel-booking-title"
          >
            <form onSubmit={handleConfirmCancel} className="space-y-4" noValidate>
              <DialogHeader>
                <DialogTitle id="admin-cancel-booking-title">
                  Cancel booking
                </DialogTitle>
                <DialogDescription className="text-sm text-slate">
                  Cancel{" "}
                  <strong className="text-midnight">{detail.eventType}</strong>{" "}
                  on{" "}
                  <strong className="text-midnight">
                    {detail.eventDateLabel}
                  </strong>{" "}
                  ({detail.client.name} and {detail.photographer.name}).
                  {willReleaseDate
                    ? " The booked calendar date will be freed and both sides will be notified by email and in-app notification."
                    : " Both sides will be notified by email and in-app notification."}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1.5">
                <Label htmlFor="admin-cancel-reason">Cancellation reason</Label>
                <Textarea
                  id="admin-cancel-reason"
                  value={reason}
                  maxLength={MAX_CANCELLATION_REASON_LENGTH}
                  autoFocus
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (reasonError) setReasonError(null);
                  }}
                  placeholder="Explain why this booking is being cancelled. Shared with both client and photographer."
                  className="min-h-[96px]"
                  aria-invalid={Boolean(reasonError)}
                  aria-describedby={
                    reasonError ? "admin-cancel-reason-error" : undefined
                  }
                />
                <div className="flex items-center justify-between gap-2">
                  {reasonError ? (
                    <p
                      id="admin-cancel-reason-error"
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
                  onClick={closeCancelDialog}
                  disabled={isCancelling}
                >
                  Keep booking
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  loading={isCancelling}
                  disabled={reason.trim().length === 0}
                >
                  Confirm cancellation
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
