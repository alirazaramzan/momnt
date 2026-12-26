"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import {
  Avatar,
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
  Toast,
} from "@/components/ui";
import type { AdminUserDetail } from "@/lib/admin/users";
import { deleteAdminUserAction } from "@/app/(admin)/admin/users/actions";
import type { DbBookingStatus } from "@/lib/booking/transitions";
import { initials } from "@/lib/profiles/display";
import {
  roleLabel,
  verificationChipMeta,
} from "@/lib/validators/admin-users";
import { DELETE_CONFIRMATION } from "@/lib/validators/profile";

type ToastState = {
  variant: "verified" | "alert";
  title: string;
  description?: string;
} | null;

function formatDate(iso: string | null): string {
  if (!iso) return "Not recorded";
  try {
    return new Intl.DateTimeFormat("en-PK", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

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

function bookingStatusChip(status: DbBookingStatus): {
  label: string;
  variant: "verified" | "brass-outline" | "alert" | "neutral";
} {
  switch (status) {
    case "requested":
      return { label: "Requested", variant: "brass-outline" };
    case "accepted":
      return { label: "Accepted", variant: "brass-outline" };
    case "deposit_paid":
      return { label: "Deposit paid", variant: "verified" };
    case "shoot_done":
      return { label: "Shoot done", variant: "neutral" };
    case "delivered":
      return { label: "Delivered", variant: "verified" };
    case "completed":
      return { label: "Completed", variant: "verified" };
    case "rejected":
      return { label: "Rejected", variant: "alert" };
    case "cancelled":
      return { label: "Cancelled", variant: "alert" };
  }
}

function gigStatusChip(status: "open" | "closed" | "awarded" | "expired"): {
  label: string;
  variant: "verified" | "brass-outline" | "alert" | "neutral";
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

function bidStatusChip(
  status: "submitted" | "shortlisted" | "awarded" | "rejected"
): {
  label: string;
  variant: "verified" | "brass-outline" | "alert" | "neutral";
} {
  switch (status) {
    case "submitted":
      return { label: "Submitted", variant: "brass-outline" };
    case "shortlisted":
      return { label: "Shortlisted", variant: "brass-outline" };
    case "awarded":
      return { label: "Awarded", variant: "verified" };
    case "rejected":
      return { label: "Rejected", variant: "alert" };
  }
}

export function AdminUserDetailClient({ detail }: { detail: AdminUserDetail }) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [isDeleting, startDeleting] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const verificationChip = verificationChipMeta(
    detail.verificationStatus,
    detail.verificationDecision
  );

  const closeDeleteDialog = () => {
    if (isDeleting) return;
    setDeleteOpen(false);
    setConfirmation("");
    setDeleteError(null);
  };

  const handleConfirmDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmation !== DELETE_CONFIRMATION) return;
    setDeleteError(null);

    startDeleting(async () => {
      const result = await deleteAdminUserAction({
        userId: detail.id,
        confirmation,
      });

      if (result.ok) {
        setDeleteOpen(false);
        router.push("/admin/users?deleted=1");
        router.refresh();
      } else {
        setDeleteError(result.error);
        setToast({
          variant: "alert",
          title: "Account could not be deleted",
          description: result.error,
        });
      }
    });
  };

  const isPhotographer =
    detail.role === "photographer" || detail.photographerProfile !== null;
  const showGigsSection =
    detail.role === "client" ||
    detail.role === "agency" ||
    detail.gigs.length > 0;
  const showBidsSection = isPhotographer || detail.bids.length > 0;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          <Avatar
            size="lg"
            src={detail.avatarUrl ?? undefined}
            alt={`Avatar for ${detail.displayName}`}
            fallback={initials(detail.displayName)}
          />
          <SectionHeader
            title={detail.displayName}
            lede={[
              roleLabel(detail.role),
              detail.city ?? "City not set",
              `Joined ${formatDate(detail.createdAt)}`,
            ].join(" · ")}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Chip variant="neutral" size="sm">
            {roleLabel(detail.role)}
          </Chip>
          {verificationChip && (
            <Chip variant={verificationChip.variant} dot>
              {verificationChip.label}
            </Chip>
          )}
          {detail.latestVerificationRequestId && (
            <Link
              href={`/admin/verification/${detail.latestVerificationRequestId}`}
              tabIndex={-1}
            >
              <Button variant="secondary" size="sm">
                Open verification request
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Account profile */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
            Account profile
          </h2>
          {detail.role === "photographer" &&
            detail.verificationStatus === "verified" && (
              <Link
                href={`/photographers/${detail.id}`}
                className="font-sans text-xs text-slate hover:text-midnight underline underline-offset-4"
              >
                View public profile
              </Link>
            )}
        </div>

        <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Full name</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.fullName ?? "Not provided"}
            </dd>
          </div>
          {(detail.role === "agency" || detail.businessName) && (
            <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <dt className="text-slate">Business name</dt>
              <dd className="sm:col-span-2 text-midnight font-medium">
                {detail.businessName ?? "Not provided"}
              </dd>
            </div>
          )}
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Email</dt>
            <dd className="sm:col-span-2 text-midnight font-medium break-all">
              {detail.email ?? "Not available"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Phone</dt>
            <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
              {detail.phone ?? "Not provided"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">City</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.city ?? "Not provided"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Role</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {roleLabel(detail.role)}
              {detail.isSelf ? " (your account)" : ""}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Verification</dt>
            <dd className="sm:col-span-2 flex flex-wrap items-center gap-3">
              {verificationChip ? (
                <Chip variant={verificationChip.variant} dot>
                  {verificationChip.label}
                </Chip>
              ) : (
                <span className="text-slate">
                  {detail.role === "photographer" || detail.role === "vendor"
                    ? "Not submitted"
                    : "Not applicable"}
                </span>
              )}
              {detail.latestVerificationRequestId && (
                <Link
                  href={`/admin/verification/${detail.latestVerificationRequestId}`}
                  className="font-sans text-xs text-midnight underline underline-offset-4"
                >
                  Review latest request
                </Link>
              )}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Joined</dt>
            <dd className="sm:col-span-2 text-midnight tabular-nums">
              {formatDateTime(detail.createdAt)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* Verification request history */}
      {(detail.verificationRequests.length > 0 ||
        detail.role === "photographer" ||
        detail.role === "vendor") && (
        <Card className="p-6 space-y-4">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
            Verification requests ({detail.verificationRequests.length})
          </h2>

          {detail.verificationRequests.length === 0 ? (
            <p className="font-sans text-sm text-slate">
              No verification requests submitted yet.
            </p>
          ) : (
            <div className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB]">
              {detail.verificationRequests.map((req) => {
                const chip = verificationChipMeta(req.status, req.decision);
                return (
                  <div
                    key={req.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm font-sans"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {chip && (
                          <Chip variant={chip.variant} dot size="sm">
                            {chip.label}
                          </Chip>
                        )}
                        <span className="text-xs text-slate tabular-nums">
                          Submitted {formatDateTime(req.createdAt)}
                        </span>
                      </div>
                      {req.adminNote && (
                        <p className="text-xs text-midnight">
                          Reviewer note: {req.adminNote}
                        </p>
                      )}
                      {req.reviewedAt && (
                        <p className="text-xs text-slate tabular-nums">
                          Reviewed by {req.reviewerName ?? "Admin"} on{" "}
                          {formatDateTime(req.reviewedAt)}
                        </p>
                      )}
                    </div>
                    <Link
                      href={`/admin/verification/${req.id}`}
                      className="shrink-0"
                      tabIndex={-1}
                    >
                      <Button variant="secondary" size="sm">
                        Open request
                      </Button>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Photographer profile, packages, and portfolio */}
      {isPhotographer && (
        <>
          <Card className="p-6 space-y-4">
            <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
              Photographer profile
            </h2>

            {!detail.photographerProfile ? (
              <p className="font-sans text-sm text-slate">
                This photographer has not completed their photographer profile
                yet.
              </p>
            ) : (
              <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Bio</dt>
                  <dd className="sm:col-span-2 text-midnight leading-relaxed">
                    {detail.photographerProfile.bio ?? "No bio added"}
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Experience</dt>
                  <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
                    {detail.photographerProfile.yearsExperience !== null
                      ? `${detail.photographerProfile.yearsExperience} years`
                      : "Not provided"}
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Videography</dt>
                  <dd className="sm:col-span-2 text-midnight font-medium">
                    {detail.photographerProfile.isVideographer ? "Yes" : "No"}
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Specialisations</dt>
                  <dd className="sm:col-span-2 text-midnight">
                    {detail.photographerProfile.specializations.length > 0
                      ? detail.photographerProfile.specializations.join(", ")
                      : "None selected"}
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Styles</dt>
                  <dd className="sm:col-span-2 text-midnight">
                    {detail.photographerProfile.styles.length > 0
                      ? detail.photographerProfile.styles.join(", ")
                      : "None selected"}
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <dt className="text-slate">Social links</dt>
                  <dd className="sm:col-span-2 space-y-1">
                    {detail.photographerProfile.socialLinks.instagram ||
                    detail.photographerProfile.socialLinks.facebook ||
                    detail.photographerProfile.socialLinks.website ? (
                      <div className="flex flex-col gap-1">
                        {detail.photographerProfile.socialLinks.instagram && (
                          <a
                            href={
                              detail.photographerProfile.socialLinks.instagram
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-midnight underline underline-offset-4 break-all"
                          >
                            Instagram:{" "}
                            {detail.photographerProfile.socialLinks.instagram}
                          </a>
                        )}
                        {detail.photographerProfile.socialLinks.facebook && (
                          <a
                            href={
                              detail.photographerProfile.socialLinks.facebook
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-midnight underline underline-offset-4 break-all"
                          >
                            Facebook:{" "}
                            {detail.photographerProfile.socialLinks.facebook}
                          </a>
                        )}
                        {detail.photographerProfile.socialLinks.website && (
                          <a
                            href={
                              detail.photographerProfile.socialLinks.website
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-midnight underline underline-offset-4 break-all"
                          >
                            Website:{" "}
                            {detail.photographerProfile.socialLinks.website}
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate">None added</span>
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </Card>

          {/* Packages */}
          <Card className="p-6 space-y-4">
            <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight tabular-nums">
              Packages ({detail.photographerProfile?.packages.length ?? 0})
            </h2>

            {!detail.photographerProfile ||
            detail.photographerProfile.packages.length === 0 ? (
              <p className="font-sans text-sm text-slate">
                No packages published yet.
              </p>
            ) : (
              <div className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB]">
                {detail.photographerProfile.packages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm font-sans"
                  >
                    <div className="space-y-1">
                      <p className="font-medium text-midnight">{pkg.name}</p>
                      <p className="text-xs text-slate tabular-nums">
                        {pkg.hours} hrs · {pkg.numPhotographers}{" "}
                        {pkg.numPhotographers === 1
                          ? "photographer"
                          : "photographers"}{" "}
                        · {pkg.editedPhotos} edited photos · Delivery in{" "}
                        {pkg.deliveryTime}
                      </p>
                      {pkg.addons.length > 0 && (
                        <p className="text-xs text-slate tabular-nums">
                          Add-ons:{" "}
                          {pkg.addons
                            .map((a) => `${a.name} (${formatPkr(a.price)})`)
                            .join(", ")}
                        </p>
                      )}
                    </div>
                    <span className="font-semibold text-midnight tabular-nums shrink-0">
                      {formatPkr(pkg.price)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Portfolio */}
          <Card className="p-6 space-y-4">
            <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight tabular-nums">
              Portfolio ({detail.photographerProfile?.portfolio.length ?? 0})
            </h2>

            {!detail.photographerProfile ||
            detail.photographerProfile.portfolio.length === 0 ? (
              <p className="font-sans text-sm text-slate">
                No portfolio images uploaded yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {detail.photographerProfile.portfolio.map((img, idx) => (
                  <figure
                    key={img.id}
                    className="border border-[#CFCFCB] rounded-[2px] overflow-hidden bg-chalk"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.publicUrl}
                      alt={img.caption || `Portfolio image ${idx + 1}`}
                      className="w-full h-48 object-cover"
                    />
                    <figcaption className="px-3 py-2 font-sans text-xs text-slate border-t border-[#CFCFCB]">
                      {img.caption || `Frame ${idx + 1}`}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {/* Bookings */}
      <Card className="p-6 space-y-4">
        <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight tabular-nums">
          Bookings ({detail.bookings.length})
        </h2>

        {detail.bookings.length === 0 ? (
          <p className="font-sans text-sm text-slate">
            No bookings recorded for this account.
          </p>
        ) : (
          <div className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB]">
            {detail.bookings.map((bk) => {
              const statusMeta = bookingStatusChip(bk.status);
              return (
                <div
                  key={bk.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-sm font-sans"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-midnight">
                        {bk.eventType}
                      </span>
                      <Chip variant={statusMeta.variant} dot size="sm">
                        {statusMeta.label}
                      </Chip>
                      <Chip variant="neutral" size="sm">
                        As {bk.roleInBooking}
                      </Chip>
                    </div>
                    <p className="text-xs text-slate tabular-nums">
                      {formatDate(bk.eventDate)} · {bk.location} ·{" "}
                      {bk.roleInBooking === "client"
                        ? "Photographer"
                        : "Client"}
                      : {bk.counterpartyName}
                      {bk.packageName ? ` · ${bk.packageName}` : ""}
                    </p>
                    {bk.cancellationReason && (
                      <p className="text-xs text-alert">
                        Cancellation reason: {bk.cancellationReason}
                      </p>
                    )}
                  </div>
                  <div className="text-left sm:text-right shrink-0 tabular-nums">
                    <p className="font-medium text-midnight">
                      {formatPkr(bk.price)}
                    </p>
                    {bk.depositAmount !== null && (
                      <p className="text-xs text-slate">
                        Deposit: {formatPkr(bk.depositAmount)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Gigs (posted by client/agency) */}
      {showGigsSection && (
        <Card className="p-6 space-y-4">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight tabular-nums">
            Posted gigs ({detail.gigs.length})
          </h2>

          {detail.gigs.length === 0 ? (
            <p className="font-sans text-sm text-slate">
              No gigs posted by this account.
            </p>
          ) : (
            <div className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB]">
              {detail.gigs.map((gig) => {
                const statusMeta = gigStatusChip(gig.status);
                const budgetLabel =
                  gig.budgetMin !== null && gig.budgetMax !== null
                    ? `${formatPkr(gig.budgetMin)} – ${formatPkr(gig.budgetMax)}`
                    : gig.budgetMax !== null
                    ? `Up to ${formatPkr(gig.budgetMax)}`
                    : gig.budgetMin !== null
                    ? `From ${formatPkr(gig.budgetMin)}`
                    : "Budget not set";

                return (
                  <div
                    key={gig.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-sm font-sans"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-midnight">
                          {gig.title}
                        </span>
                        <Chip variant={statusMeta.variant} dot size="sm">
                          {statusMeta.label}
                        </Chip>
                      </div>
                      <p className="text-xs text-slate tabular-nums">
                        {gig.eventType} · {gig.city} · Event{" "}
                        {formatDate(gig.eventDate)} · Deadline{" "}
                        {formatDate(gig.bidDeadline)}
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0 tabular-nums">
                      <p className="font-medium text-midnight">{budgetLabel}</p>
                      <p className="text-xs text-slate">
                        {gig.bidCount} {gig.bidCount === 1 ? "bid" : "bids"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Bids (placed by photographer) */}
      {showBidsSection && (
        <Card className="p-6 space-y-4">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight tabular-nums">
            Submitted bids ({detail.bids.length})
          </h2>

          {detail.bids.length === 0 ? (
            <p className="font-sans text-sm text-slate">
              No bids submitted by this photographer.
            </p>
          ) : (
            <div className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB]">
              {detail.bids.map((bid) => {
                const statusMeta = bidStatusChip(bid.status);
                return (
                  <div
                    key={bid.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-sm font-sans"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-midnight">
                          {bid.gigTitle}
                        </span>
                        <Chip variant={statusMeta.variant} dot size="sm">
                          {statusMeta.label}
                        </Chip>
                      </div>
                      <p className="text-xs text-slate tabular-nums">
                        {[
                          bid.gigCity,
                          bid.gigEventDate
                            ? `Event ${formatDate(bid.gigEventDate)}`
                            : null,
                          `Bid placed ${formatDate(bid.createdAt)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {bid.message && (
                        <p className="text-xs text-slate line-clamp-2 max-w-2xl">
                          {bid.message}
                        </p>
                      )}
                    </div>
                    <span className="font-semibold text-midnight tabular-nums shrink-0">
                      {formatPkr(bid.price)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Account deletion panel (no suspend/ban — not in schema) */}
      <Card className="p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
            Delete account
          </h2>
          <p className="font-sans text-sm text-slate leading-relaxed">
            Permanently removes this user&apos;s login, profile, photos,
            packages, open gigs, and non-awarded bids. Finished bookings and
            awarded history stay intact for the other party as &ldquo;Deleted
            user&rdquo;.
          </p>
        </div>

        {!detail.canDelete ? (
          <p className="font-sans text-xs text-slate border border-[#CFCFCB] rounded-[2px] px-3 py-2.5">
            {detail.deleteDisabledReason ??
              "This account cannot be deleted from the admin portal."}
          </p>
        ) : detail.deletionBlocker.blocked ? (
          <div className="space-y-3">
            <p
              role="status"
              className="font-sans text-xs text-alert border border-alert/40 bg-alert/5 rounded-[2px] px-3 py-2.5"
            >
              {detail.deletionBlocker.message}
            </p>
            <Button type="button" variant="destructive" size="md" disabled>
              Delete account
            </Button>
          </div>
        ) : (
          <div>
            <Button
              type="button"
              variant="destructive"
              size="md"
              onClick={() => setDeleteOpen(true)}
            >
              Delete account
            </Button>
          </div>
        )}
      </Card>

      {/* Confirmation dialog */}
      <Dialog
        open={deleteOpen}
        onOpenChange={(next) => (next ? setDeleteOpen(true) : closeDeleteDialog())}
      >
        <DialogContent
          onClose={closeDeleteDialog}
          aria-labelledby="admin-delete-user-title"
        >
          <form onSubmit={handleConfirmDelete} noValidate>
            <DialogHeader>
              <DialogTitle id="admin-delete-user-title">
                Delete {detail.displayName}
              </DialogTitle>
              <DialogDescription className="text-sm text-slate">
                You are about to permanently delete{" "}
                <strong className="text-midnight">{detail.displayName}</strong>
                {detail.email ? ` (${detail.email})` : ""}. Their active
                bookings guard will still be verified on the server. This cannot
                be undone.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-1.5">
              <Label htmlFor="admin-delete-confirmation">
                Type {DELETE_CONFIRMATION} to confirm
              </Label>
              <Input
                id="admin-delete-confirmation"
                value={confirmation}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                autoFocus
                onChange={(e) => {
                  setConfirmation(e.target.value);
                  if (deleteError) setDeleteError(null);
                }}
                aria-invalid={Boolean(deleteError)}
                aria-describedby={
                  deleteError ? "admin-delete-confirmation-error" : undefined
                }
                className={
                  deleteError
                    ? "border-alert focus-visible:outline-alert"
                    : undefined
                }
              />
              {deleteError && (
                <p
                  id="admin-delete-confirmation-error"
                  role="alert"
                  className="text-xs text-alert font-medium font-sans leading-tight mt-1"
                >
                  {deleteError}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={closeDeleteDialog}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                loading={isDeleting}
                disabled={confirmation !== DELETE_CONFIRMATION}
              >
                Delete account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
