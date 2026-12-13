"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormField } from "@/components/patterns";
import { Button, Card, Chip, Input, Label, Toast } from "@/components/ui";
import { submitVerificationRequest } from "@/lib/verification/actions";
import type { UserVerificationState } from "@/lib/verification/queries";
import {
  SPECIALISATIONS,
  VERIFICATION_DOC_MAX_BYTES,
  VERIFICATION_DOC_SIZE_MESSAGE,
  VERIFICATION_DOC_TYPES,
  VERIFICATION_DOC_TYPE_MESSAGE,
  type VerificationBannerState,
  type VerificationSubmissionField,
} from "@/lib/validators/verification";

type ToastState = {
  variant: "verified" | "alert";
  title: string;
  description?: string;
} | null;

const checkboxClass =
  "size-4 rounded-[2px] border border-[#CFCFCB] accent-midnight cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight";

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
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

function statusChipConfig(state: VerificationBannerState): {
  label: string;
  variant: "verified" | "brass-outline" | "alert" | "neutral";
} {
  switch (state) {
    case "verified":
      return { label: "Verified", variant: "verified" };
    case "pending":
      return { label: "Pending review", variant: "brass-outline" };
    case "under_review":
      return { label: "Under review", variant: "brass-outline" };
    case "more_info_requested":
      return { label: "More info requested", variant: "brass-outline" };
    case "rejected":
      return { label: "Rejected", variant: "alert" };
    default:
      return { label: "Not submitted", variant: "neutral" };
  }
}

function statusHeading(state: VerificationBannerState): string {
  switch (state) {
    case "verified":
      return "Your account is verified";
    case "pending":
      return "Submission received";
    case "under_review":
      return "Verification under review";
    case "more_info_requested":
      return "More information needed";
    case "rejected":
      return "Verification not approved";
    default:
      return "Submit your verification documents";
  }
}

function statusCopy(state: VerificationBannerState): string {
  switch (state) {
    case "verified":
      return "Your identity and profile have been verified by Momnt. Clients can find your profile, send booking requests, and receive your bids on open gigs.";
    case "pending":
      return "Your CNIC photos and details are in the review queue. Most reviews complete within 48 hours. You can continue updating your portfolio and packages while you wait.";
    case "under_review":
      return "A Momnt reviewer is checking your documents and portfolio now. Resubmission is locked until the review finishes.";
    case "more_info_requested":
      return "Read the reviewer note below, update your details or upload clearer CNIC photos, and submit again.";
    case "rejected":
      return "Read the rejection reason below, fix the highlighted items, and submit a fresh verification request when ready.";
    default:
      return "Upload photos of the front and back of your CNIC and confirm your contact details, experience, and specialisations. Documents are kept in private storage for Momnt review only.";
  }
}

export function VerificationClient({
  initial,
}: {
  initial: UserVerificationState;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState(initial.phone);
  const [yearsExperience, setYearsExperience] = useState(
    initial.yearsExperience
  );
  const [specializations, setSpecializations] = useState<string[]>(
    initial.specializations
  );
  const [instagram, setInstagram] = useState(initial.instagram);
  const [facebook, setFacebook] = useState(initial.facebook);
  const [website, setWebsite] = useState(initial.website);

  const [cnicFront, setCnicFront] = useState<File | null>(null);
  const [cnicBack, setCnicBack] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(null);

  const [errors, setErrors] = useState<
    Partial<Record<VerificationSubmissionField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [isSubmitting, startSubmitting] = useTransition();

  useEffect(() => {
    return () => {
      if (frontPreview) URL.revokeObjectURL(frontPreview);
    };
  }, [frontPreview]);

  useEffect(() => {
    return () => {
      if (backPreview) URL.revokeObjectURL(backPreview);
    };
  }, [backPreview]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const chip = statusChipConfig(initial.banner.bannerState);

  const clearFieldError = (field: VerificationSubmissionField) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleFileChange = (
    side: "cnic_front" | "cnic_back",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      if (side === "cnic_front") {
        setCnicFront(null);
        setFrontPreview(null);
      } else {
        setCnicBack(null);
        setBackPreview(null);
      }
      return;
    }

    if (!(VERIFICATION_DOC_TYPES as readonly string[]).includes(file.type)) {
      setErrors((prev) => ({ ...prev, [side]: VERIFICATION_DOC_TYPE_MESSAGE }));
      e.target.value = "";
      return;
    }
    if (file.size > VERIFICATION_DOC_MAX_BYTES) {
      setErrors((prev) => ({ ...prev, [side]: VERIFICATION_DOC_SIZE_MESSAGE }));
      e.target.value = "";
      return;
    }

    clearFieldError(side);
    const url = URL.createObjectURL(file);
    if (side === "cnic_front") {
      setCnicFront(file);
      setFrontPreview(url);
    } else {
      setCnicBack(file);
      setBackPreview(url);
    }
  };

  const toggleSpecialisation = (value: string) => {
    setSpecializations((prev) =>
      prev.includes(value)
        ? prev.filter((item) => item !== value)
        : [...prev, value]
    );
    clearFieldError("specializations");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const nextErrors: Partial<Record<VerificationSubmissionField, string>> = {};
    if (!cnicFront) nextErrors.cnic_front = "Upload your CNIC front image";
    if (!cnicBack) nextErrors.cnic_back = "Upload your CNIC back image";
    if (!phone.trim()) nextErrors.phone = "Enter your phone number";
    if (initial.role === "photographer") {
      if (yearsExperience.trim() === "") {
        nextErrors.years_experience = "Enter your years of experience";
      }
      if (specializations.length === 0) {
        nextErrors.specializations = "Select at least one specialisation";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError("Complete the highlighted fields before submitting.");
      return;
    }

    const fd = new FormData();
    if (cnicFront) fd.append("cnic_front", cnicFront);
    if (cnicBack) fd.append("cnic_back", cnicBack);
    fd.append("phone", phone.trim());
    fd.append("years_experience", yearsExperience.trim());
    specializations.forEach((spec) => fd.append("specializations", spec));
    fd.append("instagram", instagram.trim());
    fd.append("facebook", facebook.trim());
    fd.append("website", website.trim());

    startSubmitting(async () => {
      const result = await submitVerificationRequest(fd);
      if (result.ok) {
        setErrors({});
        setFormError(null);
        setCnicFront(null);
        setCnicBack(null);
        setFrontPreview(null);
        setBackPreview(null);
        setToast({
          variant: "verified",
          title: "Verification submitted",
          description:
            "Your documents are now in the queue. Most reviews complete within 48 hours.",
        });
        router.refresh();
      } else {
        setErrors(result.fieldErrors);
        setFormError(result.formError ?? "Check the highlighted fields.");
        setToast({
          variant: "alert",
          title: "Submission failed",
          description:
            result.formError ?? "Fix the highlighted fields and try again.",
        });
      }
    });
  };

  return (
    <div className="space-y-8 max-w-2xl">
      {/* Status overview card */}
      <Card
        className={
          initial.banner.bannerState === "verified"
            ? "p-6 space-y-4 border-verified"
            : initial.banner.bannerState === "rejected"
            ? "p-6 space-y-4 border-alert"
            : "p-6 space-y-4 border-brass"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
            {statusHeading(initial.banner.bannerState)}
          </h2>
          <Chip variant={chip.variant} dot>
            {chip.label}
          </Chip>
        </div>

        <p className="font-sans text-sm text-slate leading-relaxed">
          {statusCopy(initial.banner.bannerState)}
        </p>

        {initial.banner.adminNote && (
          <div
            className="border-l-2 border-brass pl-4 py-2 bg-mist/25 rounded-[2px] space-y-1"
            role="note"
          >
            <p className="font-sans text-xs font-semibold text-midnight">
              Reviewer note
            </p>
            <p className="font-sans text-sm text-midnight leading-relaxed">
              {initial.banner.adminNote}
            </p>
          </div>
        )}

        <div className="pt-3 border-t border-[#CFCFCB] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-sans text-slate tabular-nums">
          {initial.banner.submittedAt && (
            <span>
              Last submitted: {formatDateTime(initial.banner.submittedAt)}
            </span>
          )}
          {initial.banner.reviewedAt && (
            <span>Reviewed: {formatDateTime(initial.banner.reviewedAt)}</span>
          )}
          {initial.role === "photographer" && (
            <span>
              Portfolio frames: {initial.portfolioCount}{" "}
              {initial.portfolioCount === 0 && (
                <Link
                  href="/photographer/portfolio"
                  className="text-midnight underline underline-offset-4 ml-1"
                >
                  Add portfolio work
                </Link>
              )}
            </span>
          )}
        </div>
      </Card>

      {/* Locked notice when pending / under_review / verified */}
      {!initial.canSubmit && (
        <Card className="p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="font-sans text-base font-semibold text-midnight">
              {initial.banner.bannerState === "verified"
                ? "Verified details on record"
                : "Submitted details"}
            </h3>
            {initial.blockReason && (
              <p className="font-sans text-xs text-slate leading-relaxed">
                {initial.blockReason}
              </p>
            )}
          </div>

          {initial.latestRequest?.submittedDetails && (
            <dl className="divide-y divide-[#CFCFCB] border-t border-[#CFCFCB] text-sm font-sans">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate">Phone</dt>
                <dd className="text-midnight font-medium tabular-nums">
                  {initial.latestRequest.submittedDetails.phone}
                </dd>
              </div>
              {initial.latestRequest.submittedDetails.years_experience !==
                null && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-slate">Experience</dt>
                  <dd className="text-midnight font-medium tabular-nums">
                    {initial.latestRequest.submittedDetails.years_experience}{" "}
                    years
                  </dd>
                </div>
              )}
              {initial.latestRequest.submittedDetails.specializations.length >
                0 && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-slate">Specialisations</dt>
                  <dd className="text-midnight font-medium text-right">
                    {initial.latestRequest.submittedDetails.specializations.join(
                      ", "
                    )}
                  </dd>
                </div>
              )}
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate">CNIC documents</dt>
                <dd className="text-midnight font-medium">
                  {initial.latestRequest.hasCnicFront &&
                  initial.latestRequest.hasCnicBack
                    ? "Front and back uploaded privately"
                    : "Uploaded"}
                </dd>
              </div>
            </dl>
          )}

          <div className="pt-2 flex flex-wrap gap-3">
            <Link href="/photographer">
              <Button variant="secondary" size="md">
                Back to overview
              </Button>
            </Link>
            <Link href="/photographer/portfolio">
              <Button variant="quiet" size="md">
                Manage portfolio
              </Button>
            </Link>
          </div>
        </Card>
      )}

      {/* Submission form (only when allowed: not_submitted, rejected, or more_info_requested) */}
      {initial.canSubmit && (
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          <Card className="p-6 space-y-6">
            <div className="space-y-1">
              <h3 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
                Identity documents
              </h3>
              <p className="font-sans text-xs text-slate leading-relaxed">
                Upload clear JPEG, PNG or WebP images (max 5 MB each) of the front
                and back of your CNIC. Files are stored in a private bucket and
                visible only to Momnt reviewers.
              </p>
            </div>

            {formError && (
              <p
                role="alert"
                className="font-sans text-sm text-alert font-medium border border-alert/40 bg-alert/5 rounded-[2px] px-3 py-2"
              >
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* CNIC Front */}
              <div className="space-y-2">
                <Label htmlFor="cnic-front">CNIC front</Label>
                <label
                  htmlFor="cnic-front"
                  className="block border border-dashed border-[#CFCFCB] hover:border-midnight rounded-[2px] p-4 cursor-pointer transition-colors"
                >
                  {frontPreview ? (
                    <div className="space-y-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={frontPreview}
                        alt="CNIC front preview"
                        className="w-full h-36 object-cover rounded-[2px] border border-[#CFCFCB]"
                      />
                      <p className="font-sans text-xs text-slate truncate">
                        {cnicFront?.name}
                      </p>
                    </div>
                  ) : (
                    <div className="h-36 flex flex-col items-center justify-center text-center gap-1">
                      <span className="font-sans text-sm font-medium text-midnight">
                        Choose front photo
                      </span>
                      <span className="font-sans text-xs text-slate">
                        JPEG, PNG or WebP, up to 5 MB
                      </span>
                    </div>
                  )}
                  <input
                    id="cnic-front"
                    name="cnic_front"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleFileChange("cnic_front", e)}
                    className="sr-only"
                  />
                </label>
                {errors.cnic_front && (
                  <p role="alert" className="font-sans text-xs text-alert">
                    {errors.cnic_front}
                  </p>
                )}
              </div>

              {/* CNIC Back */}
              <div className="space-y-2">
                <Label htmlFor="cnic-back">CNIC back</Label>
                <label
                  htmlFor="cnic-back"
                  className="block border border-dashed border-[#CFCFCB] hover:border-midnight rounded-[2px] p-4 cursor-pointer transition-colors"
                >
                  {backPreview ? (
                    <div className="space-y-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={backPreview}
                        alt="CNIC back preview"
                        className="w-full h-36 object-cover rounded-[2px] border border-[#CFCFCB]"
                      />
                      <p className="font-sans text-xs text-slate truncate">
                        {cnicBack?.name}
                      </p>
                    </div>
                  ) : (
                    <div className="h-36 flex flex-col items-center justify-center text-center gap-1">
                      <span className="font-sans text-sm font-medium text-midnight">
                        Choose back photo
                      </span>
                      <span className="font-sans text-xs text-slate">
                        JPEG, PNG or WebP, up to 5 MB
                      </span>
                    </div>
                  )}
                  <input
                    id="cnic-back"
                    name="cnic_back"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleFileChange("cnic_back", e)}
                    className="sr-only"
                  />
                </label>
                {errors.cnic_back && (
                  <p role="alert" className="font-sans text-xs text-alert">
                    {errors.cnic_back}
                  </p>
                )}
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-6">
            <div className="space-y-1">
              <h3 className="font-sans text-[18px] leading-[26px] font-semibold text-midnight">
                Confirm profile details
              </h3>
              <p className="font-sans text-xs text-slate leading-relaxed">
                Confirm the phone number, experience, specialisations, and social
                links our review team should verify against your portfolio.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <FormField
                id="verif-phone"
                label="Phone number"
                error={errors.phone}
              >
                <Input
                  id="verif-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearFieldError("phone");
                  }}
                  placeholder="0300 1234567"
                  className="tabular-nums"
                  aria-invalid={Boolean(errors.phone)}
                />
              </FormField>

              {initial.role === "photographer" && (
                <FormField
                  id="verif-experience"
                  label="Years of experience"
                  error={errors.years_experience}
                >
                  <Input
                    id="verif-experience"
                    type="number"
                    min={0}
                    max={80}
                    value={yearsExperience}
                    onChange={(e) => {
                      setYearsExperience(e.target.value);
                      clearFieldError("years_experience");
                    }}
                    placeholder="4"
                    className="tabular-nums"
                    aria-invalid={Boolean(errors.years_experience)}
                  />
                </FormField>
              )}
            </div>

            {initial.role === "photographer" && (
              <div className="space-y-2.5">
                <Label>Specialisations</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SPECIALISATIONS.map((spec) => {
                    const checked = specializations.includes(spec);
                    return (
                      <label
                        key={spec}
                        className="flex items-center gap-2.5 border border-[#CFCFCB] rounded-[2px] px-3 py-2.5 cursor-pointer hover:bg-mist/25"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSpecialisation(spec)}
                          className={checkboxClass}
                        />
                        <span className="font-sans text-sm text-midnight">
                          {spec}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {errors.specializations && (
                  <p role="alert" className="font-sans text-xs text-alert">
                    {errors.specializations}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-4 pt-2 border-t border-[#CFCFCB]">
              <p className="font-sans text-xs text-slate">
                Social links and portfolio website (optional, full https:// URLs)
              </p>

              <FormField
                id="verif-instagram"
                label="Instagram"
                optional
                error={errors.instagram}
              >
                <Input
                  id="verif-instagram"
                  type="url"
                  value={instagram}
                  onChange={(e) => {
                    setInstagram(e.target.value);
                    clearFieldError("instagram");
                  }}
                  placeholder="https://instagram.com/yourhandle"
                  aria-invalid={Boolean(errors.instagram)}
                />
              </FormField>

              <FormField
                id="verif-facebook"
                label="Facebook"
                optional
                error={errors.facebook}
              >
                <Input
                  id="verif-facebook"
                  type="url"
                  value={facebook}
                  onChange={(e) => {
                    setFacebook(e.target.value);
                    clearFieldError("facebook");
                  }}
                  placeholder="https://facebook.com/yourstudio"
                  aria-invalid={Boolean(errors.facebook)}
                />
              </FormField>

              <FormField
                id="verif-website"
                label="Website"
                optional
                error={errors.website}
              >
                <Input
                  id="verif-website"
                  type="url"
                  value={website}
                  onChange={(e) => {
                    setWebsite(e.target.value);
                    clearFieldError("website");
                  }}
                  placeholder="https://yourportfolio.pk"
                  aria-invalid={Boolean(errors.website)}
                />
              </FormField>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-[#CFCFCB]">
              <p className="font-sans text-xs text-slate">
                Submitting updates your phone, experience, specialisations, and
                links.
              </p>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={isSubmitting}
              >
                Submit for verification
              </Button>
            </div>
          </Card>
        </form>
      )}

      {/* Past submissions log */}
      {initial.history.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-sans text-sm font-semibold text-midnight">
            Submission history
          </h3>
          <div className="divide-y divide-[#CFCFCB] border border-[#CFCFCB] rounded-[2px] bg-chalk">
            {initial.history.map((item) => {
              const itemState: VerificationBannerState =
                item.status === "verified"
                  ? "verified"
                  : item.status === "pending"
                  ? "pending"
                  : item.status === "under_review"
                  ? "under_review"
                  : item.decision === "more_info_requested"
                  ? "more_info_requested"
                  : "rejected";
              const itemChip = statusChipConfig(itemState);
              return (
                <div
                  key={item.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <Chip variant={itemChip.variant} size="sm">
                        {itemChip.label}
                      </Chip>
                      <span className="font-sans text-xs text-slate tabular-nums">
                        Submitted {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                    {item.adminNote && (
                      <p className="font-sans text-xs text-midnight">
                        Note: {item.adminNote}
                      </p>
                    )}
                  </div>
                  {item.reviewedAt && (
                    <span className="font-sans text-xs text-slate tabular-nums shrink-0">
                      Reviewed {formatDateTime(item.reviewedAt)}
                    </span>
                  )}
                </div>
              );
            })}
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
