import "server-only";

import { z } from "zod";
import type { UserRole } from "@/lib/auth/roles";
import { calculateDepositAmount } from "@/lib/booking/config";
import {
  COMMITTED_BOOKING_STATUSES,
  canAdminCancelBooking,
  validateBookingTransition,
  type DbBookingStatus,
} from "@/lib/booking/transitions";
import type { Database } from "@/lib/database.types";
import { notifyAdminBookingCancelled } from "@/lib/email/notifications";
import { partyName } from "@/lib/profiles/display";
import {
  ADMIN_BOOKINGS_PAGE_SIZE,
  adminCancelBookingSchema,
  parseAdminBookingsSearchParams,
  type AdminBookingListItem,
  type AdminBookingsListData,
  type BookingAmountKind,
  type BookingStatusTab,
} from "@/lib/validators/admin-bookings";
import {
  formatIsoDateHuman,
  formatSqlTimeHuman,
} from "@/lib/validators/booking";
import {
  formatDeliveryDays,
  parsePackageAddons,
  type PackageAddon,
} from "@/lib/validators/packages";
import { requireAdmin } from "@/lib/verification/admin-auth";

type GigStatus = Database["public"]["Enums"]["gig_status"];
type VerificationStatus = Database["public"]["Enums"]["verification_status"];

export type AdminBookingsListResult =
  | { status: "ok"; data: AdminBookingsListData }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "error" };

export interface AdminBookingPackageDetail {
  id: string;
  name: string;
  price: number;
  hours: number;
  numPhotographers: number;
  editedPhotos: number;
  deliveryDays: number;
  deliveryTime: string;
  addons: PackageAddon[];
}

export interface AdminBookingSourceGigDetail {
  id: string;
  title: string;
  eventType: string;
  eventDate: string;
  eventDateLabel: string;
  city: string;
  hours: number | null;
  budgetMin: number | null;
  budgetMax: number | null;
  description: string | null;
  bidDeadline: string;
  status: GigStatus;
  bidCount: number;
  awardedBidPrice: number | null;
  awardedBidMessage: string | null;
  createdAt: string;
}

export interface AdminBookingDetail {
  id: string;
  status: DbBookingStatus;
  canCancel: boolean;
  eventType: string;
  eventDate: string;
  eventDateLabel: string;
  startTime: string | null;
  startTimeLabel: string | null;
  location: string;
  durationHours: number | null;
  guests: number | null;
  requirements: string | null;
  /** Strictly derived from linked `packages.price` on the server; falls back to `budget` labelled as budget. */
  amountKind: BookingAmountKind;
  displayAmountPkr: number | null;
  packagePrice: number | null;
  budget: number | null;
  storedBookingPrice: number | null;
  depositAmount: number | null;
  client: {
    id: string | null;
    name: string;
    businessName: string | null;
    city: string | null;
    phone: string | null;
  };
  photographer: {
    id: string | null;
    name: string;
    city: string | null;
    phone: string | null;
    verificationStatus: VerificationStatus | null;
  };
  package: AdminBookingPackageDetail | null;
  proposedDate: string | null;
  proposedDateLabel: string | null;
  proposedPackage: AdminBookingPackageDetail | null;
  proposalNote: string | null;
  cancellationReason: string | null;
  cancelledById: string | null;
  cancelledByName: string | null;
  cancelledByRole: UserRole | null;
  cancelledAt: string | null;
  sourceGigId: string | null;
  sourceGig: AdminBookingSourceGigDetail | null;
  createdAt: string;
  updatedAt: string;
}

export type AdminBookingDetailResult =
  | { status: "ok"; data: AdminBookingDetail }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "not-found" }
  | { status: "error" };

export type AdminCancelBookingOutcome =
  | {
      ok: true;
      bookingId: string;
      status: "cancelled";
      cancellationReason: string;
      cancelledAt: string | null;
      photographerId: string | null;
      availabilityReleased: boolean;
    }
  | {
      ok: false;
      reason:
        | "signed-out"
        | "forbidden"
        | "invalid"
        | "not-found"
        | "invalid-transition"
        | "error";
      error: string;
      fieldErrors?: Partial<Record<"bookingId" | "cancellationReason", string>>;
    };

const uuidSchema = z.string().uuid();

function mapPackageRow(row: {
  id: string;
  name: string;
  price: number;
  hours: number;
  num_photographers: number;
  edited_photos: number;
  delivery_days: number;
  addons: unknown;
}): AdminBookingPackageDetail {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    hours: row.hours,
    numPhotographers: row.num_photographers,
    editedPhotos: row.edited_photos,
    deliveryDays: row.delivery_days,
    deliveryTime: formatDeliveryDays(row.delivery_days),
    addons: parsePackageAddons(row.addons),
  };
}

/**
 * Lists bookings for `/admin/bookings` with server-side search by client or
 * photographer name, status & event-date-range filters, 20-per-page pagination,
 * and tab counts across every `booking_status` enum value.
 *
 * Price comes strictly from the linked `packages` row on the server; when no
 * package is linked, `amountKind` is `"budget"` and `displayAmountPkr` holds
 * `bookings.budget` so the UI labels it explicitly as Budget.
 */
export async function listAdminBookings(
  rawSearchParams: Record<string, string | string[] | undefined> = {}
): Promise<AdminBookingsListResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  const filters = parseAdminBookingsSearchParams(rawSearchParams);
  const { supabase } = auth;

  const [listRes, countsRes] = await Promise.all([
    supabase.rpc("admin_list_bookings", {
      p_search: filters.q || undefined,
      p_status: filters.status === "all" ? undefined : filters.status,
      p_date_from: filters.from || undefined,
      p_date_to: filters.to || undefined,
      p_page: filters.page,
      p_page_size: ADMIN_BOOKINGS_PAGE_SIZE,
    }),
    supabase.rpc("admin_booking_status_counts"),
  ]);

  if (listRes.error || countsRes.error) {
    return { status: "error" };
  }

  const rows = listRes.data ?? [];
  const countRow = Array.isArray(countsRes.data)
    ? countsRes.data[0]
    : countsRes.data;

  const counts: Record<BookingStatusTab, number> = {
    all: Number(countRow?.all_count ?? 0),
    requested: Number(countRow?.requested_count ?? 0),
    accepted: Number(countRow?.accepted_count ?? 0),
    deposit_paid: Number(countRow?.deposit_paid_count ?? 0),
    shoot_done: Number(countRow?.shoot_done_count ?? 0),
    delivered: Number(countRow?.delivered_count ?? 0),
    completed: Number(countRow?.completed_count ?? 0),
    rejected: Number(countRow?.rejected_count ?? 0),
    cancelled: Number(countRow?.cancelled_count ?? 0),
  };

  let totalCount = rows.length > 0 ? Number(rows[0].total_count ?? 0) : 0;

  if (rows.length === 0 && filters.page > 1) {
    const checkRes = await supabase.rpc("admin_list_bookings", {
      p_search: filters.q || undefined,
      p_status: filters.status === "all" ? undefined : filters.status,
      p_date_from: filters.from || undefined,
      p_date_to: filters.to || undefined,
      p_page: 1,
      p_page_size: 1,
    });
    if (!checkRes.error && checkRes.data && checkRes.data.length > 0) {
      totalCount = Number(checkRes.data[0].total_count ?? 0);
    }
  }

  const totalPages = Math.max(
    1,
    Math.ceil(totalCount / ADMIN_BOOKINGS_PAGE_SIZE)
  );

  const items: AdminBookingListItem[] = rows.map((row) => {
    const hasLinkedPackage = Boolean(
      row.package_id && row.package_price !== null
    );
    const amountKind: BookingAmountKind = hasLinkedPackage
      ? "package"
      : row.budget !== null
      ? "budget"
      : "none";
    const displayAmountPkr = hasLinkedPackage ? row.package_price : row.budget;

    return {
      id: row.id,
      clientId: row.client_id,
      clientName: partyName(row.client_id, row.client_name),
      clientBusinessName: row.client_business_name ?? null,
      photographerId: row.photographer_id,
      photographerName: partyName(row.photographer_id, row.photographer_name),
      eventType: row.event_type,
      eventDate: row.event_date,
      location: row.location,
      packageId: row.package_id,
      packageName: row.package_name ?? null,
      packagePrice: hasLinkedPackage ? row.package_price : null,
      budget: row.budget,
      amountKind,
      displayAmountPkr,
      depositAmount: row.deposit_amount,
      status: row.status,
      sourceGigId: row.source_gig_id,
      createdAt: row.created_at,
    };
  });

  return {
    status: "ok",
    data: {
      items,
      counts,
      filters,
      totalCount,
      page: filters.page,
      pageSize: ADMIN_BOOKINGS_PAGE_SIZE,
      totalPages,
    },
  };
}

/**
 * Loads one booking in full for `/admin/bookings/[id]`, including all booking
 * fields, requirements, linked package (with server price), counter-proposal
 * metadata, cancellation audit, and the source gig when `source_gig_id` is set.
 */
export async function loadAdminBookingDetail(
  bookingId: string
): Promise<AdminBookingDetailResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  if (!uuidSchema.safeParse(bookingId).success) {
    return { status: "not-found" };
  }

  const { supabase } = auth;

  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .select(
      "id, client_id, photographer_id, package_id, event_type, event_date, start_time, location, duration_hours, guests, budget, price, deposit_amount, requirements, status, proposed_date, proposed_package_id, proposal_note, cancellation_reason, cancelled_by, cancelled_at, source_gig_id, created_at, updated_at"
    )
    .eq("id", bookingId)
    .maybeSingle();

  if (bookingError) return { status: "error" };
  if (!booking) return { status: "not-found" };

  const profileIds = Array.from(
    new Set(
      [booking.client_id, booking.photographer_id, booking.cancelled_by].filter(
        (id): id is string => Boolean(id)
      )
    )
  );
  const packageIds = Array.from(
    new Set(
      [booking.package_id, booking.proposed_package_id].filter(
        (id): id is string => Boolean(id)
      )
    )
  );

  const [profilesRes, phProfileRes, packagesRes, sourceGigRes, sourceGigBidsRes] =
    await Promise.all([
      profileIds.length > 0
        ? supabase
            .from("profiles")
            .select("id, role, full_name, business_name, city, phone")
            .in("id", profileIds)
        : Promise.resolve({ data: [], error: null }),
      booking.photographer_id
        ? supabase
            .from("photographer_profiles")
            .select("verification_status")
            .eq("profile_id", booking.photographer_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      packageIds.length > 0
        ? supabase
            .from("packages")
            .select(
              "id, name, price, hours, num_photographers, edited_photos, delivery_days, addons"
            )
            .in("id", packageIds)
        : Promise.resolve({ data: [], error: null }),
      booking.source_gig_id
        ? supabase
            .from("gigs")
            .select(
              "id, title, event_type, event_date, city, hours, budget_min, budget_max, description, bid_deadline, status, created_at"
            )
            .eq("id", booking.source_gig_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      booking.source_gig_id
        ? supabase
            .from("bids")
            .select("id, price, status, message")
            .eq("gig_id", booking.source_gig_id)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (
    profilesRes.error ||
    phProfileRes.error ||
    packagesRes.error ||
    sourceGigRes.error ||
    sourceGigBidsRes.error
  ) {
    return { status: "error" };
  }

  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p])
  );
  const packageMap = new Map(
    (packagesRes.data ?? []).map((pkg) => [pkg.id, mapPackageRow(pkg)])
  );

  const clientProfile = booking.client_id
    ? profileMap.get(booking.client_id)
    : undefined;
  const photographerProfile = booking.photographer_id
    ? profileMap.get(booking.photographer_id)
    : undefined;
  const cancelledByProfile = booking.cancelled_by
    ? profileMap.get(booking.cancelled_by)
    : undefined;

  const linkedPackage = booking.package_id
    ? packageMap.get(booking.package_id) ?? null
    : null;
  const proposedPackage = booking.proposed_package_id
    ? packageMap.get(booking.proposed_package_id) ?? null
    : null;

  // Price comes strictly from the linked package on the server; otherwise show budget labelled as budget.
  const amountKind: BookingAmountKind = linkedPackage
    ? "package"
    : booking.budget !== null
    ? "budget"
    : "none";
  const displayAmountPkr = linkedPackage ? linkedPackage.price : booking.budget;
  const effectiveDeposit =
    booking.deposit_amount ??
    (linkedPackage ? calculateDepositAmount(linkedPackage.price) : null);

  let sourceGig: AdminBookingSourceGigDetail | null = null;
  if (sourceGigRes.data) {
    const g = sourceGigRes.data;
    const bids = sourceGigBidsRes.data ?? [];
    const awardedBid = bids.find((b) => b.status === "awarded") ?? null;
    sourceGig = {
      id: g.id,
      title: g.title,
      eventType: g.event_type,
      eventDate: g.event_date,
      eventDateLabel: formatIsoDateHuman(g.event_date, "long"),
      city: g.city,
      hours: g.hours,
      budgetMin: g.budget_min,
      budgetMax: g.budget_max,
      description: g.description,
      bidDeadline: g.bid_deadline,
      status: g.status,
      bidCount: bids.length,
      awardedBidPrice: awardedBid?.price ?? null,
      awardedBidMessage: awardedBid?.message ?? null,
      createdAt: g.created_at,
    };
  }

  return {
    status: "ok",
    data: {
      id: booking.id,
      status: booking.status,
      canCancel: canAdminCancelBooking(booking.status),
      eventType: booking.event_type,
      eventDate: booking.event_date,
      eventDateLabel: formatIsoDateHuman(booking.event_date, "long"),
      startTime: booking.start_time,
      startTimeLabel: booking.start_time
        ? formatSqlTimeHuman(booking.start_time)
        : null,
      location: booking.location,
      durationHours: booking.duration_hours ?? linkedPackage?.hours ?? null,
      guests: booking.guests,
      requirements: booking.requirements?.trim() || null,
      amountKind,
      displayAmountPkr,
      packagePrice: linkedPackage?.price ?? null,
      budget: booking.budget,
      storedBookingPrice: booking.price,
      depositAmount: effectiveDeposit,
      client: {
        id: booking.client_id,
        name: partyName(
          booking.client_id,
          clientProfile?.full_name || clientProfile?.business_name
        ),
        businessName: clientProfile?.business_name?.trim() || null,
        city: clientProfile?.city?.trim() || null,
        phone: clientProfile?.phone?.trim() || null,
      },
      photographer: {
        id: booking.photographer_id,
        name: partyName(booking.photographer_id, photographerProfile?.full_name),
        city: photographerProfile?.city?.trim() || null,
        phone: photographerProfile?.phone?.trim() || null,
        verificationStatus: phProfileRes.data?.verification_status ?? null,
      },
      package: linkedPackage,
      proposedDate: booking.proposed_date,
      proposedDateLabel: booking.proposed_date
        ? formatIsoDateHuman(booking.proposed_date, "long")
        : null,
      proposedPackage,
      proposalNote: booking.proposal_note?.trim() || null,
      cancellationReason: booking.cancellation_reason?.trim() || null,
      cancelledById: booking.cancelled_by,
      cancelledByName: booking.cancelled_by
        ? partyName(booking.cancelled_by, cancelledByProfile?.full_name)
        : null,
      cancelledByRole: cancelledByProfile?.role ?? null,
      cancelledAt: booking.cancelled_at,
      sourceGigId: booking.source_gig_id,
      sourceGig,
      createdAt: booking.created_at,
      updatedAt: booking.updated_at,
    },
  };
}

/**
 * Cancels a booking on behalf of an authenticated admin.
 *
 * Flow:
 *   1. Verifies `requireAdmin()`.
 *   2. Validates input with `adminCancelBookingSchema`.
 *   3. Checks `validateBookingTransition({ from, to: "cancelled", actor: "admin" })`
 *      from `lib/booking/transitions.ts`.
 *   4. Updates through the admin's authenticated Supabase client so RLS
 *      (`"bookings: admins update"`), `enforce_booking_update()` (0017), and
 *      `sync_availability_on_booking()` (0007, frees the booked calendar date)
 *      all execute in one transaction.
 *   5. Fires non-blocking notifications + emails to BOTH client and photographer.
 */
export async function cancelBookingAsAdmin(
  input: unknown
): Promise<AdminCancelBookingOutcome> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? {
          ok: false,
          reason: "signed-out",
          error: "Your session has ended. Sign in as an admin to continue.",
        }
      : {
          ok: false,
          reason: "forbidden",
          error: "Forbidden. Admin access is required.",
        };
  }

  const parsed = adminCancelBookingSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<
      Record<"bookingId" | "cancellationReason", string>
    > = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (
        (key === "bookingId" || key === "cancellationReason") &&
        !fieldErrors[key]
      ) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      reason: "invalid",
      error:
        fieldErrors.cancellationReason ??
        fieldErrors.bookingId ??
        "Enter a valid cancellation reason.",
      fieldErrors,
    };
  }

  const { supabase, user } = auth;
  const { bookingId, cancellationReason } = parsed.data;

  const { data: existing, error: fetchError } = await supabase
    .from("bookings")
    .select(
      "id, client_id, photographer_id, event_type, event_date, location, status"
    )
    .eq("id", bookingId)
    .maybeSingle();

  if (fetchError) {
    return {
      ok: false,
      reason: "error",
      error: "Something went wrong on our side. Try again in a moment.",
    };
  }

  if (!existing) {
    return {
      ok: false,
      reason: "not-found",
      error: "Booking not found.",
    };
  }

  const check = validateBookingTransition({
    from: existing.status,
    to: "cancelled",
    actor: "admin",
  });

  if (!check.valid) {
    return {
      ok: false,
      reason: "invalid-transition",
      error: check.error,
    };
  }

  const wasCommitted = COMMITTED_BOOKING_STATUSES.includes(existing.status);

  const { data: updated, error: updateError } = await supabase
    .from("bookings")
    .update({
      status: "cancelled",
      cancellation_reason: cancellationReason,
      cancelled_by: user.id,
    })
    .eq("id", existing.id)
    .select("id, status, cancellation_reason, cancelled_at")
    .single();

  if (updateError || !updated) {
    return {
      ok: false,
      reason: "error",
      error:
        updateError?.message ||
        "Could not cancel this booking. Try again in a moment.",
    };
  }

  // Non-blocking notifications + emails to BOTH client and photographer.
  notifyAdminBookingCancelled({
    bookingId: existing.id,
    clientId: existing.client_id,
    photographerId: existing.photographer_id,
    adminUserId: user.id,
    eventType: existing.event_type,
    eventDate: formatIsoDateHuman(existing.event_date, "long"),
    location: existing.location,
    reason: updated.cancellation_reason ?? cancellationReason,
  });

  return {
    ok: true,
    bookingId: existing.id,
    status: "cancelled",
    cancellationReason: updated.cancellation_reason ?? cancellationReason,
    cancelledAt: updated.cancelled_at,
    photographerId: existing.photographer_id,
    availabilityReleased: wasCommitted,
  };
}
