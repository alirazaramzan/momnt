"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import {
  Button,
  Card,
  Chip,
  Label,
  Textarea,
  Toast,
} from "@/components/ui";
import {
  decideVerificationRequest,
  markVerificationUnderReview,
  refreshVerificationDocumentUrls,
} from "@/lib/verification/admin-actions";
import type {
  AdminVerificationDetail,
  QueueStatusTab,
} from "@/lib/verification/admin-queries";
import type { VerificationDecision } from "@/lib/validators/verification";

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

function categoryChip(category: Exclude<QueueStatusTab, "all">): {
  label: string;
  variant: "verified" | "brass-outline" | "alert" | "neutral";
} {
  switch (category) {
    case "pending":
      return { label: "Pending", variant: "brass-outline" };
    case "under_review":
      return { label: "Under review", variant: "brass-outline" };
    case "more_info_requested":
      return { label: "More info requested", variant: "neutral" };
    case "verified":
      return { label: "Verified", variant: "verified" };
    case "rejected":
      return { label: "Rejected", variant: "alert" };
  }
}

export function AdminReviewClient({
  detail,
}: {
  detail: AdminVerificationDetail;
}) {
  const router = useRouter();
  const [adminNote, setAdminNote] = useState(detail.adminNote ?? "");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);

  const [refreshedDocs, setRefreshedDocs] = useState<{
    cnicFrontSignedUrl: string | null;
    cnicBackSignedUrl: string | null;
    generatedAt: string;
  } | null>(null);

  const [isMutating, startMutating] = useTransition();
  const [isRefreshingUrls, startRefreshingUrls] = useTransition();

  const frontUrl = refreshedDocs
    ? refreshedDocs.cnicFrontSignedUrl
    : detail.documents.cnicFrontSignedUrl;
  const backUrl = refreshedDocs
    ? refreshedDocs.cnicBackSignedUrl
    : detail.documents.cnicBackSignedUrl;
  const generatedAt = refreshedDocs
    ? refreshedDocs.generatedAt
    : detail.documents.generatedAt;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const chip = categoryChip(detail.queueCategory);

  const handleRefreshSignedUrls = () => {
    startRefreshingUrls(async () => {
      const result = await refreshVerificationDocumentUrls({
        requestId: detail.id,
      });
      if (result.ok) {
        setRefreshedDocs({
          cnicFrontSignedUrl: result.cnicFrontSignedUrl,
          cnicBackSignedUrl: result.cnicBackSignedUrl,
          generatedAt: result.generatedAt,
        });
        setToast({
          variant: "verified",
          title: "Document links refreshed",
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

  const handleMarkUnderReview = () => {
    setActionError(null);
    startMutating(async () => {
      const result = await markVerificationUnderReview({
        requestId: detail.id,
      });
      if (result.ok) {
        setToast({
          variant: "verified",
          title: "Marked under review",
          description: "The applicant has been notified that review started.",
        });
        router.refresh();
      } else {
        setActionError(result.error);
      }
    });
  };

  const handleDecision = (decision: VerificationDecision) => {
    setNoteError(null);
    setActionError(null);

    const trimmedNote = adminNote.trim();
    if (
      (decision === "rejected" || decision === "more_info_requested") &&
      trimmedNote.length < 5
    ) {
      setNoteError(
        decision === "rejected"
          ? "Enter a rejection reason (at least 5 characters) before rejecting."
          : "Explain what extra information is required (at least 5 characters)."
      );
      return;
    }

    startMutating(async () => {
      const result = await decideVerificationRequest({
        requestId: detail.id,
        decision,
        adminNote: trimmedNote || null,
      });

      if (result.ok) {
        const title =
          decision === "approved"
            ? "Verification approved"
            : decision === "more_info_requested"
            ? "More info requested"
            : "Verification rejected";
        const deliveryInfo = result.notificationCreated
          ? result.emailMode === "resend"
            ? "Status email sent and notification recorded."
            : "Notification recorded and email logged in server console."
          : "Status updated.";
        setToast({
          variant: "verified",
          title,
          description: deliveryInfo,
        });
        router.refresh();
      } else {
        if (result.fieldErrors?.adminNote) {
          setNoteError(result.fieldErrors.adminNote);
        }
        setActionError(result.error);
        setToast({
          variant: "alert",
          title: "Decision failed",
          description: result.error,
        });
      }
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <SectionHeader
          title={detail.applicant.fullName}
          lede={[
            detail.roleRequested === "vendor" ? "Vendor" : "Photographer",
            detail.applicant.city ?? "City not set",
            `Submitted ${formatDateTime(detail.createdAt)}`,
          ].join(" · ")}
        />
        <div className="flex items-center gap-2.5 shrink-0">
          <Chip variant={chip.variant} dot>
            {chip.label}
          </Chip>
          {detail.status === "pending" && (
            <Button
              variant="secondary"
              size="sm"
              loading={isMutating}
              onClick={handleMarkUnderReview}
            >
              Mark under review
            </Button>
          )}
        </div>
      </div>

      {/* Audit banner if already reviewed */}
      {detail.reviewedAt && (
        <div className="border border-brass rounded-[2px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-sans text-midnight tabular-nums">
          <span>
            Last decision logged by{" "}
            <strong>{detail.reviewerName ?? "Admin"}</strong> on{" "}
            {formatDateTime(detail.reviewedAt)}
          </span>
          {detail.applicant.profileVerificationStatus && (
            <span className="text-slate">
              Profile status: {detail.applicant.profileVerificationStatus}
            </span>
          )}
        </div>
      )}

      {/* CNIC Documents (short-lived signed URLs) */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
              Identity documents (CNIC)
            </h2>
            <p className="font-sans text-xs text-slate tabular-nums">
              Private bucket links expire {detail.documents.expiresInSeconds}s
              after generation (generated {formatDateTime(generatedAt)}).
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={isRefreshingUrls}
            onClick={handleRefreshSignedUrls}
          >
            Refresh signed URLs
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Front */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-sans text-xs font-semibold text-midnight">
                CNIC front
              </span>
              {frontUrl && (
                <a
                  href={frontUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-sans text-xs text-slate hover:text-midnight underline underline-offset-4"
                >
                  Open full size
                </a>
              )}
            </div>
            {frontUrl ? (
              <div className="border border-[#CFCFCB] rounded-[2px] bg-mist/20 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={frontUrl}
                  alt="Applicant CNIC front document"
                  className="w-full h-64 object-contain"
                />
              </div>
            ) : (
              <div className="h-64 border border-[#CFCFCB] rounded-[2px] flex items-center justify-center text-xs font-sans text-slate">
                No front document available
              </div>
            )}
          </div>

          {/* Back */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-sans text-xs font-semibold text-midnight">
                CNIC back
              </span>
              {backUrl && (
                <a
                  href={backUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-sans text-xs text-slate hover:text-midnight underline underline-offset-4"
                >
                  Open full size
                </a>
              )}
            </div>
            {backUrl ? (
              <div className="border border-[#CFCFCB] rounded-[2px] bg-mist/20 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={backUrl}
                  alt="Applicant CNIC back document"
                  className="w-full h-64 object-contain"
                />
              </div>
            ) : (
              <div className="h-64 border border-[#CFCFCB] rounded-[2px] flex items-center justify-center text-xs font-sans text-slate">
                No back document available
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Submitted details + profile metadata */}
      <Card className="p-6 space-y-4">
        <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
          Submitted details
        </h2>

        <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Email</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.applicant.email ?? "Not available"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Phone</dt>
            <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
              {detail.applicant.phone ?? "Not provided"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">City</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.applicant.city ?? "Not provided"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Experience</dt>
            <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
              {detail.applicant.yearsExperience !== null
                ? `${detail.applicant.yearsExperience} years`
                : "Not provided"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Specialisations</dt>
            <dd className="sm:col-span-2 text-midnight font-medium">
              {detail.applicant.specializations.length > 0
                ? detail.applicant.specializations.join(", ")
                : "None selected"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Social links</dt>
            <dd className="sm:col-span-2 space-y-1">
              {detail.applicant.socialLinks.instagram ||
              detail.applicant.socialLinks.facebook ||
              detail.applicant.socialLinks.website ? (
                <div className="flex flex-col gap-1">
                  {detail.applicant.socialLinks.instagram && (
                    <a
                      href={detail.applicant.socialLinks.instagram}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-midnight underline underline-offset-4 break-all"
                    >
                      Instagram: {detail.applicant.socialLinks.instagram}
                    </a>
                  )}
                  {detail.applicant.socialLinks.facebook && (
                    <a
                      href={detail.applicant.socialLinks.facebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-midnight underline underline-offset-4 break-all"
                    >
                      Facebook: {detail.applicant.socialLinks.facebook}
                    </a>
                  )}
                  {detail.applicant.socialLinks.website && (
                    <a
                      href={detail.applicant.socialLinks.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-midnight underline underline-offset-4 break-all"
                    >
                      Website: {detail.applicant.socialLinks.website}
                    </a>
                  )}
                </div>
              ) : (
                <span className="text-slate">No social links submitted</span>
              )}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Bio</dt>
            <dd className="sm:col-span-2 text-midnight leading-relaxed">
              {detail.applicant.bio ?? "No bio added yet"}
            </dd>
          </div>
          <div className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <dt className="text-slate">Packages</dt>
            <dd className="sm:col-span-2 text-midnight font-medium tabular-nums">
              {detail.applicant.packageCount} published
            </dd>
          </div>
        </dl>
      </Card>

      {/* Portfolio images */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
            Portfolio images ({detail.portfolio.length})
          </h2>
        </div>

        {detail.portfolio.length === 0 ? (
          <p className="font-sans text-sm text-slate">
            This applicant has not uploaded any portfolio images yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {detail.portfolio.map((img, idx) => (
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

      {/* Admin Decision Panel */}
      <Card className="p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
            Review decision
          </h2>
          <p className="font-sans text-xs text-slate leading-relaxed">
            Taking a decision updates the verification record, syncs the
            photographer&apos;s verified status, logs your admin account and
            timestamp, and sends an email and in-app notification.
          </p>
        </div>

        {actionError && (
          <p
            role="alert"
            className="font-sans text-sm text-alert font-medium border border-alert/40 bg-alert/5 rounded-[2px] px-3 py-2"
          >
            {actionError}
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="admin-decision-note">
            Reviewer note or rejection reason
          </Label>
          <Textarea
            id="admin-decision-note"
            value={adminNote}
            onChange={(e) => {
              setAdminNote(e.target.value);
              if (noteError) setNoteError(null);
            }}
            placeholder="Optional for approval. Required when rejecting or requesting more info (e.g. CNIC back image is blurred)."
            className="min-h-[96px]"
            aria-invalid={Boolean(noteError)}
          />
          {noteError && (
            <p role="alert" className="font-sans text-xs text-alert">
              {noteError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#CFCFCB]">
          <Button
            type="button"
            variant="destructive"
            size="md"
            disabled={isMutating}
            onClick={() => handleDecision("rejected")}
          >
            Reject
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={isMutating}
            onClick={() => handleDecision("more_info_requested")}
          >
            Request more info
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={isMutating}
            onClick={() => handleDecision("approved")}
          >
            Approve verification
          </Button>
        </div>
      </Card>

      {/* Applicant's review history */}
      {detail.history.length > 1 && (
        <section className="space-y-3">
          <h3 className="font-sans text-sm font-semibold text-midnight">
            Applicant submission history ({detail.history.length})
          </h3>
          <div className="divide-y divide-[#CFCFCB] border border-[#CFCFCB] rounded-[2px] bg-chalk">
            {detail.history.map((entry) => (
              <div
                key={entry.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-sans"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-midnight capitalize">
                      {entry.decision
                        ? entry.decision.replaceAll("_", " ")
                        : entry.status.replaceAll("_", " ")}
                    </span>
                    <span className="text-slate tabular-nums">
                      Submitted {formatDateTime(entry.createdAt)}
                    </span>
                  </div>
                  {entry.adminNote && (
                    <p className="text-slate">Note: {entry.adminNote}</p>
                  )}
                </div>
                {entry.reviewedAt && (
                  <span className="text-slate tabular-nums">
                    {entry.reviewerName ?? "Admin"} ·{" "}
                    {formatDateTime(entry.reviewedAt)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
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
