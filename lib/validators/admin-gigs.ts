import { z } from "zod";
import type { DbBidStatus, DbGigStatus } from "@/lib/validators/gigs";

export const ADMIN_GIGS_PAGE_SIZE = 20;
export const ADMIN_GIG_SIGNED_URL_TTL_SECONDS = 120;
export const MIN_GIG_CLOSE_REASON_LENGTH = 5;
export const MAX_GIG_CLOSE_REASON_LENGTH = 500;

export const GIG_STATUS_TABS = [
  "all",
  "open",
  "closed",
  "awarded",
  "expired",
] as const;

export type GigStatusTab = (typeof GIG_STATUS_TABS)[number];

export interface AdminGigsFilters {
  q: string;
  status: GigStatusTab;
  city: string;
  eventType: string;
  page: number;
}

export interface AdminGigListItem {
  id: string;
  title: string;
  clientId: string | null;
  posterName: string;
  posterBusinessName: string | null;
  eventType: string;
  city: string;
  eventDate: string;
  budgetMin: number | null;
  budgetMax: number | null;
  bidDeadline: string;
  bidCount: number;
  /** Effective status: an open gig past `bidDeadline` is always `"expired"`. */
  status: DbGigStatus;
  createdAt: string;
}

export interface AdminGigsListData {
  items: AdminGigListItem[];
  counts: Record<GigStatusTab, number>;
  filters: AdminGigsFilters;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const statusTabSet = new Set<string>(GIG_STATUS_TABS);

function firstParam(
  raw: Record<string, string | string[] | undefined>,
  key: string
): string {
  const val = raw[key];
  if (Array.isArray(val)) return val[0] ?? "";
  return val ?? "";
}

/**
 * Parses and sanitizes URL search params for `/admin/gigs`.
 */
export function parseAdminGigsSearchParams(
  raw: Record<string, string | string[] | undefined>
): AdminGigsFilters {
  const q = firstParam(raw, "q").trim().slice(0, 100);

  const rawStatus = firstParam(raw, "status").trim().toLowerCase();
  const status: GigStatusTab = statusTabSet.has(rawStatus)
    ? (rawStatus as GigStatusTab)
    : "all";

  const rawCity = firstParam(raw, "city").trim().slice(0, 80);
  const city =
    !rawCity || rawCity.toLowerCase() === "all" ? "all" : rawCity;

  const rawEventType = firstParam(raw, "eventType").trim().slice(0, 80);
  const eventType =
    !rawEventType || rawEventType.toLowerCase() === "all"
      ? "all"
      : rawEventType;

  const parsedPage = Number.parseInt(firstParam(raw, "page"), 10);
  const page =
    Number.isFinite(parsedPage) && parsedPage >= 1 && parsedPage <= 10000
      ? parsedPage
      : 1;

  return { q, status, city, eventType, page };
}

/**
 * Serializes non-default filters into a URL query string for `/admin/gigs`.
 */
export function buildAdminGigsQueryString(
  filters: Partial<AdminGigsFilters>
): string {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== "all") {
    params.set("status", filters.status);
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  if (filters.city && filters.city !== "all") {
    params.set("city", filters.city);
  }
  if (filters.eventType && filters.eventType !== "all") {
    params.set("eventType", filters.eventType);
  }
  if (filters.page && filters.page > 1) {
    params.set("page", String(filters.page));
  }
  return params.toString();
}

export function deriveEffectiveGigStatus(
  status: DbGigStatus,
  bidDeadline: string,
  nowMs: number = Date.now()
): DbGigStatus {
  if (status === "open") {
    const deadlineMs = Date.parse(bidDeadline);
    if (Number.isFinite(deadlineMs) && deadlineMs <= nowMs) {
      return "expired";
    }
  }
  return status;
}

export const adminCloseGigSchema = z.object({
  gigId: z.string().uuid({ error: "Invalid gig ID." }),
  reason: z
    .string({ error: "Enter a reason for closing this gig." })
    .trim()
    .min(MIN_GIG_CLOSE_REASON_LENGTH, {
      error: `Enter a reason of at least ${MIN_GIG_CLOSE_REASON_LENGTH} characters.`,
    })
    .max(MAX_GIG_CLOSE_REASON_LENGTH, {
      error: `Use ${MAX_GIG_CLOSE_REASON_LENGTH} characters or fewer.`,
    }),
});

export const adminRefreshGigRefsSchema = z.object({
  gigId: z.string().uuid({ error: "Invalid gig ID." }),
});

export type AdminCloseGigInput = z.input<typeof adminCloseGigSchema>;

export function adminGigTabLabel(tab: GigStatusTab): string {
  switch (tab) {
    case "all":
      return "All";
    case "open":
      return "Open";
    case "closed":
      return "Closed";
    case "awarded":
      return "Awarded";
    case "expired":
      return "Expired";
  }
}

export function adminGigStatusChip(status: DbGigStatus): {
  label: string;
  variant: "verified" | "brass-outline" | "neutral" | "alert";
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

export function adminBidStatusChip(status: DbBidStatus): {
  label: string;
  variant: "verified" | "brass-outline" | "neutral" | "alert";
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
