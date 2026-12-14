import "server-only";

import type { Database } from "@/lib/database.types";
import { partyName } from "@/lib/profiles/display";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatIsoDateHuman } from "@/lib/validators/booking";
import {
  formatDeadlineCountdown,
  formatResponseTimeHours,
  gigBoardFilterSchema,
  resolveGigBudgetBounds,
  type DbBidStatus,
  type DbGigStatus,
  type GigBudgetPreset,
} from "@/lib/validators/gigs";
import { formatDeliveryDays } from "@/lib/validators/packages";

type VerificationStatus = Database["public"]["Enums"]["verification_status"];
type UserRole = Database["public"]["Enums"]["user_role"];

export interface SignedReferenceImage {
  path: string;
  url: string;
  name: string;
}

export interface BidPackageOption {
  id: string;
  name: string;
  price: number;
  hours: number;
  numPhotographers: number;
  editedPhotos: number;
  deliveryDays: number;
  deliveryLabel: string;
}

export interface BidPortfolioSample {
  id: string;
  storagePath: string;
  publicUrl: string;
  caption: string;
}

export interface OwnBidSummary {
  id: string;
  gigId: string;
  price: number;
  message: string;
  packageId: string | null;
  packageName: string | null;
  portfolioImageIds: string[];
  portfolioSamples: BidPortfolioSample[];
  status: DbBidStatus;
  createdAt: string;
  updatedAt: string;
}

export interface GigBoardItem {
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
  bidDeadlineLabel: string;
  countdownLabel: string;
  isExpired: boolean;
  status: DbGigStatus;
  clientDisplayName: string;
  referenceImages: SignedReferenceImage[];
  ownBid: OwnBidSummary | null;
  createdAt: string;
}

export interface PhotographerOwnBidItem {
  id: string;
  gigId: string;
  gigTitle: string;
  eventType: string;
  eventDate: string;
  eventDateLabel: string;
  city: string;
  hours: number | null;
  gigStatus: DbGigStatus;
  bidDeadline: string;
  countdownLabel: string;
  canEdit: boolean;
  price: number;
  message: string;
  packageId: string | null;
  packageName: string | null;
  portfolioSamples: BidPortfolioSample[];
  status: DbBidStatus;
  bookingId: string | null;
  createdAt: string;
}

export interface ClientGigSummary {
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
  bidDeadlineLabel: string;
  countdownLabel: string;
  status: DbGigStatus;
  bidCount: number;
  shortlistedCount: number;
  awardedBookingId: string | null;
  createdAt: string;
}

export type BidDateAvailability = "free" | "unavailable" | "booked";

export interface CompareBidItem {
  id: string;
  gigId: string;
  photographerId: string | null;
  photographerName: string;
  photographerCity: string | null;
  photographerAvatarUrl: string | null;
  photographerVerified: boolean;
  price: number;
  message: string;
  status: DbBidStatus;
  rating: number | null;
  reviewCount: number;
  responseTimeLabel: string;
  availabilityOnDate: BidDateAvailability;
  packageSummary: BidPackageOption | null;
  portfolioSamples: BidPortfolioSample[];
  createdAt: string;
}

export interface ClientGigCompareData {
  gig: {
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
    bidDeadlineLabel: string;
    countdownLabel: string;
    status: DbGigStatus;
    referenceImages: SignedReferenceImage[];
    awardedBookingId: string | null;
    createdAt: string;
  };
  bids: CompareBidItem[];
}

export async function expireOverdueGigsSafe(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<void> {
  try {
    await supabase.rpc("expire_overdue_gigs");
  } catch {
    // Non-fatal: gig_open_for_bids() still enforces bid_deadline > now() in RLS.
  }
}

async function resolveClientDisplayNames(
  clientIds: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const uniqueIds = Array.from(new Set(clientIds.filter(Boolean)));
  if (uniqueIds.length === 0) return map;

  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("profiles")
      .select("id, full_name, business_name")
      .in("id", uniqueIds);

    for (const row of data ?? []) {
      const label =
        row.business_name?.trim() ||
        row.full_name?.trim() ||
        "Momnt client";
      map.set(row.id, label);
    }
  } catch {
    // Leave map sparse; caller falls back to "Momnt client".
  }

  return map;
}

async function signGigReferenceImages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  paths: string[]
): Promise<SignedReferenceImage[]> {
  const cleanPaths = paths.filter((p) => typeof p === "string" && p.length > 0);
  if (cleanPaths.length === 0) return [];

  try {
    const { data, error } = await supabase.storage
      .from("gig-references")
      .createSignedUrls(cleanPaths, 3600);

    if (error || !data) return [];

    return data
      .map((entry, idx) => {
        const path = entry.path ?? cleanPaths[idx] ?? "";
        const url = entry.signedUrl;
        if (!url) return null;
        const segments = path.split("/");
        const name = segments[segments.length - 1] || `Reference ${idx + 1}`;
        return { path, url, name };
      })
      .filter((item): item is SignedReferenceImage => item !== null);
  } catch {
    return [];
  }
}

async function loadPhotographerBidResources(
  supabase: Awaited<ReturnType<typeof createClient>>,
  photographerId: string
): Promise<{
  packages: BidPackageOption[];
  portfolioImages: BidPortfolioSample[];
}> {
  const [pkgRes, portRes] = await Promise.all([
    supabase
      .from("packages")
      .select("id, name, price, hours, num_photographers, edited_photos, delivery_days")
      .eq("photographer_id", photographerId)
      .order("price", { ascending: true }),
    supabase
      .from("portfolio_images")
      .select("id, storage_path, caption, sort_order")
      .eq("photographer_id", photographerId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  const packages: BidPackageOption[] = (pkgRes.data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    price: p.price,
    hours: p.hours,
    numPhotographers: p.num_photographers,
    editedPhotos: p.edited_photos,
    deliveryDays: p.delivery_days,
    deliveryLabel: formatDeliveryDays(p.delivery_days),
  }));

  const bucket = supabase.storage.from("portfolio");
  const portfolioImages: BidPortfolioSample[] = (portRes.data ?? []).map((img) => ({
    id: img.id,
    storagePath: img.storage_path,
    publicUrl: bucket.getPublicUrl(img.storage_path).data.publicUrl,
    caption: img.caption?.trim() || "Portfolio frame",
  }));

  return { packages, portfolioImages };
}

/**
 * Computes average response time in hours per photographer from their
 * historical booking responses (bookings that moved out of `requested`) and,
 * if none, from how quickly they bid on gigs after posting.
 */
async function computePhotographerResponseHours(
  photographerIds: string[]
): Promise<Map<string, number | null>> {
  const result = new Map<string, number | null>();
  const uniqueIds = Array.from(new Set(photographerIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;

  try {
    const admin = createAdminClient();
    const [bookingsRes, bidsRes] = await Promise.all([
      admin
        .from("bookings")
        .select("photographer_id, created_at, updated_at, status")
        .in("photographer_id", uniqueIds)
        .neq("status", "requested"),
      admin
        .from("bids")
        .select("photographer_id, created_at, gigs(created_at)")
        .in("photographer_id", uniqueIds),
    ]);

    const samples = new Map<string, number[]>();
    for (const id of uniqueIds) samples.set(id, []);

    for (const b of bookingsRes.data ?? []) {
      if (!b.photographer_id) continue;
      const diffMs =
        new Date(b.updated_at).getTime() - new Date(b.created_at).getTime();
      if (diffMs > 0 && diffMs < 1000 * 60 * 60 * 24 * 30) {
        samples.get(b.photographer_id)?.push(diffMs / (1000 * 60 * 60));
      }
    }

    for (const bid of bidsRes.data ?? []) {
      if (!bid.photographer_id) continue;
      const existing = samples.get(bid.photographer_id) ?? [];
      if (existing.length >= 3) continue;
      const gigRow = Array.isArray(bid.gigs) ? bid.gigs[0] : bid.gigs;
      const gigCreatedAt = gigRow?.created_at;
      if (!gigCreatedAt) continue;
      const diffMs =
        new Date(bid.created_at).getTime() - new Date(gigCreatedAt).getTime();
      if (diffMs > 0 && diffMs < 1000 * 60 * 60 * 24 * 30) {
        existing.push(diffMs / (1000 * 60 * 60));
      }
    }

    for (const id of uniqueIds) {
      const vals = samples.get(id) ?? [];
      if (vals.length === 0) {
        result.set(id, null);
      } else {
        const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
        result.set(id, avg);
      }
    }
  } catch {
    for (const id of uniqueIds) result.set(id, null);
  }

  return result;
}

// ---------------------------------------------------------------------------
// 1. Photographer Gig Board
// ---------------------------------------------------------------------------

export type PhotographerGigBoardResult =
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole }
  | { status: "unverified"; verificationStatus: VerificationStatus }
  | { status: "error"; message: string }
  | {
      status: "ok";
      gigs: GigBoardItem[];
      packages: BidPackageOption[];
      portfolioImages: BidPortfolioSample[];
      appliedFilters: {
        city: string;
        eventType: string;
        budget: GigBudgetPreset;
      };
    };

export async function loadPhotographerGigBoard(rawFilters?: {
  city?: string | null;
  eventType?: string | null;
  budget?: string | null;
}): Promise<PhotographerGigBoardResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "signed-out" };

  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileErr || !profile) {
    return { status: "error", message: "Could not load your account." };
  }
  if (profile.role !== "photographer") {
    return { status: "forbidden", role: profile.role };
  }

  const { data: phProfile } = await supabase
    .from("photographer_profiles")
    .select("verification_status")
    .eq("profile_id", user.id)
    .maybeSingle();

  const verificationStatus: VerificationStatus =
    phProfile?.verification_status ?? "pending";
  if (verificationStatus !== "verified") {
    return { status: "unverified", verificationStatus };
  }

  // Expire any overdue open gigs before reading the board.
  await expireOverdueGigsSafe(supabase);

  const parsedFilters = gigBoardFilterSchema.safeParse({
    city: rawFilters?.city ?? undefined,
    eventType: rawFilters?.eventType ?? undefined,
    budget: rawFilters?.budget ?? "all",
  });
  const filters = parsedFilters.success
    ? parsedFilters.data
    : { city: null, eventType: null, budget: "all" as const, minBudget: null, maxBudget: null };
  const budgetBounds = resolveGigBudgetBounds(filters);

  let query = supabase
    .from("gigs")
    .select(
      "id, client_id, title, event_type, event_date, city, hours, budget_min, budget_max, description, reference_images, bid_deadline, status, created_at"
    )
    .eq("status", "open")
    .gt("bid_deadline", new Date().toISOString())
    .order("bid_deadline", { ascending: true })
    .order("created_at", { ascending: false });

  if (filters.city) {
    query = query.ilike("city", filters.city);
  }
  if (filters.eventType) {
    query = query.ilike("event_type", filters.eventType);
  }
  if (budgetBounds.minBudget !== null) {
    query = query.or(
      `budget_max.gte.${budgetBounds.minBudget},budget_max.is.null`
    );
  }
  if (budgetBounds.maxBudget !== null) {
    query = query.or(
      `budget_min.lte.${budgetBounds.maxBudget},budget_min.is.null`
    );
  }

  const [gigsRes, resources] = await Promise.all([
    query,
    loadPhotographerBidResources(supabase, user.id),
  ]);

  if (gigsRes.error) {
    return { status: "error", message: "Could not load open gigs." };
  }

  const gigRows = gigsRes.data ?? [];
  const gigIds = gigRows.map((g) => g.id);

  // RLS enforces that a photographer can only read their own bids.
  const ownBidsMap = new Map<string, OwnBidSummary>();
  if (gigIds.length > 0) {
    const { data: ownBidRows } = await supabase
      .from("bids")
      .select(
        "id, gig_id, price, message, package_id, portfolio_image_ids, status, created_at, updated_at"
      )
      .in("gig_id", gigIds)
      .eq("photographer_id", user.id);

    const pkgById = new Map(resources.packages.map((p) => [p.id, p]));
    const portById = new Map(resources.portfolioImages.map((i) => [i.id, i]));

    for (const row of ownBidRows ?? []) {
      const sampleIds = row.portfolio_image_ids ?? [];
      ownBidsMap.set(row.gig_id, {
        id: row.id,
        gigId: row.gig_id,
        price: row.price,
        message: row.message ?? "",
        packageId: row.package_id,
        packageName: row.package_id ? (pkgById.get(row.package_id)?.name ?? null) : null,
        portfolioImageIds: sampleIds,
        portfolioSamples: sampleIds
          .map((id) => portById.get(id))
          .filter((x): x is BidPortfolioSample => Boolean(x)),
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
    }
  }

  const clientNames = await resolveClientDisplayNames(
    gigRows.map((g) => g.client_id).filter((id): id is string => Boolean(id))
  );

  const signedImagesByGig = await Promise.all(
    gigRows.map((g) => signGigReferenceImages(supabase, g.reference_images ?? []))
  );

  const now = new Date();
  const gigs: GigBoardItem[] = gigRows.map((g, idx) => ({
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
    bidDeadlineLabel: formatIsoDateHuman(g.bid_deadline.slice(0, 10), "short"),
    countdownLabel: formatDeadlineCountdown(g.bid_deadline, now),
    isExpired: new Date(g.bid_deadline).getTime() <= now.getTime(),
    status: g.status,
    clientDisplayName: g.client_id
      ? clientNames.get(g.client_id) ?? "Momnt client"
      : "Momnt client",
    referenceImages: signedImagesByGig[idx] ?? [],
    ownBid: ownBidsMap.get(g.id) ?? null,
    createdAt: g.created_at,
  }));

  return {
    status: "ok",
    gigs,
    packages: resources.packages,
    portfolioImages: resources.portfolioImages,
    appliedFilters: {
      city: filters.city ?? "all",
      eventType: filters.eventType ?? "all",
      budget: filters.budget,
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Single Gig Detail for Photographer
// ---------------------------------------------------------------------------

export type PhotographerGigDetailResult =
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole }
  | { status: "unverified"; verificationStatus: VerificationStatus }
  | { status: "not-found" }
  | { status: "error"; message: string }
  | {
      status: "ok";
      gig: GigBoardItem;
      packages: BidPackageOption[];
      portfolioImages: BidPortfolioSample[];
      availabilityOnDate: BidDateAvailability;
    };

export async function loadPhotographerGigDetail(
  gigId: string
): Promise<PhotographerGigDetailResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "signed-out" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (!profile) return { status: "error", message: "Could not load account." };
  if (profile.role !== "photographer") {
    return { status: "forbidden", role: profile.role };
  }

  const { data: phProfile } = await supabase
    .from("photographer_profiles")
    .select("verification_status")
    .eq("profile_id", user.id)
    .maybeSingle();

  const verificationStatus: VerificationStatus =
    phProfile?.verification_status ?? "pending";
  if (verificationStatus !== "verified") {
    return { status: "unverified", verificationStatus };
  }

  await expireOverdueGigsSafe(supabase);

  const [gigRes, ownBidRes, resources] = await Promise.all([
    supabase
      .from("gigs")
      .select(
        "id, client_id, title, event_type, event_date, city, hours, budget_min, budget_max, description, reference_images, bid_deadline, status, created_at"
      )
      .eq("id", gigId)
      .maybeSingle(),
    supabase
      .from("bids")
      .select(
        "id, gig_id, price, message, package_id, portfolio_image_ids, status, created_at, updated_at"
      )
      .eq("gig_id", gigId)
      .eq("photographer_id", user.id)
      .maybeSingle(),
    loadPhotographerBidResources(supabase, user.id),
  ]);

  if (gigRes.error) {
    return { status: "error", message: "Could not load gig details." };
  }
  if (!gigRes.data) {
    return { status: "not-found" };
  }

  const g = gigRes.data;

  const [clientNames, referenceImages, availRes, bookingRes] = await Promise.all([
    resolveClientDisplayNames(g.client_id ? [g.client_id] : []),
    signGigReferenceImages(supabase, g.reference_images ?? []),
    supabase
      .from("availability")
      .select("status")
      .eq("photographer_id", user.id)
      .eq("date", g.event_date)
      .maybeSingle(),
    supabase
      .from("bookings")
      .select("id")
      .eq("photographer_id", user.id)
      .eq("event_date", g.event_date)
      .in("status", [
        "accepted",
        "deposit_paid",
        "shoot_done",
        "delivered",
        "completed",
      ])
      .limit(1),
  ]);

  let availabilityOnDate: BidDateAvailability = "free";
  if ((bookingRes.data?.length ?? 0) > 0 || availRes.data?.status === "booked") {
    availabilityOnDate = "booked";
  } else if (availRes.data?.status === "unavailable") {
    availabilityOnDate = "unavailable";
  }

  const pkgById = new Map(resources.packages.map((p) => [p.id, p]));
  const portById = new Map(resources.portfolioImages.map((i) => [i.id, i]));

  const ownBidRow = ownBidRes.data;
  const ownBid: OwnBidSummary | null = ownBidRow
    ? {
        id: ownBidRow.id,
        gigId: ownBidRow.gig_id,
        price: ownBidRow.price,
        message: ownBidRow.message ?? "",
        packageId: ownBidRow.package_id,
        packageName: ownBidRow.package_id
          ? pkgById.get(ownBidRow.package_id)?.name ?? null
          : null,
        portfolioImageIds: ownBidRow.portfolio_image_ids ?? [],
        portfolioSamples: (ownBidRow.portfolio_image_ids ?? [])
          .map((id) => portById.get(id))
          .filter((x): x is BidPortfolioSample => Boolean(x)),
        status: ownBidRow.status,
        createdAt: ownBidRow.created_at,
        updatedAt: ownBidRow.updated_at,
      }
    : null;

  const now = new Date();
  return {
    status: "ok",
    gig: {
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
      bidDeadlineLabel: formatIsoDateHuman(g.bid_deadline.slice(0, 10), "short"),
      countdownLabel: formatDeadlineCountdown(g.bid_deadline, now),
      isExpired:
        g.status === "expired" ||
        new Date(g.bid_deadline).getTime() <= now.getTime(),
      status: g.status,
      clientDisplayName: g.client_id
        ? clientNames.get(g.client_id) ?? "Momnt client"
        : "Momnt client",
      referenceImages,
      ownBid,
      createdAt: g.created_at,
    },
    packages: resources.packages,
    portfolioImages: resources.portfolioImages,
    availabilityOnDate,
  };
}

// ---------------------------------------------------------------------------
// 3. Photographer's Own Bids (/photographer/bids)
// ---------------------------------------------------------------------------

export type PhotographerBidsResult =
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole }
  | { status: "error"; message: string }
  | { status: "ok"; bids: PhotographerOwnBidItem[] };

export async function loadPhotographerOwnBids(): Promise<PhotographerBidsResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "signed-out" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (!profile) return { status: "error", message: "Could not load account." };
  if (profile.role !== "photographer") {
    return { status: "forbidden", role: profile.role };
  }

  await expireOverdueGigsSafe(supabase);

  const [bidsRes, resources] = await Promise.all([
    supabase
      .from("bids")
      .select(
        "id, gig_id, price, message, package_id, portfolio_image_ids, status, created_at, gigs(id, title, event_type, event_date, city, hours, bid_deadline, status)"
      )
      .eq("photographer_id", user.id)
      .order("created_at", { ascending: false }),
    loadPhotographerBidResources(supabase, user.id),
  ]);

  if (bidsRes.error) {
    return { status: "error", message: "Could not load your bids." };
  }

  const bidRows = bidsRes.data ?? [];
  const awardedGigIds = bidRows
    .filter((b) => b.status === "awarded")
    .map((b) => b.gig_id);

  const bookingByGig = new Map<string, string>();
  if (awardedGigIds.length > 0) {
    const { data: bookingRows } = await supabase
      .from("bookings")
      .select("id, source_gig_id")
      .in("source_gig_id", awardedGigIds)
      .eq("photographer_id", user.id);

    for (const bk of bookingRows ?? []) {
      if (bk.source_gig_id) bookingByGig.set(bk.source_gig_id, bk.id);
    }
  }

  const pkgById = new Map(resources.packages.map((p) => [p.id, p]));
  const portById = new Map(resources.portfolioImages.map((i) => [i.id, i]));
  const now = new Date();

  const bids: PhotographerOwnBidItem[] = bidRows
    .map((row) => {
      const gig = Array.isArray(row.gigs) ? row.gigs[0] : row.gigs;
      if (!gig) return null;
      const deadlineMs = new Date(gig.bid_deadline).getTime();
      const canEdit =
        gig.status === "open" &&
        deadlineMs > now.getTime() &&
        (row.status === "submitted" || row.status === "shortlisted");

      return {
        id: row.id,
        gigId: gig.id,
        gigTitle: gig.title,
        eventType: gig.event_type,
        eventDate: gig.event_date,
        eventDateLabel: formatIsoDateHuman(gig.event_date, "long"),
        city: gig.city,
        hours: gig.hours,
        gigStatus: gig.status,
        bidDeadline: gig.bid_deadline,
        countdownLabel: formatDeadlineCountdown(gig.bid_deadline, now),
        canEdit,
        price: row.price,
        message: row.message ?? "",
        packageId: row.package_id,
        packageName: row.package_id
          ? pkgById.get(row.package_id)?.name ?? null
          : null,
        portfolioSamples: (row.portfolio_image_ids ?? [])
          .map((id) => portById.get(id))
          .filter((x): x is BidPortfolioSample => Boolean(x)),
        status: row.status,
        bookingId: bookingByGig.get(gig.id) ?? null,
        createdAt: row.created_at,
      };
    })
    .filter((item): item is PhotographerOwnBidItem => item !== null);

  return { status: "ok", bids };
}

// ---------------------------------------------------------------------------
// 4. Client / Agency Gigs List (/client/gigs)
// ---------------------------------------------------------------------------

export type ClientGigsResult =
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole }
  | { status: "error"; message: string }
  | { status: "ok"; gigs: ClientGigSummary[] };

export async function loadClientGigs(): Promise<ClientGigsResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "signed-out" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (!profile) return { status: "error", message: "Could not load account." };
  if (profile.role !== "client" && profile.role !== "agency") {
    return { status: "forbidden", role: profile.role };
  }

  await expireOverdueGigsSafe(supabase);

  const { data: gigRows, error } = await supabase
    .from("gigs")
    .select(
      "id, title, event_type, event_date, city, hours, budget_min, budget_max, description, bid_deadline, status, created_at"
    )
    .eq("client_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return { status: "error", message: "Could not load your gigs." };
  }

  const rows = gigRows ?? [];
  const gigIds = rows.map((g) => g.id);

  const bidCounts = new Map<string, { total: number; shortlisted: number }>();
  const awardedBookings = new Map<string, string>();

  if (gigIds.length > 0) {
    const [bidsRes, bookingsRes] = await Promise.all([
      supabase.from("bids").select("gig_id, status").in("gig_id", gigIds),
      supabase
        .from("bookings")
        .select("id, source_gig_id")
        .in("source_gig_id", gigIds)
        .eq("client_id", user.id),
    ]);

    for (const b of bidsRes.data ?? []) {
      const current = bidCounts.get(b.gig_id) ?? { total: 0, shortlisted: 0 };
      current.total += 1;
      if (b.status === "shortlisted") current.shortlisted += 1;
      bidCounts.set(b.gig_id, current);
    }

    for (const bk of bookingsRes.data ?? []) {
      if (bk.source_gig_id) awardedBookings.set(bk.source_gig_id, bk.id);
    }
  }

  const now = new Date();
  const gigs: ClientGigSummary[] = rows.map((g) => {
    const counts = bidCounts.get(g.id) ?? { total: 0, shortlisted: 0 };
    return {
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
      bidDeadlineLabel: formatIsoDateHuman(g.bid_deadline.slice(0, 10), "short"),
      countdownLabel: formatDeadlineCountdown(g.bid_deadline, now),
      status: g.status,
      bidCount: counts.total,
      shortlistedCount: counts.shortlisted,
      awardedBookingId: awardedBookings.get(g.id) ?? null,
      createdAt: g.created_at,
    };
  });

  return { status: "ok", gigs };
}

// ---------------------------------------------------------------------------
// 5. Client / Agency Compare Bids View (/client/gigs/[id])
// ---------------------------------------------------------------------------

export type ClientGigCompareResult =
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole }
  | { status: "not-found" }
  | { status: "error"; message: string }
  | { status: "ok"; data: ClientGigCompareData };

export async function loadClientGigCompare(
  gigId: string
): Promise<ClientGigCompareResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "signed-out" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (!profile) return { status: "error", message: "Could not load account." };
  if (profile.role !== "client" && profile.role !== "agency") {
    return { status: "forbidden", role: profile.role };
  }

  await expireOverdueGigsSafe(supabase);

  const { data: gig, error: gigErr } = await supabase
    .from("gigs")
    .select(
      "id, client_id, title, event_type, event_date, city, hours, budget_min, budget_max, description, reference_images, bid_deadline, status, created_at"
    )
    .eq("id", gigId)
    .eq("client_id", user.id)
    .maybeSingle();

  if (gigErr) {
    return { status: "error", message: "Could not load this gig." };
  }
  if (!gig) {
    return { status: "not-found" };
  }

  const [bidsRes, refImages, awardedBookingRes] = await Promise.all([
    supabase
      .from("bids")
      .select(
        "id, gig_id, photographer_id, price, message, package_id, portfolio_image_ids, status, created_at"
      )
      .eq("gig_id", gig.id)
      .order("created_at", { ascending: true }),
    signGigReferenceImages(supabase, gig.reference_images ?? []),
    supabase
      .from("bookings")
      .select("id")
      .eq("source_gig_id", gig.id)
      .eq("client_id", user.id)
      .maybeSingle(),
  ]);

  if (bidsRes.error) {
    return { status: "error", message: "Could not load bids for this gig." };
  }

  const bidRows = bidsRes.data ?? [];
  const photographerIds = Array.from(
    new Set(
      bidRows
        .map((b) => b.photographer_id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const packageIds = Array.from(
    new Set(
      bidRows
        .map((b) => b.package_id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const sampleImageIds = Array.from(
    new Set(bidRows.flatMap((b) => b.portfolio_image_ids ?? []))
  );

  // Enrich photographer stats, availability on event_date, packages, portfolio samples
  const [
    cardsRes,
    availRes,
    committedBookingsRes,
    packagesRes,
    portfolioRes,
    responseHoursMap,
  ] = await Promise.all([
    photographerIds.length > 0
      ? supabase
          .from("photographer_search_cards")
          .select("id, full_name, city, avatar_url, is_verified, rating, review_count")
          .in("id", photographerIds)
      : Promise.resolve({ data: [] }),
    photographerIds.length > 0
      ? supabase
          .from("availability")
          .select("photographer_id, status")
          .in("photographer_id", photographerIds)
          .eq("date", gig.event_date)
      : Promise.resolve({ data: [] }),
    photographerIds.length > 0
      ? createAdminClient()
          .from("bookings")
          .select("photographer_id, source_gig_id")
          .in("photographer_id", photographerIds)
          .eq("event_date", gig.event_date)
          .in("status", [
            "accepted",
            "deposit_paid",
            "shoot_done",
            "delivered",
            "completed",
          ])
      : Promise.resolve({ data: [] }),
    packageIds.length > 0
      ? supabase
          .from("packages")
          .select("id, name, price, hours, num_photographers, edited_photos, delivery_days")
          .in("id", packageIds)
      : Promise.resolve({ data: [] }),
    sampleImageIds.length > 0
      ? supabase
          .from("portfolio_images")
          .select("id, storage_path, caption")
          .in("id", sampleImageIds)
      : Promise.resolve({ data: [] }),
    computePhotographerResponseHours(photographerIds),
  ]);

  const cardById = new Map(
    (cardsRes.data ?? [])
      .filter((c): c is typeof c & { id: string } => Boolean(c.id))
      .map((c) => [c.id, c])
  );
  const availByPh = new Map(
    (availRes.data ?? []).map((a) => [a.photographer_id, a.status])
  );
  const bookedByOtherGig = new Set(
    (committedBookingsRes.data ?? [])
      .filter((b) => b.source_gig_id !== gig.id && b.photographer_id)
      .map((b) => b.photographer_id as string)
  );
  const pkgById = new Map(
    (packagesRes.data ?? []).map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        price: p.price,
        hours: p.hours,
        numPhotographers: p.num_photographers,
        editedPhotos: p.edited_photos,
        deliveryDays: p.delivery_days,
        deliveryLabel: formatDeliveryDays(p.delivery_days),
      } satisfies BidPackageOption,
    ])
  );

  const bucket = supabase.storage.from("portfolio");
  const sampleById = new Map(
    (portfolioRes.data ?? []).map((img) => [
      img.id,
      {
        id: img.id,
        storagePath: img.storage_path,
        publicUrl: bucket.getPublicUrl(img.storage_path).data.publicUrl,
        caption: img.caption?.trim() || "Portfolio sample",
      } satisfies BidPortfolioSample,
    ])
  );

  const statusWeight: Record<DbBidStatus, number> = {
    awarded: 0,
    shortlisted: 1,
    submitted: 2,
    rejected: 3,
  };

  const bids: CompareBidItem[] = bidRows
    .map((b) => {
      const card = b.photographer_id ? cardById.get(b.photographer_id) : undefined;
      const availStatus = b.photographer_id
        ? availByPh.get(b.photographer_id)
        : undefined;

      let availabilityOnDate: BidDateAvailability = "free";
      if (b.photographer_id && bookedByOtherGig.has(b.photographer_id)) {
        availabilityOnDate = "booked";
      } else if (availStatus === "booked" && b.status !== "awarded") {
        availabilityOnDate = "booked";
      } else if (availStatus === "unavailable") {
        availabilityOnDate = "unavailable";
      }

      const avgHours = b.photographer_id
        ? responseHoursMap.get(b.photographer_id) ?? null
        : null;

      return {
        id: b.id,
        gigId: b.gig_id,
        photographerId: b.photographer_id,
        photographerName: partyName(b.photographer_id, card?.full_name),
        photographerCity: card?.city ?? null,
        photographerAvatarUrl: card?.avatar_url ?? null,
        photographerVerified: Boolean(card?.is_verified),
        price: b.price,
        message: b.message ?? "",
        status: b.status,
        rating:
          card && (card.review_count ?? 0) > 0 && card.rating != null
            ? Number(card.rating)
            : null,
        reviewCount: card?.review_count ?? 0,
        responseTimeLabel: formatResponseTimeHours(avgHours),
        availabilityOnDate,
        packageSummary: b.package_id ? pkgById.get(b.package_id) ?? null : null,
        portfolioSamples: (b.portfolio_image_ids ?? [])
          .map((id) => sampleById.get(id))
          .filter((x): x is BidPortfolioSample => Boolean(x)),
        createdAt: b.created_at,
      };
    })
    .sort((a, b) => {
      const weightDiff = statusWeight[a.status] - statusWeight[b.status];
      if (weightDiff !== 0) return weightDiff;
      return a.price - b.price;
    });

  const now = new Date();
  return {
    status: "ok",
    data: {
      gig: {
        id: gig.id,
        title: gig.title,
        eventType: gig.event_type,
        eventDate: gig.event_date,
        eventDateLabel: formatIsoDateHuman(gig.event_date, "long"),
        city: gig.city,
        hours: gig.hours,
        budgetMin: gig.budget_min,
        budgetMax: gig.budget_max,
        description: gig.description,
        bidDeadline: gig.bid_deadline,
        bidDeadlineLabel: formatIsoDateHuman(gig.bid_deadline.slice(0, 10), "short"),
        countdownLabel: formatDeadlineCountdown(gig.bid_deadline, now),
        status: gig.status,
        referenceImages: refImages,
        awardedBookingId: awardedBookingRes.data?.id ?? null,
        createdAt: gig.created_at,
      },
      bids,
    },
  };
}

// ---------------------------------------------------------------------------
// 6. Role helper for /gigs and /gigs/new
// ---------------------------------------------------------------------------

export async function loadViewerGigContext(): Promise<{
  signedIn: boolean;
  userId: string | null;
  role: UserRole | null;
  verificationStatus: VerificationStatus | null;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      signedIn: false,
      userId: null,
      role: null,
      verificationStatus: null,
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const role = profile?.role ?? null;
  if (role !== "photographer") {
    return { signedIn: true, userId: user.id, role, verificationStatus: null };
  }

  const { data: ph } = await supabase
    .from("photographer_profiles")
    .select("verification_status")
    .eq("profile_id", user.id)
    .maybeSingle();

  return {
    signedIn: true,
    userId: user.id,
    role,
    verificationStatus: ph?.verification_status ?? "pending",
  };
}
