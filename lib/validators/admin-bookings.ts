import { z } from "zod";
import type { DbBookingStatus } from "@/lib/booking/transitions";
import { MAX_CANCELLATION_REASON_LENGTH } from "@/lib/validators/booking";

export const ADMIN_BOOKINGS_PAGE_SIZE = 20;

export const BOOKING_STATUS_TABS = [
  "all",
  "requested",
  "accepted",
  "deposit_paid",
  "shoot_done",
  "delivered",
  "completed",
  "rejected",
  "cancelled",
] as const;

export type BookingStatusTab = (typeof BOOKING_STATUS_TABS)[number];

export interface AdminBookingsFilters {
  q: string;
  status: BookingStatusTab;
  from: string; // YYYY-MM-DD or ""
  to: string; // YYYY-MM-DD or ""
  page: number;
}

export type BookingAmountKind = "package" | "budget" | "none";

export interface AdminBookingListItem {
  id: string;
  clientId: string | null;
  clientName: string;
  clientBusinessName: string | null;
  photographerId: string | null;
  photographerName: string;
  eventType: string;
  eventDate: string; // YYYY-MM-DD
  location: string;
  packageId: string | null;
  packageName: string | null;
  /** Package price from `public.packages` on the server (null if no linked package). */
  packagePrice: number | null;
  /** Client budget fallback from `public.bookings.budget`. */
  budget: number | null;
  /** Which amount should be displayed (`package` = linked server package price, `budget` = budget labelled as budget). */
  amountKind: BookingAmountKind;
  displayAmountPkr: number | null;
  depositAmount: number | null;
  status: DbBookingStatus;
  sourceGigId: string | null;
  createdAt: string;
}

export interface AdminBookingsListData {
  items: AdminBookingListItem[];
  counts: Record<BookingStatusTab, number>;
  filters: AdminBookingsFilters;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const statusTabSet = new Set<string>(BOOKING_STATUS_TABS);

function firstParam(
  raw: Record<string, string | string[] | undefined>,
  key: string
): string {
  const val = raw[key];
  if (Array.isArray(val)) return val[0] ?? "";
  return val ?? "";
}

function parseStrictIsoDate(raw: string): string {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return "";
  const [y, m, d] = trimmed.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return "";
  }
  return trimmed;
}

/**
 * Parses and sanitizes URL search params for `/admin/bookings`.
 */
export function parseAdminBookingsSearchParams(
  raw: Record<string, string | string[] | undefined>
): AdminBookingsFilters {
  const q = firstParam(raw, "q").trim().slice(0, 100);

  const rawStatus = firstParam(raw, "status").trim().toLowerCase();
  const status: BookingStatusTab = statusTabSet.has(rawStatus)
    ? (rawStatus as BookingStatusTab)
    : "all";

  const from = parseStrictIsoDate(firstParam(raw, "from"));
  const to = parseStrictIsoDate(firstParam(raw, "to"));

  const parsedPage = Number.parseInt(firstParam(raw, "page"), 10);
  const page =
    Number.isFinite(parsedPage) && parsedPage >= 1 && parsedPage <= 10000
      ? parsedPage
      : 1;

  return { q, status, from, to, page };
}

/**
 * Serializes non-default filters into a URL query string for `/admin/bookings`.
 */
export function buildAdminBookingsQueryString(
  filters: Partial<AdminBookingsFilters>
): string {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== "all") {
    params.set("status", filters.status);
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  if (filters.from && parseStrictIsoDate(filters.from)) {
    params.set("from", filters.from.trim());
  }
  if (filters.to && parseStrictIsoDate(filters.to)) {
    params.set("to", filters.to.trim());
  }
  if (filters.page && filters.page > 1) {
    params.set("page", String(filters.page));
  }
  return params.toString();
}

export const adminCancelBookingSchema = z.object({
  bookingId: z.string().uuid({ error: "Invalid booking ID." }),
  cancellationReason: z
    .string({ error: "Enter a cancellation reason." })
    .trim()
    .min(1, { error: "Enter a cancellation reason." })
    .max(MAX_CANCELLATION_REASON_LENGTH, {
      error: `Use ${MAX_CANCELLATION_REASON_LENGTH} characters or fewer.`,
    }),
});

export type AdminCancelBookingInput = z.input<typeof adminCancelBookingSchema>;

export function adminBookingTabLabel(tab: BookingStatusTab): string {
  switch (tab) {
    case "all":
      return "All";
    case "requested":
      return "Requested";
    case "accepted":
      return "Accepted";
    case "deposit_paid":
      return "Deposit paid";
    case "shoot_done":
      return "Shoot done";
    case "delivered":
      return "Delivered";
    case "completed":
      return "Completed";
    case "rejected":
      return "Declined";
    case "cancelled":
      return "Cancelled";
  }
}
