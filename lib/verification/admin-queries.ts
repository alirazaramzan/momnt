import "server-only";

import { z } from "zod";
import type { UserRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/verification/admin-auth";
import {
  VERIFICATION_SIGNED_URL_TTL_SECONDS,
  isVerificationDecision,
  parseSubmittedDetails,
  type SubmittedSocialLinks,
  type SubmittedVerificationDetails,
  type VerificationDecision,
  type VerificationStatusValue,
} from "@/lib/validators/verification";

export type QueueStatusTab =
  | "pending"
  | "under_review"
  | "more_info_requested"
  | "verified"
  | "rejected"
  | "all";

export interface AdminQueueItem {
  id: string;
  userId: string;
  roleRequested: UserRole;
  status: VerificationStatusValue;
  decision: VerificationDecision | null;
  queueCategory: Exclude<QueueStatusTab, "all">;
  adminNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewerName: string | null;
  hasCnicFront: boolean;
  hasCnicBack: boolean;
  applicantName: string;
  city: string | null;
  phone: string | null;
  bio: string | null;
  specializations: string[];
  yearsExperience: number | null;
  portfolioCount: number;
  packageCount: number;
}

export interface AdminQueueData {
  items: AdminQueueItem[];
  counts: Record<QueueStatusTab, number>;
}

export type AdminQueueLoadResult =
  | { status: "ok"; data: AdminQueueData }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "error" };

export interface AdminPortfolioItem {
  id: string;
  storagePath: string;
  publicUrl: string;
  caption: string | null;
  sortOrder: number;
}

export interface AdminVerificationHistoryEntry {
  id: string;
  status: VerificationStatusValue;
  decision: VerificationDecision | null;
  adminNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewerName: string | null;
}

export interface AdminVerificationDetail {
  id: string;
  userId: string;
  roleRequested: UserRole;
  status: VerificationStatusValue;
  decision: VerificationDecision | null;
  queueCategory: Exclude<QueueStatusTab, "all">;
  adminNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewerName: string | null;
  applicant: {
    fullName: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    avatarUrl: string | null;
    bio: string | null;
    yearsExperience: number | null;
    specializations: string[];
    styles: string[];
    isVideographer: boolean;
    socialLinks: SubmittedSocialLinks;
    profileVerificationStatus: VerificationStatusValue | null;
    packageCount: number;
  };
  submittedDetails: SubmittedVerificationDetails | null;
  documents: {
    cnicFrontPath: string | null;
    cnicBackPath: string | null;
    cnicFrontSignedUrl: string | null;
    cnicBackSignedUrl: string | null;
    expiresInSeconds: number;
    generatedAt: string;
  };
  portfolio: AdminPortfolioItem[];
  history: AdminVerificationHistoryEntry[];
}

export type AdminDetailLoadResult =
  | { status: "ok"; data: AdminVerificationDetail }
  | { status: "signed-out" }
  | { status: "forbidden"; role: UserRole | null }
  | { status: "not-found" }
  | { status: "error" };

const uuidSchema = z.string().uuid();

function deriveQueueCategory(
  status: VerificationStatusValue,
  decision: VerificationDecision | null
): Exclude<QueueStatusTab, "all"> {
  if (status === "pending") return "pending";
  if (status === "under_review") return "under_review";
  if (status === "verified") return "verified";
  if (decision === "more_info_requested") return "more_info_requested";
  return "rejected";
}

function parseSocialLinksObject(raw: unknown): SubmittedSocialLinks {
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

/**
 * Lists all verification requests for the admin verification queue.
 * Protected by `requireAdmin()` and RLS on `verification_requests`.
 */
export async function listAdminVerificationQueue(): Promise<AdminQueueLoadResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  const { supabase } = auth;

  const { data: requests, error } = await supabase
    .from("verification_requests")
    .select(
      "id, user_id, role_requested, status, decision, admin_note, created_at, reviewed_at, reviewed_by, cnic_front_path, cnic_back_path, submitted_details"
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error || !requests) {
    return { status: "error" };
  }

  const applicantIds = Array.from(new Set(requests.map((r) => r.user_id)));
  const reviewerIds = Array.from(
    new Set(
      requests
        .map((r) => r.reviewed_by)
        .filter((id): id is string => Boolean(id))
    )
  );
  const allProfileIds = Array.from(new Set([...applicantIds, ...reviewerIds]));

  const [profilesRes, phRes, portfolioRes, packagesRes] = await Promise.all([
    allProfileIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name, city, phone")
          .in("id", allProfileIds)
      : Promise.resolve({ data: [], error: null }),
    applicantIds.length > 0
      ? supabase
          .from("photographer_profiles")
          .select("profile_id, bio, specializations, years_experience")
          .in("profile_id", applicantIds)
      : Promise.resolve({ data: [], error: null }),
    applicantIds.length > 0
      ? supabase
          .from("portfolio_images")
          .select("photographer_id")
          .in("photographer_id", applicantIds)
      : Promise.resolve({ data: [], error: null }),
    applicantIds.length > 0
      ? supabase
          .from("packages")
          .select("photographer_id")
          .in("photographer_id", applicantIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p])
  );
  const phMap = new Map(
    (phRes.data ?? []).map((p) => [p.profile_id, p])
  );

  const portfolioCountMap = new Map<string, number>();
  for (const row of portfolioRes.data ?? []) {
    portfolioCountMap.set(
      row.photographer_id,
      (portfolioCountMap.get(row.photographer_id) ?? 0) + 1
    );
  }

  const packageCountMap = new Map<string, number>();
  for (const row of packagesRes.data ?? []) {
    packageCountMap.set(
      row.photographer_id,
      (packageCountMap.get(row.photographer_id) ?? 0) + 1
    );
  }

  const counts: Record<QueueStatusTab, number> = {
    pending: 0,
    under_review: 0,
    more_info_requested: 0,
    verified: 0,
    rejected: 0,
    all: requests.length,
  };

  const items: AdminQueueItem[] = requests.map((row) => {
    const profile = profileMap.get(row.user_id);
    const reviewer = row.reviewed_by ? profileMap.get(row.reviewed_by) : null;
    const ph = phMap.get(row.user_id);
    const submitted = parseSubmittedDetails(row.submitted_details);
    const decision = isVerificationDecision(row.decision) ? row.decision : null;
    const queueCategory = deriveQueueCategory(row.status, decision);

    counts[queueCategory] += 1;

    return {
      id: row.id,
      userId: row.user_id,
      roleRequested: row.role_requested,
      status: row.status,
      decision,
      queueCategory,
      adminNote: row.admin_note,
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at,
      reviewedBy: row.reviewed_by,
      reviewerName: reviewer?.full_name?.trim() || null,
      hasCnicFront: Boolean(row.cnic_front_path),
      hasCnicBack: Boolean(row.cnic_back_path),
      applicantName:
        profile?.full_name?.trim() ||
        submitted?.full_name?.trim() ||
        "Unnamed applicant",
      city: profile?.city?.trim() || submitted?.city?.trim() || null,
      phone: submitted?.phone || profile?.phone?.trim() || null,
      bio: ph?.bio?.trim() || null,
      specializations:
        submitted && submitted.specializations.length > 0
          ? submitted.specializations
          : ph?.specializations ?? [],
      yearsExperience:
        submitted?.years_experience ?? ph?.years_experience ?? null,
      portfolioCount: portfolioCountMap.get(row.user_id) ?? 0,
      packageCount: packageCountMap.get(row.user_id) ?? 0,
    };
  });

  // Sort open requests (pending / under_review) oldest-first for SLA; reviewed newest-first.
  items.sort((a, b) => {
    const aOpen = a.status === "pending" || a.status === "under_review";
    const bOpen = b.status === "pending" || b.status === "under_review";
    if (aOpen && !bOpen) return -1;
    if (!aOpen && bOpen) return 1;
    if (aOpen && bOpen) {
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return {
    status: "ok",
    data: { items, counts },
  };
}

/**
 * Loads one verification request in full for admin review, including:
 * - Short-lived signed URLs (120s) for CNIC front & back in `verification-docs`
 * - Portfolio images from `portfolio`
 * - Submitted details snapshot & current profile data
 * - Review history and reviewer audit info
 */
export async function loadAdminVerificationDetail(
  requestId: string
): Promise<AdminDetailLoadResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return auth.reason === "signed-out"
      ? { status: "signed-out" }
      : { status: "forbidden", role: auth.role };
  }

  if (!uuidSchema.safeParse(requestId).success) {
    return { status: "not-found" };
  }

  const { supabase } = auth;

  const { data: row, error } = await supabase
    .from("verification_requests")
    .select(
      "id, user_id, role_requested, status, decision, admin_note, created_at, reviewed_at, reviewed_by, cnic_front_path, cnic_back_path, submitted_details"
    )
    .eq("id", requestId)
    .maybeSingle();

  if (error) return { status: "error" };
  if (!row) return { status: "not-found" };

  const [
    applicantProfileRes,
    phProfileRes,
    portfolioRes,
    packagesCountRes,
    historyRes,
    frontSignedRes,
    backSignedRes,
    authUserEmail,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, phone, city, avatar_url")
      .eq("id", row.user_id)
      .maybeSingle(),
    supabase
      .from("photographer_profiles")
      .select(
        "bio, specializations, styles, social_links, years_experience, is_videographer, verification_status"
      )
      .eq("profile_id", row.user_id)
      .maybeSingle(),
    supabase
      .from("portfolio_images")
      .select("id, storage_path, caption, sort_order")
      .eq("photographer_id", row.user_id)
      .order("sort_order", { ascending: true }),
    supabase
      .from("packages")
      .select("id", { count: "exact", head: true })
      .eq("photographer_id", row.user_id),
    supabase
      .from("verification_requests")
      .select("id, status, decision, admin_note, created_at, reviewed_at, reviewed_by")
      .eq("user_id", row.user_id)
      .order("created_at", { ascending: false })
      .limit(10),
    row.cnic_front_path
      ? supabase.storage
          .from("verification-docs")
          .createSignedUrl(
            row.cnic_front_path,
            VERIFICATION_SIGNED_URL_TTL_SECONDS
          )
      : Promise.resolve({ data: null, error: null }),
    row.cnic_back_path
      ? supabase.storage
          .from("verification-docs")
          .createSignedUrl(
            row.cnic_back_path,
            VERIFICATION_SIGNED_URL_TTL_SECONDS
          )
      : Promise.resolve({ data: null, error: null }),
    (async () => {
      try {
        const adminClient = createAdminClient();
        const { data } = await adminClient.auth.admin.getUserById(row.user_id);
        return data.user?.email ?? null;
      } catch {
        return null;
      }
    })(),
  ]);

  const reviewerIds = Array.from(
    new Set(
      [row.reviewed_by, ...(historyRes.data ?? []).map((h) => h.reviewed_by)].filter(
        (id): id is string => Boolean(id)
      )
    )
  );

  const reviewerProfilesRes =
    reviewerIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", reviewerIds)
      : { data: [] };

  const reviewerMap = new Map(
    (reviewerProfilesRes.data ?? []).map((r) => [
      r.id,
      r.full_name?.trim() || "Momnt admin",
    ])
  );

  const portfolioBucket = supabase.storage.from("portfolio");
  const portfolio: AdminPortfolioItem[] = (portfolioRes.data ?? []).map(
    (img) => ({
      id: img.id,
      storagePath: img.storage_path,
      publicUrl: portfolioBucket.getPublicUrl(img.storage_path).data.publicUrl,
      caption: img.caption,
      sortOrder: img.sort_order,
    })
  );

  const submitted = parseSubmittedDetails(row.submitted_details);
  const ph = phProfileRes.data;
  const applicantProfile = applicantProfileRes.data;
  const decision = isVerificationDecision(row.decision) ? row.decision : null;

  const currentSocialLinks = parseSocialLinksObject(ph?.social_links);
  const mergedSocialLinks: SubmittedSocialLinks = {
    instagram: submitted?.social_links.instagram ?? currentSocialLinks.instagram,
    facebook: submitted?.social_links.facebook ?? currentSocialLinks.facebook,
    website: submitted?.social_links.website ?? currentSocialLinks.website,
  };

  return {
    status: "ok",
    data: {
      id: row.id,
      userId: row.user_id,
      roleRequested: row.role_requested,
      status: row.status,
      decision,
      queueCategory: deriveQueueCategory(row.status, decision),
      adminNote: row.admin_note,
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at,
      reviewedBy: row.reviewed_by,
      reviewerName: row.reviewed_by
        ? reviewerMap.get(row.reviewed_by) ?? "Momnt admin"
        : null,
      applicant: {
        fullName:
          applicantProfile?.full_name?.trim() ||
          submitted?.full_name?.trim() ||
          "Unnamed applicant",
        email: authUserEmail,
        phone: submitted?.phone || applicantProfile?.phone?.trim() || null,
        city: applicantProfile?.city?.trim() || submitted?.city?.trim() || null,
        avatarUrl: applicantProfile?.avatar_url ?? null,
        bio: ph?.bio?.trim() || null,
        yearsExperience:
          submitted?.years_experience ?? ph?.years_experience ?? null,
        specializations:
          submitted && submitted.specializations.length > 0
            ? submitted.specializations
            : ph?.specializations ?? [],
        styles: ph?.styles ?? [],
        isVideographer: ph?.is_videographer ?? false,
        socialLinks: mergedSocialLinks,
        profileVerificationStatus: ph?.verification_status ?? null,
        packageCount: packagesCountRes.count ?? 0,
      },
      submittedDetails: submitted,
      documents: {
        cnicFrontPath: row.cnic_front_path,
        cnicBackPath: row.cnic_back_path,
        cnicFrontSignedUrl: frontSignedRes.data?.signedUrl ?? null,
        cnicBackSignedUrl: backSignedRes.data?.signedUrl ?? null,
        expiresInSeconds: VERIFICATION_SIGNED_URL_TTL_SECONDS,
        generatedAt: new Date().toISOString(),
      },
      portfolio,
      history: (historyRes.data ?? []).map((h) => ({
        id: h.id,
        status: h.status,
        decision: isVerificationDecision(h.decision) ? h.decision : null,
        adminNote: h.admin_note,
        createdAt: h.created_at,
        reviewedAt: h.reviewed_at,
        reviewerName: h.reviewed_by
          ? reviewerMap.get(h.reviewed_by) ?? "Momnt admin"
          : null,
      })),
    },
  };
}
