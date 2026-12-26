"use server";

import { revalidatePath } from "next/cache";
import {
  closeGigAsAdmin,
  refreshAdminGigReferenceUrls,
  type AdminGigReferenceImage,
} from "@/lib/admin/gigs";
import {
  adminCloseGigSchema,
  adminRefreshGigRefsSchema,
} from "@/lib/validators/admin-gigs";

export type AdminCloseGigActionResult =
  | {
      ok: true;
      gigId: string;
      status: "closed";
      rejectedBidCount: number;
      reason: string;
    }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<"gigId" | "reason", string>>;
    };

export type AdminRefreshGigRefsActionResult =
  | {
      ok: true;
      referenceImages: AdminGigReferenceImage[];
      expiresInSeconds: number;
      generatedAt: string;
    }
  | { ok: false; error: string };

/**
 * Admin-only server action to close an open gig as fake or abusive.
 * Validates with Zod directly, runs the single-transaction `admin_close_gig`
 * RPC, and revalidates admin, client, and photographer gig paths.
 */
export async function closeAdminGigAction(
  input: unknown
): Promise<AdminCloseGigActionResult> {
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
      error:
        fieldErrors.reason ??
        fieldErrors.gigId ??
        "Enter a valid reason for closing this gig.",
      fieldErrors,
    };
  }

  const result = await closeGigAsAdmin(parsed.data);
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      fieldErrors: result.fieldErrors,
    };
  }

  revalidatePath("/admin/gigs");
  revalidatePath(`/admin/gigs/${result.gigId}`);
  revalidatePath("/gigs");
  revalidatePath("/client");
  revalidatePath("/client/gigs");
  revalidatePath(`/client/gigs/${result.gigId}`);
  revalidatePath("/photographer");
  revalidatePath("/photographer/gigs");
  revalidatePath(`/photographer/gigs/${result.gigId}`);
  revalidatePath("/photographer/bids");

  return {
    ok: true,
    gigId: result.gigId,
    status: "closed",
    rejectedBidCount: result.rejectedBidCount,
    reason: result.reason,
  };
}

/**
 * Admin-only server action to refresh short-lived signed URLs for a gig's
 * private reference images.
 */
export async function refreshAdminGigReferenceUrlsAction(
  input: unknown
): Promise<AdminRefreshGigRefsActionResult> {
  const parsed = adminRefreshGigRefsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid gig ID." };
  }

  return refreshAdminGigReferenceUrls(parsed.data.gigId);
}
