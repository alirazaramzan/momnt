import "server-only";

import { z } from "zod";
import type { UserRole } from "@/lib/auth/roles";
import type { DbBookingStatus } from "@/lib/booking/transitions";
import type { Database } from "@/lib/database.types";
import { notifyAdminGigClosedEmails } from "@/lib/email/notifications";
import { partyName } from "@/lib/profiles/display";
import {
  ADMIN_GIGS_PAGE_SIZE,
  ADMIN_GIG_SIGNED_URL_TTL_SECONDS,
  adminCloseGigSchema,
  deriveEffectiveGigStatus,
  parseAdminGigsSearchParams,
  type AdminGigListItem,
  type AdminGigsListData,
  type GigStatusTab,
} from "@/lib/validators/admin-gigs";
import { formatIsoDateHuman } from "@/lib/validators/booking";
import type { DbBidStatus, DbGigStatus } from "@/lib/validators/gigs";
import { requireAdmin } from "@/lib/verification/admin-auth";

type VerificationStatus = Database["public"]["Enums"]["verification_status"];

export type AdminGigsListResult =
  | { status: "ok"; data: AdminGigsListData }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "error" };

export interface AdminGigReferenceImage {
  path: string;
  name: string;
  signedUrl: string | null;
}

export interface AdminGigBidItem {
  id: string;
  photographerId: string | null;
  photographerName: string;
  photographerCity: string | null;
  photographerVerificationStatus: VerificationStatus | null;
  price: number;
  message: string | null;
  status: DbBidStatus;
  packageId: string | null;
  packageName: string | null;
  packagePrice: number | null;
  portfolioSamples: Array<{
    id: string;
    publicUrl: string;
    caption: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface AdminGigLinkedBooking {
  id: string;
  status: DbBookingStatus;
  eventType: string;
  eventDate: string;
  eventDateLabel: string;
  location: string;
  price: number | null;
  depositAmount: number | null;
  clientId: string | null;
  clientName: string;
  photographerId: string | null;
  photographerName: string;
  createdAt: string;
}

export interface AdminGigDetail {
  id: string;
  title: string;
  eventType: string;
  city: string;
  eventDate: string;
  eventDateLabel: string;
  hours: number | null;
  budgetMin: number | null;
  budgetMax: number | null;
  description: string | null;
  bidDeadline: string;
  /** Effective status: an open gig past `bidDeadline` is shown as `"expired"`. */
  status: DbGigStatus;
  storedStatus: DbGigStatus;
  canClose: boolean;
  poster: {
    id: string | null;
    name: string;
    businessName: string | null;
    city: string | null;
    phone: string | null;
  };
  referenceImages: AdminGigReferenceImage[];
  signedUrlExpiresInSeconds: number;
  signedUrlGeneratedAt: string;
  bids: AdminGigBidItem[];
  linkedBooking: AdminGigLinkedBooking | null;
  createdAt: string;
  updatedAt: string;
}

export type AdminGigDetailResult =
  | { status: "ok"; data: AdminGigDetail }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "not-found" }
  | { status: "error" };

export type AdminCloseGigOutcome =
  | {
      ok: true;
      gigId: string;
      status: "closed";
      rejectedBidCount: number;
      reason: string;
    }
  | {
      ok: false;
      reason:
        | "signed-out"
        | "forbidden"
        | "invalid"
        | "not-found"
        | "not-open"
        | "error";
      error: string;
      fieldErrors?: Partial<Record<"gigId" | "reason", string>>;
    };

export type AdminRefreshGigRefsOutcome =
  | {
      ok: true;
      referenceImages: AdminGigReferenceImage[];
      expiresInSeconds: number;
      generatedAt: string;
    }
  | { ok: false; error: string };

const uuidSchema = z.string().uuid();

function fileNameFromPath(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

async function signGigReferenceImages(
  supabase: Awaited<ReturnType<typeof requireAdmin>> extends infer R
    ? R extends { ok: true; supabase: infer S }
      ? S
      : never
    : never,
  paths: string[]
): Promise<AdminGigReferenceImage[]> {
  if (paths.length === 0) return [];
  const bucket = supabase.storage.from("gig-references");
  return Promise.all(
    paths.map(async (storagePath) => {
      const { data } = await bucket.createSignedUrl(
        storagePath,
        ADMIN_GIG_SIGNED_URL_TTL_SECONDS
      );
      return {
        path: storagePath,
        name: fileNameFromPath(storagePath),
        signedUrl: data?.signedUrl ?? null,
      };
    })
  );
}

/**
 * Lists gigs for `/admin/gigs` with server-side search by title or poster name,
 * status / city / event-type filters, 20-per-page pagination, and tab counts
 * across `all`, `open`, `closed`, `awarded`, and `expired`.
 *
 * Open gigs past their `bid_deadline` always appear and count as `expired`.
 */
export async function listAdminGigs(
  rawSearchParams: Record<string, string | string[] | undefined> = {}
): Promise<AdminGigsListResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  const filters = parseAdminGigsSearchParams(rawSearchParams);
  const { supabase } = auth;

  const [listRes, countsRes] = await Promise.all([
    supabase.rpc("admin_list_gigs", {
      p_search: filters.q || undefined,
      p_status: filters.status === "all" ? undefined : filters.status,
      p_city: filters.city === "all" ? undefined : filters.city,
      p_event_type: filters.eventType === "all" ? undefined : filters.eventType,
      p_page: filters.page,
      p_page_size: ADMIN_GIGS_PAGE_SIZE,
    }),
    supabase.rpc("admin_gig_status_counts"),
  ]);

  if (listRes.error || countsRes.error) {
    return { status: "error" };
  }

  const rows = listRes.data ?? [];
  const countRow = Array.isArray(countsRes.data)
    ? countsRes.data[0]
    : countsRes.data;

  const counts: Record<GigStatusTab, number> = {
    all: Number(countRow?.all_count ?? 0),
    open: Number(countRow?.open_count ?? 0),
    closed: Number(countRow?.closed_count ?? 0),
    awarded: Number(countRow?.awarded_count ?? 0),
    expired: Number(countRow?.expired_count ?? 0),
  };

  let totalCount = rows.length > 0 ? Number(rows[0].total_count ?? 0) : 0;

  if (rows.length === 0 && filters.page > 1) {
    const checkRes = await supabase.rpc("admin_list_gigs", {
      p_search: filters.q || undefined,
      p_status: filters.status === "all" ? undefined : filters.status,
      p_city: filters.city === "all" ? undefined : filters.city,
      p_event_type: filters.eventType === "all" ? undefined : filters.eventType,
      p_page: 1,
      p_page_size: 1,
    });
    if (!checkRes.error && checkRes.data && checkRes.data.length > 0) {
      totalCount = Number(checkRes.data[0].total_count ?? 0);
    }
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / ADMIN_GIGS_PAGE_SIZE));

  const items: AdminGigListItem[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    clientId: row.client_id,
    posterName: partyName(row.client_id, row.poster_name),
    posterBusinessName: row.poster_business_name ?? null,
    eventType: row.event_type,
    city: row.city,
    eventDate: row.event_date,
    budgetMin: row.budget_min,
    budgetMax: row.budget_max,
    bidDeadline: row.bid_deadline,
    bidCount: Number(row.bid_count ?? 0),
    status: deriveEffectiveGigStatus(row.status, row.bid_deadline),
    createdAt: row.created_at,
  }));

  return {
    status: "ok",
    data: {
      items,
      counts,
      filters,
      totalCount,
      page: filters.page,
      pageSize: ADMIN_GIGS_PAGE_SIZE,
      totalPages,
    },
  };
}

/**
 * Loads one gig in full for `/admin/gigs/[id]`, including description,
 * short-lived signed URLs (120s) for `gig-references`, all bids, and the
 * linked booking if the gig was awarded.
 */
export async function loadAdminGigDetail(
  gigId: string
): Promise<AdminGigDetailResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  if (!uuidSchema.safeParse(gigId).success) {
    return { status: "not-found" };
  }

  const { supabase } = auth;

  const { data: gig, error: gigError } = await supabase
    .from("gigs")
    .select(
      "id, client_id, title, event_type, event_date, city, hours, budget_min, budget_max, description, bid_deadline, status, reference_images, created_at, updated_at"
    )
    .eq("id", gigId)
    .maybeSingle();

  if (gigError) return { status: "error" };
  if (!gig) return { status: "not-found" };

  const [posterRes, bidsRes, linkedBookingRes, referenceImages] =
    await Promise.all([
      gig.client_id
        ? supabase
            .from("profiles")
            .select("id, full_name, business_name, city, phone")
            .eq("id", gig.client_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("bids")
        .select(
          "id, photographer_id, price, message, package_id, status, portfolio_image_ids, created_at, updated_at"
        )
        .eq("gig_id", gig.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("bookings")
        .select(
          "id, client_id, photographer_id, event_type, event_date, location, price, deposit_amount, status, created_at"
        )
        .eq("source_gig_id", gig.id)
        .maybeSingle(),
      signGigReferenceImages(supabase, gig.reference_images ?? []),
    ]);

  if (posterRes.error || bidsRes.error || linkedBookingRes.error) {
    return { status: "error" };
  }

  const bidRows = bidsRes.data ?? [];
  const linkedBookingRow = linkedBookingRes.data;

  const photographerIds = Array.from(
    new Set(
      [
        ...bidRows.map((b) => b.photographer_id),
        linkedBookingRow?.photographer_id ?? null,
      ].filter((id): id is string => Boolean(id))
    )
  );
  const packageIds = Array.from(
    new Set(
      bidRows
        .map((b) => b.package_id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const portfolioImageIds = Array.from(
    new Set(bidRows.flatMap((b) => b.portfolio_image_ids ?? []))
  );

  const [phProfilesRes, phMetaRes, packagesRes, portfolioRes] =
    await Promise.all([
      photographerIds.length > 0
        ? supabase
            .from("profiles")
            .select("id, full_name, city")
            .in("id", photographerIds)
        : Promise.resolve({ data: [], error: null }),
      photographerIds.length > 0
        ? supabase
            .from("photographer_profiles")
            .select("profile_id, verification_status")
            .in("profile_id", photographerIds)
        : Promise.resolve({ data: [], error: null }),
      packageIds.length > 0
        ? supabase
            .from("packages")
            .select("id, name, price")
            .in("id", packageIds)
        : Promise.resolve({ data: [], error: null }),
      portfolioImageIds.length > 0
        ? supabase
            .from("portfolio_images")
            .select("id, storage_path, caption")
            .in("id", portfolioImageIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (
    phProfilesRes.error ||
    phMetaRes.error ||
    packagesRes.error ||
    portfolioRes.error
  ) {
    return { status: "error" };
  }

  const phProfileMap = new Map(
    (phProfilesRes.data ?? []).map((p) => [p.id, p])
  );
  const phMetaMap = new Map(
    (phMetaRes.data ?? []).map((p) => [p.profile_id, p.verification_status])
  );
  const packageMap = new Map(
    (packagesRes.data ?? []).map((pkg) => [pkg.id, pkg])
  );

  const portfolioBucket = supabase.storage.from("portfolio");
  const portfolioMap = new Map(
    (portfolioRes.data ?? []).map((img) => [
      img.id,
      {
        id: img.id,
        publicUrl: portfolioBucket.getPublicUrl(img.storage_path).data.publicUrl,
        caption: img.caption,
      },
    ])
  );

  const bids: AdminGigBidItem[] = bidRows.map((b) => {
    const ph = b.photographer_id
      ? phProfileMap.get(b.photographer_id)
      : undefined;
    const pkg = b.package_id ? packageMap.get(b.package_id) : undefined;
    const samples = (b.portfolio_image_ids ?? [])
      .map((id) => portfolioMap.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    return {
      id: b.id,
      photographerId: b.photographer_id,
      photographerName: partyName(b.photographer_id, ph?.full_name),
      photographerCity: ph?.city?.trim() || null,
      photographerVerificationStatus: b.photographer_id
        ? phMetaMap.get(b.photographer_id) ?? null
        : null,
      price: b.price,
      message: b.message?.trim() || null,
      status: b.status,
      packageId: b.package_id,
      packageName: pkg?.name ?? null,
      packagePrice: pkg?.price ?? null,
      portfolioSamples: samples,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
    };
  });

  const poster = posterRes.data;
  const posterName = partyName(
    gig.client_id,
    poster?.full_name || poster?.business_name
  );

  const linkedBooking: AdminGigLinkedBooking | null = linkedBookingRow
    ? {
        id: linkedBookingRow.id,
        status: linkedBookingRow.status,
        eventType: linkedBookingRow.event_type,
        eventDate: linkedBookingRow.event_date,
        eventDateLabel: formatIsoDateHuman(linkedBookingRow.event_date, "long"),
        location: linkedBookingRow.location,
        price: linkedBookingRow.price,
        depositAmount: linkedBookingRow.deposit_amount,
        clientId: linkedBookingRow.client_id,
        clientName:
          linkedBookingRow.client_id === gig.client_id
            ? posterName
            : partyName(linkedBookingRow.client_id, null),
        photographerId: linkedBookingRow.photographer_id,
        photographerName: partyName(
          linkedBookingRow.photographer_id,
          linkedBookingRow.photographer_id
            ? phProfileMap.get(linkedBookingRow.photographer_id)?.full_name
            : null
        ),
        createdAt: linkedBookingRow.created_at,
      }
    : null;

  const effectiveStatus = deriveEffectiveGigStatus(gig.status, gig.bid_deadline);

  return {
    status: "ok",
    data: {
      id: gig.id,
      title: gig.title,
      eventType: gig.event_type,
      city: gig.city,
      eventDate: gig.event_date,
      eventDateLabel: formatIsoDateHuman(gig.event_date, "long"),
      hours: gig.hours,
      budgetMin: gig.budget_min,
      budgetMax: gig.budget_max,
      description: gig.description?.trim() || null,
      bidDeadline: gig.bid_deadline,
      status: effectiveStatus,
      storedStatus: gig.status,
      canClose: effectiveStatus === "open",
      poster: {
        id: gig.client_id,
        name: posterName,
        businessName: poster?.business_name?.trim() || null,
        city: poster?.city?.trim() || null,
        phone: poster?.phone?.trim() || null,
      },
      referenceImages,
      signedUrlExpiresInSeconds: ADMIN_GIG_SIGNED_URL_TTL_SECONDS,
      signedUrlGeneratedAt: new Date().toISOString(),
      bids,
      linkedBooking,
      createdAt: gig.created_at,
      updatedAt: gig.updated_at,
    },
  };
}

/**
 * Generates fresh short-lived (120s) signed URLs for a gig's private
 * `gig-references` images. Strictly admin-only.
 */
export async function refreshAdminGigReferenceUrls(
  gigId: string
): Promise<AdminRefreshGigRefsOutcome> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return {
      ok: false,
      error:
        auth.reason === "signed-out"
          ? "Your session has ended. Sign in as an admin to continue."
          : "Forbidden. Admin access is required.",
    };
  }

  if (!uuidSchema.safeParse(gigId).success) {
    return { ok: false, error: "Invalid gig ID." };
  }

  const { supabase } = auth;
  const { data: gig, error } = await supabase
    .from("gigs")
    .select("reference_images")
    .eq("id", gigId)
    .maybeSingle();

  if (error || !gig) {
    return { ok: false, error: "Gig not found." };
  }

  const referenceImages = await signGigReferenceImages(
    supabase,
    gig.reference_images ?? []
  );

  return {
    ok: true,
    referenceImages,
    expiresInSeconds: ADMIN_GIG_SIGNED_URL_TTL_SECONDS,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Closes an open gig as fake or abusive in one database transaction via
 * `public.admin_close_gig(p_gig_id, p_reason)`.
 *
 * - Never hard-deletes the gig.
 * - Refuses awarded, closed, or expired gigs.
 * - Sets gig status to `closed` and all pending bids (`submitted`, `shortlisted`)
 *   to `rejected`.
 * - Inserts `gig_closed_by_admin` notifications with `reason` in `payload` for
 *   both the owner and affected bidders inside the same SQL transaction, then
 *   dispatches non-blocking emails.
 */
export async function closeGigAsAdmin(
  input: unknown
): Promise<AdminCloseGigOutcome> {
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

  const parsed = adminCloseGigSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<"gigId" | "reason", string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "gigId" || key === "reason") && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      reason: "invalid",
      error:
        fieldErrors.reason ??
        fieldErrors.gigId ??
        "Enter a valid reason for closing this gig.",
      fieldErrors,
    };
  }

  const { supabase } = auth;
  const { gigId, reason } = parsed.data;

  const { data, error } = await supabase.rpc("admin_close_gig", {
    p_gig_id: gigId,
    p_reason: reason,
  });

  if (error) {
    const msg = error.message || "Could not close this gig. Try again in a moment.";
    if (error.code === "P0002") {
      return { ok: false, reason: "not-found", error: "Gig not found." };
    }
    if (error.code === "22023") {
      return { ok: false, reason: "not-open", error: msg };
    }
    if (error.code === "42501") {
      return { ok: false, reason: "forbidden", error: "Forbidden. Admin access is required." };
    }
    return { ok: false, reason: "error", error: msg };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      ok: false,
      reason: "error",
      error: "Could not close this gig. Try again in a moment.",
    };
  }

  // Non-blocking emails to owner and affected bidders (notifications already saved in SQL tx).
  notifyAdminGigClosedEmails({
    gigId: row.gig_id,
    gigTitle: row.gig_title,
    clientId: row.client_id,
    rejectedPhotographerIds: row.rejected_photographer_ids ?? [],
    reason: row.reason,
  });

  return {
    ok: true,
    gigId: row.gig_id,
    status: "closed",
    rejectedBidCount: Number(row.rejected_bid_count ?? 0),
    reason: row.reason,
  };
}
