import "server-only";

import { z } from "zod";
import {
  ACTIVE_BOOKINGS_MESSAGE,
  GIGS_IN_PROGRESS_MESSAGE,
  deleteAccountAndData,
  getDeletionBlocker,
} from "@/lib/account/delete-account";
import type { UserRole } from "@/lib/auth/roles";
import type { DbBookingStatus } from "@/lib/booking/transitions";
import type { Database } from "@/lib/database.types";
import { partyName } from "@/lib/profiles/display";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ADMIN_USERS_PAGE_SIZE,
  parseAdminUsersSearchParams,
  type AdminUserListItem,
  type AdminUsersListData,
  type UserRoleTab,
} from "@/lib/validators/admin-users";
import {
  formatDeliveryDays,
  parsePackageAddons,
  type PackageAddon,
} from "@/lib/validators/packages";
import {
  isVerificationDecision,
  type SubmittedSocialLinks,
  type VerificationDecision,
  type VerificationStatusValue,
} from "@/lib/validators/verification";
import { requireAdmin } from "@/lib/verification/admin-auth";

type GigStatus = Database["public"]["Enums"]["gig_status"];
type BidStatus = Database["public"]["Enums"]["bid_status"];

export type AdminUsersListResult =
  | { status: "ok"; data: AdminUsersListData }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "error" };

export interface AdminUserPortfolioItem {
  id: string;
  storagePath: string;
  publicUrl: string;
  caption: string | null;
  sortOrder: number;
}

export interface AdminUserPackageItem {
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

export interface AdminUserBookingSummary {
  id: string;
  roleInBooking: "client" | "photographer";
  eventType: string;
  eventDate: string;
  location: string;
  status: DbBookingStatus;
  price: number | null;
  depositAmount: number | null;
  counterpartyId: string | null;
  counterpartyName: string;
  packageName: string | null;
  cancellationReason: string | null;
  sourceGigId: string | null;
  createdAt: string;
}

export interface AdminUserGigSummary {
  id: string;
  title: string;
  eventType: string;
  eventDate: string;
  city: string;
  budgetMin: number | null;
  budgetMax: number | null;
  bidDeadline: string;
  status: GigStatus;
  bidCount: number;
  createdAt: string;
}

export interface AdminUserBidSummary {
  id: string;
  gigId: string;
  gigTitle: string;
  gigEventDate: string | null;
  gigCity: string | null;
  gigStatus: GigStatus | null;
  price: number;
  status: BidStatus;
  message: string | null;
  createdAt: string;
}

export interface AdminUserVerificationSummary {
  id: string;
  roleRequested: UserRole;
  status: VerificationStatusValue;
  decision: VerificationDecision | null;
  adminNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewerName: string | null;
}

export interface AdminUserDetail {
  id: string;
  fullName: string | null;
  displayName: string;
  businessName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  avatarUrl: string | null;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
  currentAdminId: string;
  isSelf: boolean;
  canDelete: boolean;
  deleteDisabledReason: string | null;
  deletionBlocker: {
    blocked: boolean;
    message: string | null;
  };
  verificationStatus: VerificationStatusValue | null;
  verificationDecision: VerificationDecision | null;
  latestVerificationRequestId: string | null;
  verificationRequests: AdminUserVerificationSummary[];
  photographerProfile: {
    bio: string | null;
    specializations: string[];
    styles: string[];
    yearsExperience: number | null;
    isVideographer: boolean;
    socialLinks: SubmittedSocialLinks;
    verificationStatus: VerificationStatusValue;
    portfolio: AdminUserPortfolioItem[];
    packages: AdminUserPackageItem[];
  } | null;
  bookings: AdminUserBookingSummary[];
  gigs: AdminUserGigSummary[];
  bids: AdminUserBidSummary[];
}

export type AdminUserDetailResult =
  | { status: "ok"; data: AdminUserDetail }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "not-found" }
  | { status: "error" };

export type AdminDeleteUserOutcome =
  | { ok: true; deletedUserId: string; deletedName: string }
  | {
      ok: false;
      reason:
        | "signed-out"
        | "forbidden"
        | "invalid"
        | "not-found"
        | "self-delete"
        | "protected-admin"
        | "blocked"
        | "error";
      error: string;
    };

const uuidSchema = z.string().uuid();

function parseSocialLinks(raw: unknown): SubmittedSocialLinks {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const links: SubmittedSocialLinks = {};
  if (typeof obj.instagram === "string" && obj.instagram.trim()) {
    links.instagram = obj.instagram.trim();
  }
  if (typeof obj.facebook === "string" && obj.facebook.trim()) {
    links.facebook = obj.facebook.trim();
  }
  if (typeof obj.website === "string" && obj.website.trim()) {
    links.website = obj.website.trim();
  }
  return links;
}

function toAdminBlockerMessage(message: string): string {
  if (message === ACTIVE_BOOKINGS_MESSAGE) {
    return "This user has active bookings. Finish or cancel those bookings before deleting the account.";
  }
  if (message === GIGS_IN_PROGRESS_MESSAGE) {
    return "This user has awarded gigs with active bookings. Finish or cancel those bookings first.";
  }
  return message;
}

/**
 * Lists users for `/admin/users` with server-side search (name, business name,
 * or email), role & verification status filters, sorting (`newest` | `name`),
 * 20-per-page pagination, and role tab counts.
 *
 * Emails come from `auth.users` inside the `admin_list_users` RPC, gated by
 * `requireAdmin()` here AND `public.is_admin()` inside Postgres.
 */
export async function listAdminUsers(
  rawSearchParams: Record<string, string | string[] | undefined> = {}
): Promise<AdminUsersListResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  const filters = parseAdminUsersSearchParams(rawSearchParams);
  const { supabase } = auth;

  const [listRes, countsRes] = await Promise.all([
    supabase.rpc("admin_list_users", {
      p_search: filters.q || undefined,
      p_role: filters.role === "all" ? undefined : filters.role,
      p_verification_status:
        filters.verification === "all" ? undefined : filters.verification,
      p_sort: filters.sort,
      p_page: filters.page,
      p_page_size: ADMIN_USERS_PAGE_SIZE,
    }),
    supabase.rpc("admin_user_role_counts"),
  ]);

  if (listRes.error || countsRes.error) {
    return { status: "error" };
  }

  const rows = listRes.data ?? [];
  const countRow = Array.isArray(countsRes.data)
    ? countsRes.data[0]
    : countsRes.data;

  const counts: Record<UserRoleTab, number> = {
    all: Number(countRow?.all_count ?? 0),
    client: Number(countRow?.client_count ?? 0),
    agency: Number(countRow?.agency_count ?? 0),
    photographer: Number(countRow?.photographer_count ?? 0),
    vendor: Number(countRow?.vendor_count ?? 0),
    admin: Number(countRow?.admin_count ?? 0),
  };

  let totalCount = rows.length > 0 ? Number(rows[0].total_count ?? 0) : 0;

  // If the caller requested a page past the end of filtered results, query
  // page 1 to know whether matches exist on earlier pages.
  if (rows.length === 0 && filters.page > 1) {
    const checkRes = await supabase.rpc("admin_list_users", {
      p_search: filters.q || undefined,
      p_role: filters.role === "all" ? undefined : filters.role,
      p_verification_status:
        filters.verification === "all" ? undefined : filters.verification,
      p_sort: filters.sort,
      p_page: 1,
      p_page_size: 1,
    });
    if (!checkRes.error && checkRes.data && checkRes.data.length > 0) {
      totalCount = Number(checkRes.data[0].total_count ?? 0);
    }
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / ADMIN_USERS_PAGE_SIZE));

  const items: AdminUserListItem[] = rows.map((row) => {
    const fullName = row.full_name?.trim() || null;
    const email = row.email?.trim() || null;
    const businessName = row.business_name?.trim() || null;
    const displayName = fullName || businessName || email || "Unnamed user";

    return {
      id: row.id,
      fullName,
      displayName,
      businessName,
      email,
      role: row.role,
      city: row.city?.trim() || null,
      avatarUrl: row.avatar_url || null,
      verificationStatus: row.verification_status ?? null,
      verificationDecision: isVerificationDecision(row.verification_decision)
        ? row.verification_decision
        : null,
      latestVerificationRequestId: row.latest_verification_request_id || null,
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
      pageSize: ADMIN_USERS_PAGE_SIZE,
      totalPages,
      currentAdminId: auth.user.id,
    },
  };
}

/**
 * Loads complete details for one user on `/admin/users/[id]`.
 *
 * Includes profile, email (from `auth.users` via `is_admin()` RPC), agency
 * business name, photographer portfolio & packages, bookings, gigs, bids,
 * verification request links, and account deletion eligibility.
 */
export async function loadAdminUserDetail(
  userId: string
): Promise<AdminUserDetailResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  if (!uuidSchema.safeParse(userId).success) {
    return { status: "not-found" };
  }

  const { supabase } = auth;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, role, full_name, phone, city, avatar_url, business_name, created_at, updated_at"
    )
    .eq("id", userId)
    .maybeSingle();

  if (profileError) return { status: "error" };
  if (!profile) return { status: "not-found" };

  const isSelf = profile.id === auth.user.id;
  const isTargetAdmin = profile.role === "admin";

  const [
    emailRes,
    phProfileRes,
    portfolioRes,
    packagesRes,
    verificationRes,
    bookingsRes,
    gigsRes,
    bidsRes,
    blockerResult,
  ] = await Promise.all([
    supabase.rpc("admin_get_user_email", { p_user_id: userId }),
    supabase
      .from("photographer_profiles")
      .select(
        "bio, specializations, styles, social_links, years_experience, is_videographer, verification_status"
      )
      .eq("profile_id", userId)
      .maybeSingle(),
    supabase
      .from("portfolio_images")
      .select("id, storage_path, caption, sort_order")
      .eq("photographer_id", userId)
      .order("sort_order", { ascending: true })
      .limit(24),
    supabase
      .from("packages")
      .select(
        "id, name, price, hours, num_photographers, edited_photos, delivery_days, addons"
      )
      .eq("photographer_id", userId)
      .order("price", { ascending: true }),
    supabase
      .from("verification_requests")
      .select(
        "id, role_requested, status, decision, admin_note, created_at, reviewed_at, reviewed_by"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("bookings")
      .select(
        "id, client_id, photographer_id, package_id, event_type, event_date, location, status, price, deposit_amount, cancellation_reason, source_gig_id, created_at"
      )
      .or(`client_id.eq.${userId},photographer_id.eq.${userId}`)
      .order("event_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("gigs")
      .select(
        "id, title, event_type, event_date, city, budget_min, budget_max, bid_deadline, status, created_at"
      )
      .eq("client_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("bids")
      .select("id, gig_id, price, status, message, created_at")
      .eq("photographer_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    !isSelf && !isTargetAdmin
      ? (async () => {
          try {
            return await getDeletionBlocker(createAdminClient(), userId);
          } catch {
            return { blocked: false as const };
          }
        })()
      : Promise.resolve({ blocked: false as const }),
  ]);

  if (
    emailRes.error ||
    phProfileRes.error ||
    portfolioRes.error ||
    packagesRes.error ||
    verificationRes.error ||
    bookingsRes.error ||
    gigsRes.error ||
    bidsRes.error
  ) {
    return { status: "error" };
  }

  const bookingRows = bookingsRes.data ?? [];
  const gigRows = gigsRes.data ?? [];
  const bidRows = bidsRes.data ?? [];
  const verificationRows = verificationRes.data ?? [];

  // Collect related IDs to enrich names, package titles, gig summaries, and bid counts.
  const relatedProfileIds = Array.from(
    new Set(
      [
        ...bookingRows.flatMap((b) => [b.client_id, b.photographer_id]),
        ...verificationRows.map((v) => v.reviewed_by),
      ].filter((id): id is string => Boolean(id) && id !== userId)
    )
  );

  const bookingPackageIds = Array.from(
    new Set(
      bookingRows
        .map((b) => b.package_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const clientGigIds = gigRows.map((g) => g.id);
  const bidGigIds = Array.from(new Set(bidRows.map((b) => b.gig_id)));

  const [relatedProfilesRes, bookingPackagesRes, clientGigBidsRes, bidGigsRes] =
    await Promise.all([
      relatedProfileIds.length > 0
        ? supabase
            .from("profiles")
            .select("id, full_name, business_name")
            .in("id", relatedProfileIds)
        : Promise.resolve({ data: [] }),
      bookingPackageIds.length > 0
        ? supabase
            .from("packages")
            .select("id, name")
            .in("id", bookingPackageIds)
        : Promise.resolve({ data: [] }),
      clientGigIds.length > 0
        ? supabase.from("bids").select("gig_id").in("gig_id", clientGigIds)
        : Promise.resolve({ data: [] }),
      bidGigIds.length > 0
        ? supabase
            .from("gigs")
            .select("id, title, event_date, city, status")
            .in("id", bidGigIds)
        : Promise.resolve({ data: [] }),
    ]);

  const profileNameMap = new Map<string, string>();
  for (const p of relatedProfilesRes.data ?? []) {
    const label = p.full_name?.trim() || p.business_name?.trim() || "";
    if (label) profileNameMap.set(p.id, label);
  }

  const packageNameMap = new Map<string, string>(
    (bookingPackagesRes.data ?? []).map((pkg) => [pkg.id, pkg.name])
  );

  const gigBidCountMap = new Map<string, number>();
  for (const row of clientGigBidsRes.data ?? []) {
    gigBidCountMap.set(row.gig_id, (gigBidCountMap.get(row.gig_id) ?? 0) + 1);
  }

  const bidGigMap = new Map(
    (bidGigsRes.data ?? []).map((g) => [g.id, g])
  );

  const portfolioBucket = supabase.storage.from("portfolio");
  const portfolio: AdminUserPortfolioItem[] = (portfolioRes.data ?? []).map(
    (img) => ({
      id: img.id,
      storagePath: img.storage_path,
      publicUrl: portfolioBucket.getPublicUrl(img.storage_path).data.publicUrl,
      caption: img.caption,
      sortOrder: img.sort_order,
    })
  );

  const packages: AdminUserPackageItem[] = (packagesRes.data ?? []).map(
    (pkg) => ({
      id: pkg.id,
      name: pkg.name,
      price: pkg.price,
      hours: pkg.hours,
      numPhotographers: pkg.num_photographers,
      editedPhotos: pkg.edited_photos,
      deliveryDays: pkg.delivery_days,
      deliveryTime: formatDeliveryDays(pkg.delivery_days),
      addons: parsePackageAddons(pkg.addons),
    })
  );

  const ph = phProfileRes.data;
  const photographerProfile = ph
    ? {
        bio: ph.bio?.trim() || null,
        specializations: ph.specializations ?? [],
        styles: ph.styles ?? [],
        yearsExperience: ph.years_experience,
        isVideographer: ph.is_videographer,
        socialLinks: parseSocialLinks(ph.social_links),
        verificationStatus: ph.verification_status,
        portfolio,
        packages,
      }
    : null;

  const verificationRequests: AdminUserVerificationSummary[] =
    verificationRows.map((v) => ({
      id: v.id,
      roleRequested: v.role_requested,
      status: v.status,
      decision: isVerificationDecision(v.decision) ? v.decision : null,
      adminNote: v.admin_note,
      createdAt: v.created_at,
      reviewedAt: v.reviewed_at,
      reviewerName: v.reviewed_by
        ? profileNameMap.get(v.reviewed_by) ?? "Momnt admin"
        : null,
    }));

  const latestVerification = verificationRequests[0] ?? null;

  const bookings: AdminUserBookingSummary[] = bookingRows.map((b) => {
    const roleInBooking =
      b.photographer_id === userId ? "photographer" : "client";
    const counterpartyId =
      roleInBooking === "photographer" ? b.client_id : b.photographer_id;
    return {
      id: b.id,
      roleInBooking,
      eventType: b.event_type,
      eventDate: b.event_date,
      location: b.location,
      status: b.status,
      price: b.price,
      depositAmount: b.deposit_amount,
      counterpartyId,
      counterpartyName: partyName(
        counterpartyId,
        counterpartyId ? profileNameMap.get(counterpartyId) : null
      ),
      packageName: b.package_id
        ? packageNameMap.get(b.package_id) ?? null
        : null,
      cancellationReason: b.cancellation_reason,
      sourceGigId: b.source_gig_id,
      createdAt: b.created_at,
    };
  });

  const gigs: AdminUserGigSummary[] = gigRows.map((g) => ({
    id: g.id,
    title: g.title,
    eventType: g.event_type,
    eventDate: g.event_date,
    city: g.city,
    budgetMin: g.budget_min,
    budgetMax: g.budget_max,
    bidDeadline: g.bid_deadline,
    status: g.status,
    bidCount: gigBidCountMap.get(g.id) ?? 0,
    createdAt: g.created_at,
  }));

  const bids: AdminUserBidSummary[] = bidRows.map((b) => {
    const gig = bidGigMap.get(b.gig_id);
    return {
      id: b.id,
      gigId: b.gig_id,
      gigTitle: gig?.title ?? "Untitled gig",
      gigEventDate: gig?.event_date ?? null,
      gigCity: gig?.city ?? null,
      gigStatus: gig?.status ?? null,
      price: b.price,
      status: b.status,
      message: b.message,
      createdAt: b.created_at,
    };
  });

  const email =
    typeof emailRes.data === "string" && emailRes.data.trim()
      ? emailRes.data.trim()
      : null;
  const fullName = profile.full_name?.trim() || null;
  const businessName = profile.business_name?.trim() || null;
  const displayName = fullName || businessName || email || "Unnamed user";

  const deletionBlocker =
    "blocked" in blockerResult && blockerResult.blocked
      ? {
          blocked: true,
          message: toAdminBlockerMessage(blockerResult.message),
        }
      : { blocked: false, message: null };

  let deleteDisabledReason: string | null = null;
  if (isSelf) {
    deleteDisabledReason = "You cannot delete your own admin account.";
  } else if (isTargetAdmin) {
    deleteDisabledReason = "Admin accounts cannot be deleted from this screen.";
  }

  return {
    status: "ok",
    data: {
      id: profile.id,
      fullName,
      displayName,
      businessName,
      email,
      phone: profile.phone?.trim() || null,
      city: profile.city?.trim() || null,
      avatarUrl: profile.avatar_url || null,
      role: profile.role,
      createdAt: profile.created_at,
      updatedAt: profile.updated_at,
      currentAdminId: auth.user.id,
      isSelf,
      canDelete: !isSelf && !isTargetAdmin,
      deleteDisabledReason,
      deletionBlocker,
      verificationStatus:
        photographerProfile?.verificationStatus ??
        latestVerification?.status ??
        null,
      verificationDecision: latestVerification?.decision ?? null,
      latestVerificationRequestId: latestVerification?.id ?? null,
      verificationRequests,
      photographerProfile,
      bookings,
      gigs,
      bids,
    },
  };
}

/**
 * Deletes a non-admin user account on behalf of an authenticated admin.
 *
 * Safeguards:
 *   1. Verifies `requireAdmin()` (both `is_admin()` RPC and `profiles.role === 'admin'`).
 *   2. Refuses self-deletion (`targetUserId === auth.user.id`).
 *   3. Refuses deleting any account with `role === 'admin'`.
 *   4. Reuses `deleteAccountAndData()` and its active-bookings / awarded-gigs guard.
 */
export async function deleteUserAsAdmin(
  targetUserId: string
): Promise<AdminDeleteUserOutcome> {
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

  if (!uuidSchema.safeParse(targetUserId).success) {
    return { ok: false, reason: "invalid", error: "Invalid user ID." };
  }

  if (targetUserId === auth.user.id) {
    return {
      ok: false,
      reason: "self-delete",
      error: "You cannot delete your own admin account.",
    };
  }

  const { supabase } = auth;
  const { data: target, error: targetError } = await supabase
    .from("profiles")
    .select("id, role, full_name, business_name")
    .eq("id", targetUserId)
    .maybeSingle();

  if (targetError) {
    return {
      ok: false,
      reason: "error",
      error: "Something went wrong on our side. Try again in a moment.",
    };
  }

  if (!target) {
    return {
      ok: false,
      reason: "not-found",
      error: "User account not found.",
    };
  }

  if (target.role === "admin") {
    return {
      ok: false,
      reason: "protected-admin",
      error: "Admin accounts cannot be deleted.",
    };
  }

  const outcome = await deleteAccountAndData(createAdminClient(), targetUserId);
  if (!outcome.ok) {
    return {
      ok: false,
      reason: outcome.reason,
      error: toAdminBlockerMessage(outcome.message),
    };
  }

  return {
    ok: true,
    deletedUserId: targetUserId,
    deletedName:
      target.full_name?.trim() || target.business_name?.trim() || "User",
  };
}
