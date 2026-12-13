"use server";

import { revalidatePath } from "next/cache";
import { sendVerificationStatusChanged } from "@/lib/email";
import { requireAdmin } from "@/lib/verification/admin-auth";
import {
  VERIFICATION_SIGNED_URL_TTL_SECONDS,
  adminDecisionSchema,
  markUnderReviewSchema,
  type VerificationDecision,
  type VerificationStatusValue,
} from "@/lib/validators/verification";

const FORBIDDEN_MESSAGE = "Forbidden. Admin access is required.";
const SIGNED_OUT_MESSAGE = "Your session has ended. Sign in as an admin to continue.";
const TRY_AGAIN = "Something went wrong on our side. Try again in a moment.";

export type AdminDecisionActionResult =
  | {
      ok: true;
      status: VerificationStatusValue;
      decision: VerificationDecision;
      reviewedAt: string | null;
      reviewedByName: string;
      notificationCreated: boolean;
      emailMode: "resend" | "dev" | "skipped";
    }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<"requestId" | "decision" | "adminNote", string>>;
    };

export type AdminUnderReviewResult =
  | { ok: true; status: "under_review"; reviewedAt: string | null }
  | { ok: false; error: string };

export type RefreshSignedUrlsResult =
  | {
      ok: true;
      cnicFrontSignedUrl: string | null;
      cnicBackSignedUrl: string | null;
      expiresInSeconds: number;
      generatedAt: string;
    }
  | { ok: false; error: string };

/**
 * Moves a `pending` verification request to `under_review` and logs the reviewer.
 * Strictly admin-only (checked via `is_admin()` RPC + `profiles.role` + RLS).
 */
export async function markVerificationUnderReview(
  input: unknown
): Promise<AdminUnderReviewResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.reason === "signed-out" ? SIGNED_OUT_MESSAGE : FORBIDDEN_MESSAGE,
    };
  }

  const parsed = markUnderReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid verification request ID." };
  }

  const { supabase } = auth;
  const { requestId } = parsed.data;

  const { data: existing, error: fetchError } = await supabase
    .from("verification_requests")
    .select("id, user_id, role_requested, status")
    .eq("id", requestId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false, error: "Verification request not found." };
  }

  if (existing.status !== "pending") {
    return {
      ok: false,
      error: "Only pending requests can be marked under review.",
    };
  }

  const { data: updated, error: updateError } = await supabase
    .from("verification_requests")
    .update({ status: "under_review" })
    .eq("id", requestId)
    .select("status, reviewed_at")
    .single();

  if (updateError || !updated) {
    return { ok: false, error: TRY_AGAIN };
  }

  await sendVerificationStatusChanged({
    userId: existing.user_id,
    role: existing.role_requested,
    status: "under_review",
  });

  revalidatePath("/admin");
  revalidatePath(`/admin/verification/${requestId}`);
  revalidatePath("/photographer");
  revalidatePath("/photographer/verification");

  return {
    ok: true,
    status: "under_review",
    reviewedAt: updated.reviewed_at,
  };
}

/**
 * Generates fresh short-lived (120s) signed URLs for CNIC front & back.
 * Strictly admin-only (checked via `requireAdmin()` + `verification-docs` storage RLS).
 */
export async function refreshVerificationDocumentUrls(
  input: unknown
): Promise<RefreshSignedUrlsResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.reason === "signed-out" ? SIGNED_OUT_MESSAGE : FORBIDDEN_MESSAGE,
    };
  }

  const parsed = markUnderReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid verification request ID." };
  }

  const { supabase } = auth;
  const { data: row, error } = await supabase
    .from("verification_requests")
    .select("cnic_front_path, cnic_back_path")
    .eq("id", parsed.data.requestId)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, error: "Verification request not found." };
  }

  const bucket = supabase.storage.from("verification-docs");
  const [frontRes, backRes] = await Promise.all([
    row.cnic_front_path
      ? bucket.createSignedUrl(
          row.cnic_front_path,
          VERIFICATION_SIGNED_URL_TTL_SECONDS
        )
      : Promise.resolve({ data: null, error: null }),
    row.cnic_back_path
      ? bucket.createSignedUrl(
          row.cnic_back_path,
          VERIFICATION_SIGNED_URL_TTL_SECONDS
        )
      : Promise.resolve({ data: null, error: null }),
  ]);

  return {
    ok: true,
    cnicFrontSignedUrl: frontRes.data?.signedUrl ?? null,
    cnicBackSignedUrl: backRes.data?.signedUrl ?? null,
    expiresInSeconds: VERIFICATION_SIGNED_URL_TTL_SECONDS,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Takes an admin verification decision:
 * - `approved` -> sets status to `verified` (syncs `photographer_profiles.verification_status = 'verified'`)
 * - `rejected` -> requires a reason in `adminNote`, sets status to `rejected`
 * - `more_info_requested` -> requires a note in `adminNote`, sets status to `rejected` with
 *   `decision = 'more_info_requested'` so the applicant can resubmit cleanly
 *
 * Security & audit:
 * - Verifies `is_admin()` on the server before any read or write.
 * - Updates through the authenticated admin's Supabase client so RLS enforces `is_admin()`.
 * - Postgres trigger `stamp_verification_review` records `reviewed_by` and `reviewed_at`.
 * - Sends status email and inserts a `public.notifications` record.
 */
export async function decideVerificationRequest(
  input: unknown
): Promise<AdminDecisionActionResult> {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return {
      ok: false,
      error: auth.reason === "signed-out" ? SIGNED_OUT_MESSAGE : FORBIDDEN_MESSAGE,
    };
  }

  const parsed = adminDecisionSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<
      Record<"requestId" | "decision" | "adminNote", string>
    > = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (
        (key === "requestId" || key === "decision" || key === "adminNote") &&
        !fieldErrors[key]
      ) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      error:
        fieldErrors.adminNote ??
        fieldErrors.decision ??
        fieldErrors.requestId ??
        "Check the review form and try again.",
      fieldErrors,
    };
  }

  const { supabase, adminName } = auth;
  const { requestId, decision, adminNote } = parsed.data;

  const { data: existing, error: fetchError } = await supabase
    .from("verification_requests")
    .select("id, user_id, role_requested, status")
    .eq("id", requestId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false, error: "Verification request not found." };
  }

  const nextStatus: VerificationStatusValue =
    decision === "approved" ? "verified" : "rejected";

  const { data: updated, error: updateError } = await supabase
    .from("verification_requests")
    .update({
      status: nextStatus,
      decision,
      admin_note: adminNote ?? null,
    })
    .eq("id", requestId)
    .select("id, status, decision, reviewed_at, reviewed_by")
    .single();

  if (updateError || !updated) {
    return { ok: false, error: TRY_AGAIN };
  }

  // Send status email + create in-app notification row.
  const notifyResult = await sendVerificationStatusChanged({
    userId: existing.user_id,
    role: existing.role_requested,
    status: nextStatus,
    decision,
    adminNote: adminNote ?? null,
  });

  revalidatePath("/admin");
  revalidatePath(`/admin/verification/${requestId}`);
  revalidatePath("/photographer");
  revalidatePath("/photographer/verification");
  revalidatePath("/photographers");
  revalidatePath(`/photographers/${existing.user_id}`);

  return {
    ok: true,
    status: updated.status,
    decision,
    reviewedAt: updated.reviewed_at,
    reviewedByName: adminName,
    notificationCreated: notifyResult.notification.ok,
    emailMode: notifyResult.email.ok ? notifyResult.email.mode : "skipped",
  };
}
