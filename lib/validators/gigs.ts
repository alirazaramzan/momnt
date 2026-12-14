import { z } from "zod";
import type { Database } from "@/lib/database.types";

export type DbGigStatus = Database["public"]["Enums"]["gig_status"];
export type DbBidStatus = Database["public"]["Enums"]["bid_status"];

export const GIG_EVENT_TYPES = [
  "Brand shoot",
  "Mehndi",
  "Full wedding",
  "Portrait session",
  "Nikah",
  "Corporate event",
  "Weddings",
  "Portraits",
  "Editorial",
  "Corporate",
  "Traditional events",
] as const;

export const GIG_CITIES = [
  "Lahore",
  "Karachi",
  "Islamabad",
  "Rawalpindi",
] as const;

export const GIG_BUDGET_PRESETS = [
  "all",
  "under_75k",
  "75k_150k",
  "above_150k",
] as const;

export type GigBudgetPreset = (typeof GIG_BUDGET_PRESETS)[number];

export const MAX_GIG_REFERENCE_IMAGES = 10;
export const MAX_GIG_REFERENCE_BYTES = 5 * 1024 * 1024; // 5 MB (matches storage bucket)
export const ALLOWED_GIG_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_BID_PORTFOLIO_SAMPLES = 6;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(dt.getTime()) &&
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Converts a YYYY-MM-DD date string into end-of-day Pakistan Standard Time
 * (UTC+05:00), or validates and normalizes a full ISO timestamp string.
 */
export function parseBidDeadlineToIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (isValidIsoDate(trimmed)) {
    const dt = new Date(`${trimmed}T23:59:59+05:00`);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  const dt = new Date(trimmed);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

export function getTodayIsoPkt(now: Date = new Date()): string {
  // Shift by +5 hours so YYYY-MM-DD reflects Pakistan Standard Time
  const pkt = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  const y = pkt.getUTCFullYear();
  const m = String(pkt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(pkt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const createGigSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Enter a clear title for your gig (at least 3 characters).")
      .max(120, "Keep the title under 120 characters."),
    eventType: z
      .string()
      .trim()
      .min(1, "Select an event type.")
      .max(60, "Event type is too long."),
    city: z
      .string()
      .trim()
      .min(1, "Select a city.")
      .max(80, "City name is too long."),
    eventDate: z
      .string()
      .trim()
      .refine(isValidIsoDate, "Select a valid event date."),
    hours: z.coerce
      .number()
      .int("Hours must be a whole number.")
      .min(1, "Enter estimated shoot hours (at least 1).")
      .max(48, "Estimated hours cannot exceed 48."),
    budgetMin: z.coerce
      .number()
      .int("Budget must be a whole PKR amount.")
      .min(1000, "Enter a starting budget of at least PKR 1,000.")
      .max(50_000_000, "Starting budget is too large."),
    budgetMax: z.coerce
      .number()
      .int("Budget must be a whole PKR amount.")
      .min(1000, "Enter a maximum budget of at least PKR 1,000.")
      .max(50_000_000, "Maximum budget is too large."),
    description: z
      .string()
      .trim()
      .max(2000, "Keep the brief under 2,000 characters.")
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
    bidDeadline: z
      .string()
      .trim()
      .min(1, "Select a deadline for bids."),
  })
  .superRefine((data, ctx) => {
    if (data.budgetMin > data.budgetMax) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["budgetMax"],
        message: "Maximum budget must be at least the starting budget.",
      });
    }

    const todayPkt = getTodayIsoPkt();
    if (data.eventDate < todayPkt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["eventDate"],
        message: "Event date must be today or in the future.",
      });
    }

    const deadlineIso = parseBidDeadlineToIso(data.bidDeadline);
    if (!deadlineIso) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bidDeadline"],
        message: "Select a valid bid deadline.",
      });
      return;
    }

    const deadlineDate = new Date(deadlineIso);
    if (deadlineDate.getTime() <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bidDeadline"],
        message: "Bid deadline must be in the future.",
      });
    }

    // Event start in PKT (00:00:00+05:00)
    const eventStart = new Date(`${data.eventDate}T00:00:00+05:00`);
    if (deadlineDate.getTime() >= eventStart.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bidDeadline"],
        message: "Bid deadline must be before the event date.",
      });
    }
  });

export type CreateGigInput = z.infer<typeof createGigSchema>;

export const gigBoardFilterSchema = z.object({
  city: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (!v || v.toLowerCase() === "all" ? null : v)),
  eventType: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((v) => (!v || v.toLowerCase() === "all" ? null : v)),
  budget: z
    .enum(GIG_BUDGET_PRESETS)
    .optional()
    .default("all"),
  minBudget: z
    .union([z.coerce.number().int().min(0), z.literal(""), z.null(), z.undefined()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  maxBudget: z
    .union([z.coerce.number().int().min(0), z.literal(""), z.null(), z.undefined()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
});

export type GigBoardFilters = z.infer<typeof gigBoardFilterSchema>;

export function resolveGigBudgetBounds(filters: {
  budget?: GigBudgetPreset;
  minBudget?: number | null;
  maxBudget?: number | null;
}): { minBudget: number | null; maxBudget: number | null } {
  if (filters.minBudget !== null && filters.minBudget !== undefined) {
    return {
      minBudget: filters.minBudget,
      maxBudget: filters.maxBudget ?? null,
    };
  }
  if (filters.maxBudget !== null && filters.maxBudget !== undefined) {
    return {
      minBudget: null,
      maxBudget: filters.maxBudget,
    };
  }
  switch (filters.budget) {
    case "under_75k":
      return { minBudget: null, maxBudget: 75_000 };
    case "75k_150k":
      return { minBudget: 75_000, maxBudget: 150_000 };
    case "above_150k":
      return { minBudget: 150_000, maxBudget: null };
    default:
      return { minBudget: null, maxBudget: null };
  }
}

export const submitBidSchema = z.object({
  gigId: z.string().uuid("Invalid gig reference."),
  price: z.coerce
    .number()
    .int("Bid price must be a whole PKR amount.")
    .min(1000, "Enter a bid of at least PKR 1,000.")
    .max(50_000_000, "Bid price is too large."),
  message: z
    .string()
    .trim()
    .min(10, "Include a brief proposal note (at least 10 characters).")
    .max(1500, "Keep your bid message under 1,500 characters."),
  packageId: z
    .union([z.string().uuid("Select a valid package."), z.literal(""), z.null()])
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  portfolioImageIds: z
    .array(z.string().uuid("Invalid portfolio image reference."))
    .max(
      MAX_BID_PORTFOLIO_SAMPLES,
      `Attach at most ${MAX_BID_PORTFOLIO_SAMPLES} portfolio samples.`
    )
    .optional()
    .default([])
    .transform((ids) => Array.from(new Set(ids))),
});

export type SubmitBidInput = z.infer<typeof submitBidSchema>;

export const updateBidStatusSchema = z.object({
  gigId: z.string().uuid("Invalid gig reference."),
  bidId: z.string().uuid("Invalid bid reference."),
  status: z.enum(["submitted", "shortlisted", "rejected"]),
});

export const awardBidSchema = z.object({
  gigId: z.string().uuid("Invalid gig reference."),
  bidId: z.string().uuid("Invalid bid reference."),
});

export const closeGigSchema = z.object({
  gigId: z.string().uuid("Invalid gig reference."),
});

export const messageBidderSchema = z.object({
  gigId: z.string().uuid("Invalid gig reference."),
  bidId: z.string().uuid("Invalid bid reference."),
  message: z
    .string()
    .trim()
    .min(5, "Write a message of at least 5 characters.")
    .max(1500, "Keep your message under 1,500 characters."),
});

export function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-PK")}`;
}

export function formatPkrRange(
  min: number | null | undefined,
  max: number | null | undefined
): string {
  if (min != null && max != null) {
    if (min === max) return formatPkr(min);
    return `PKR ${Math.round(min).toLocaleString("en-PK")} – ${Math.round(max).toLocaleString("en-PK")}`;
  }
  if (min != null) return `From ${formatPkr(min)}`;
  if (max != null) return `Up to ${formatPkr(max)}`;
  return "Budget open";
}

export function formatDeadlineCountdown(
  isoDeadline: string,
  now: Date = new Date()
): string {
  const target = new Date(isoDeadline);
  if (Number.isNaN(target.getTime())) return "Deadline unknown";

  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return "Deadline passed";

  const hours = Math.ceil(diffMs / (1000 * 60 * 60));
  if (hours < 24) {
    return hours === 1 ? "Closes in 1 hour" : `Closes in ${hours} hours`;
  }
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return days === 1 ? "Closes in 1 day" : `Closes in ${days} days`;
}

export function formatResponseTimeHours(avgHours: number | null): string {
  if (avgHours === null || !Number.isFinite(avgHours) || avgHours < 0) {
    return "New";
  }
  if (avgHours < 1) return "Under 1 hour";
  if (avgHours < 24) {
    const rounded = Math.round(avgHours);
    return rounded === 1 ? "1 hour" : `${rounded} hours`;
  }
  const days = Math.max(1, Math.round(avgHours / 24));
  return days === 1 ? "1 day" : `${days} days`;
}

export function formatGigStatusLabel(status: DbGigStatus): string {
  switch (status) {
    case "open":
      return "Open";
    case "awarded":
      return "Awarded";
    case "closed":
      return "Closed";
    case "expired":
      return "Expired";
  }
}

export function gigStatusChipVariant(
  status: DbGigStatus
): "verified" | "neutral" | "alert" | "brass-outline" {
  switch (status) {
    case "open":
      return "brass-outline";
    case "awarded":
      return "verified";
    case "closed":
      return "neutral";
    case "expired":
      return "alert";
  }
}

export function formatBidStatusLabel(status: DbBidStatus): string {
  switch (status) {
    case "submitted":
      return "Submitted";
    case "shortlisted":
      return "Shortlisted";
    case "awarded":
      return "Awarded";
    case "rejected":
      return "Not selected";
  }
}

export function bidStatusChipVariant(
  status: DbBidStatus
): "verified" | "neutral" | "alert" | "brass-outline" {
  switch (status) {
    case "awarded":
      return "verified";
    case "shortlisted":
      return "brass-outline";
    case "submitted":
      return "neutral";
    case "rejected":
      return "alert";
  }
}

export function sanitizeReferenceFileName(fileName: string): string {
  const base = fileName.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-");
  const trimmed = base.replace(/^-+|-+$/g, "");
  return trimmed.slice(0, 64) || "reference.jpg";
}
