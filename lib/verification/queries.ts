import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/auth/roles";
import {
  deriveBannerState,
  isVerificationDecision,
  parseSubmittedDetails,
  type SubmittedVerificationDetails,
  type VerificationBannerState,
  type VerificationDecision,
  type VerificationStatusValue,
} from "@/lib/validators/verification";

export interface UserVerificationRequestSummary {
  id: string;
  roleRequested: UserRole;
  status: VerificationStatusValue;
  decision: VerificationDecision | null;
  adminNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  hasCnicFront: boolean;
  hasCnicBack: boolean;
  submittedDetails: SubmittedVerificationDetails | null;
}

export interface UserVerificationBannerInfo {
  bannerState: VerificationBannerState;
  profileStatus: VerificationStatusValue;
  latestRequestId: string | null;
  adminNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface UserVerificationState {
  role: UserRole;
  fullName: string;
  city: string;
  phone: string;
  yearsExperience: string;
  specializations: string[];
  instagram: string;
  facebook: string;
  website: string;
  portfolioCount: number;
  banner: UserVerificationBannerInfo;
  canSubmit: boolean;
  blockReason: string | null;
  latestRequest: UserVerificationRequestSummary | null;
  history: UserVerificationRequestSummary[];
}

export type UserVerificationLoadResult =
  | { status: "ok"; data: UserVerificationState }
  | { status: "signed-out" }
  | { status: "unsupported-role" }
  | { status: "error" };

function linkFrom(links: unknown, key: string): string {
  if (links && typeof links === "object" && !Array.isArray(links)) {
    const value = (links as Record<string, unknown>)[key];
    if (typeof value === "string") return value;
  }
  return "";
}

function mapRequestRow(row: {
  id: string;
  role_requested: UserRole;
  status: VerificationStatusValue;
  decision: string | null;
  admin_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  cnic_front_path: string | null;
  cnic_back_path: string | null;
  submitted_details: unknown;
}): UserVerificationRequestSummary {
  return {
    id: row.id,
    roleRequested: row.role_requested,
    status: row.status,
    decision: isVerificationDecision(row.decision) ? row.decision : null,
    adminNote: row.admin_note,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    hasCnicFront: Boolean(row.cnic_front_path),
    hasCnicBack: Boolean(row.cnic_back_path),
    submittedDetails: parseSubmittedDetails(row.submitted_details),
  };
}

/**
 * Lightweight loader for the dashboard banner (avoids loading full history).
 */
export async function loadUserVerificationBanner(
  profileStatusHint?: VerificationStatusValue
): Promise<UserVerificationBannerInfo | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [profileRes, latestReqRes] = await Promise.all([
    profileStatusHint
      ? Promise.resolve({ data: { verification_status: profileStatusHint } })
      : supabase
          .from("photographer_profiles")
          .select("verification_status")
          .eq("profile_id", user.id)
          .maybeSingle(),
    supabase
      .from("verification_requests")
      .select("id, status, decision, admin_note, created_at, reviewed_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const profileStatus: VerificationStatusValue =
    profileRes.data?.verification_status ?? "pending";
  const latest = latestReqRes.data ?? null;

  const bannerState = deriveBannerState(profileStatus, latest);

  return {
    bannerState,
    profileStatus,
    latestRequestId: latest?.id ?? null,
    adminNote: latest?.admin_note ?? null,
    submittedAt: latest?.created_at ?? null,
    reviewedAt: latest?.reviewed_at ?? null,
  };
}

/**
 * Full verification state for `/photographer/verification` (and future vendor/mentor flows).
 */
export async function loadUserVerificationState(): Promise<UserVerificationLoadResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "signed-out" };

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, full_name, phone, city")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) return { status: "error" };

  if (profile.role !== "photographer" && profile.role !== "vendor") {
    return { status: "unsupported-role" };
  }

  const [photographerRes, portfolioCountRes, requestsRes] = await Promise.all([
    profile.role === "photographer"
      ? supabase
          .from("photographer_profiles")
          .select(
            "verification_status, years_experience, specializations, social_links"
          )
          .eq("profile_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    profile.role === "photographer"
      ? supabase
          .from("portfolio_images")
          .select("id", { count: "exact", head: true })
          .eq("photographer_id", user.id)
      : Promise.resolve({ count: 0, error: null }),
    supabase
      .from("verification_requests")
      .select(
        "id, role_requested, status, decision, admin_note, reviewed_at, created_at, cnic_front_path, cnic_back_path, submitted_details"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (photographerRes.error || requestsRes.error) {
    return { status: "error" };
  }

  const ph = photographerRes.data;
  const profileStatus: VerificationStatusValue =
    ph?.verification_status ?? "pending";
  const history = (requestsRes.data ?? []).map(mapRequestRow);
  const latestRequest = history[0] ?? null;
  const bannerState = deriveBannerState(profileStatus, latestRequest);

  let canSubmit = true;
  let blockReason: string | null = null;

  if (bannerState === "verified") {
    canSubmit = false;
    blockReason = "Your account is already verified.";
  } else if (bannerState === "pending" || bannerState === "under_review") {
    canSubmit = false;
    blockReason =
      bannerState === "under_review"
        ? "Your documents are currently under review. Resubmission is locked until Momnt finishes checking them."
        : "Your verification request is waiting in the queue. Resubmission is locked while it is pending.";
  }

  return {
    status: "ok",
    data: {
      role: profile.role,
      fullName: profile.full_name ?? "",
      city: profile.city ?? "",
      phone: profile.phone ?? "",
      yearsExperience: ph?.years_experience?.toString() ?? "",
      specializations: ph?.specializations ?? [],
      instagram: linkFrom(ph?.social_links, "instagram"),
      facebook: linkFrom(ph?.social_links, "facebook"),
      website: linkFrom(ph?.social_links, "website"),
      portfolioCount: portfolioCountRes.count ?? 0,
      banner: {
        bannerState,
        profileStatus,
        latestRequestId: latestRequest?.id ?? null,
        adminNote: latestRequest?.adminNote ?? null,
        submittedAt: latestRequest?.createdAt ?? null,
        reviewedAt: latestRequest?.reviewedAt ?? null,
      },
      canSubmit,
      blockReason,
      latestRequest,
      history,
    },
  };
}
