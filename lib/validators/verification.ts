import { z } from "zod";
import type { Database } from "@/lib/database.types";
import { SPECIALISATIONS, sniffImageType } from "./profile";
import type { AuthActionResult } from "./auth";

export { SPECIALISATIONS, sniffImageType };

export type VerificationStatusValue =
  Database["public"]["Enums"]["verification_status"];

export type VerificationDecision =
  | "approved"
  | "rejected"
  | "more_info_requested";

export type VerificationBannerState =
  | "not_submitted"
  | "pending"
  | "under_review"
  | "more_info_requested"
  | "rejected"
  | "verified";

/** Matches the verification-docs bucket limits in 0003_storage.sql. */
export const VERIFICATION_DOC_MAX_BYTES = 5 * 1024 * 1024;
export const VERIFICATION_DOC_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const VERIFICATION_DOC_TYPE_MESSAGE =
  "Upload a JPEG, PNG or WebP image";
export const VERIFICATION_DOC_SIZE_MESSAGE = "Choose an image under 5 MB";

/** Short-lived signed URL expiry for admin CNIC document previews (seconds). */
export const VERIFICATION_SIGNED_URL_TTL_SECONDS = 120;

export interface SubmittedSocialLinks {
  [key: string]: string | undefined;
  instagram?: string;
  facebook?: string;
  website?: string;
}

export interface SubmittedVerificationDetails {
  full_name: string | null;
  city: string | null;
  phone: string;
  years_experience: number | null;
  specializations: string[];
  social_links: SubmittedSocialLinks;
}

function optionalText(max: number) {
  return z
    .string()
    .nullable()
    .optional()
    .transform((value) => (value ?? "").trim())
    .pipe(z.string().max(max, { error: `Use ${max} characters or fewer` }))
    .transform((value) => (value === "" ? null : value));
}

function optionalUrl() {
  return optionalText(300).refine(
    (value) => {
      if (value === null) return true;
      try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
      } catch {
        return false;
      }
    },
    { error: "Enter a full link starting with https://" }
  );
}

export const photographerVerificationSchema = z.object({
  phone: z
    .string({ error: "Enter your phone number" })
    .trim()
    .min(7, { error: "Enter a phone number like 0300 1234567" })
    .max(20, { error: "Use 20 characters or fewer" })
    .refine((value) => /^\+?[0-9][0-9\s-]{6,18}$/.test(value), {
      error: "Enter a phone number like 0300 1234567",
    }),
  years_experience: z
    .union([z.string(), z.number()])
    .transform((value) => {
      if (typeof value === "number") return value;
      const trimmed = value.trim();
      if (trimmed === "") return Number.NaN;
      return Number(trimmed);
    })
    .pipe(
      z
        .number({ error: "Enter a whole number of years from 0 to 80" })
        .int({ error: "Enter a whole number of years from 0 to 80" })
        .min(0, { error: "Enter a whole number of years from 0 to 80" })
        .max(80, { error: "Enter a whole number of years from 0 to 80" })
    ),
  specializations: z
    .array(z.enum(SPECIALISATIONS, { error: "Choose from the list" }))
    .min(1, { error: "Select at least one specialisation" })
    .max(SPECIALISATIONS.length)
    .transform((values) => Array.from(new Set(values))),
  instagram: optionalUrl(),
  facebook: optionalUrl(),
  website: optionalUrl(),
});

export const vendorVerificationSchema = z.object({
  phone: z
    .string({ error: "Enter your phone number" })
    .trim()
    .min(7, { error: "Enter a phone number like 0300 1234567" })
    .max(20, { error: "Use 20 characters or fewer" })
    .refine((value) => /^\+?[0-9][0-9\s-]{6,18}$/.test(value), {
      error: "Enter a phone number like 0300 1234567",
    }),
  instagram: optionalUrl(),
  facebook: optionalUrl(),
  website: optionalUrl(),
});

export type VerificationSubmissionField =
  | "cnic_front"
  | "cnic_back"
  | "phone"
  | "years_experience"
  | "specializations"
  | "instagram"
  | "facebook"
  | "website";

export type VerificationSubmissionResult =
  | { ok: true; requestId: string; status: VerificationStatusValue }
  | ({ ok: false } & Extract<
      AuthActionResult<VerificationSubmissionField>,
      { ok: false }
    >);

export const adminDecisionSchema = z
  .object({
    requestId: z.string().uuid({ error: "Invalid verification request ID" }),
    decision: z.enum(["approved", "rejected", "more_info_requested"], {
      error: "Choose a valid decision",
    }),
    adminNote: optionalText(1000),
  })
  .superRefine((data, ctx) => {
    if (
      (data.decision === "rejected" ||
        data.decision === "more_info_requested") &&
      (!data.adminNote || data.adminNote.length < 5)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["adminNote"],
        message:
          data.decision === "rejected"
            ? "Add a clear reason for rejection (at least 5 characters)"
            : "Explain what additional information is needed (at least 5 characters)",
      });
    }
  });

export const markUnderReviewSchema = z.object({
  requestId: z.string().uuid({ error: "Invalid verification request ID" }),
});

export type AdminDecisionInput = z.input<typeof adminDecisionSchema>;

export function isVerificationDecision(
  value: string | null | undefined
): value is VerificationDecision {
  return (
    value === "approved" ||
    value === "rejected" ||
    value === "more_info_requested"
  );
}

/**
 * Derives a clear UI banner state combining `photographer_profiles.verification_status`
 * with the latest `verification_requests` row (if any).
 */
export function deriveBannerState(
  profileStatus: VerificationStatusValue | null | undefined,
  latestRequest: {
    status: VerificationStatusValue;
    decision: string | null;
  } | null
): VerificationBannerState {
  if (profileStatus === "verified" || latestRequest?.status === "verified") {
    return "verified";
  }
  if (!latestRequest) {
    if (profileStatus === "rejected") return "rejected";
    if (profileStatus === "under_review") return "under_review";
    return "not_submitted";
  }
  if (latestRequest.status === "pending") return "pending";
  if (latestRequest.status === "under_review") return "under_review";
  if (latestRequest.decision === "more_info_requested") {
    return "more_info_requested";
  }
  return "rejected";
}

/** Safely parses `verification_requests.submitted_details` JSONB. */
export function parseSubmittedDetails(
  raw: unknown
): SubmittedVerificationDetails | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const socialRaw =
    obj.social_links &&
    typeof obj.social_links === "object" &&
    !Array.isArray(obj.social_links)
      ? (obj.social_links as Record<string, unknown>)
      : {};

  const social_links: SubmittedSocialLinks = {};
  if (typeof socialRaw.instagram === "string" && socialRaw.instagram.trim()) {
    social_links.instagram = socialRaw.instagram.trim();
  }
  if (typeof socialRaw.facebook === "string" && socialRaw.facebook.trim()) {
    social_links.facebook = socialRaw.facebook.trim();
  }
  if (typeof socialRaw.website === "string" && socialRaw.website.trim()) {
    social_links.website = socialRaw.website.trim();
  }

  const specializations = Array.isArray(obj.specializations)
    ? obj.specializations.filter((item): item is string => typeof item === "string")
    : [];

  const phone = typeof obj.phone === "string" ? obj.phone.trim() : "";
  const years =
    typeof obj.years_experience === "number" &&
    Number.isFinite(obj.years_experience)
      ? obj.years_experience
      : null;

  if (!phone && specializations.length === 0 && years === null) {
    return null;
  }

  return {
    full_name: typeof obj.full_name === "string" ? obj.full_name : null,
    city: typeof obj.city === "string" ? obj.city : null,
    phone,
    years_experience: years,
    specializations,
    social_links,
  };
}
