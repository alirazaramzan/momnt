"use server";

import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { PREVIEW_LAB_BUCKET } from "@/lib/preview-lab/types";
import {
  createPreviewUploadUrlSchema,
  sanitizePreviewLeafName,
} from "@/lib/validators/preview-lab";

export type CreatePreviewUploadUrlResult =
  | {
      ok: true;
      signedUrl: string;
      storagePath: string;
      bucket: typeof PREVIEW_LAB_BUCKET;
    }
  | {
      ok: false;
      error: string;
    };

const SIGNED_OUT = "Your session has ended. Sign in again, then retry.";
const FORBIDDEN = "Only photographer accounts can upload to preview lab.";
const TRY_AGAIN =
  "Could not prepare a private upload link. Check your connection and retry.";

/**
 * Validates preview metadata with zod, verifies the signed-in user has
 * role = 'photographer', and mints a signed upload URL inside their own
 * `{user_id}/` folder of the private `preview-lab` bucket.
 *
 * Uses the user's Supabase server client (anon key + session cookie) so
 * storage.objects Row Level Security applies.
 */
export async function createPreviewUploadUrl(
  input: unknown
): Promise<CreatePreviewUploadUrlResult> {
  const parsed = createPreviewUploadUrlSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid preview file.";
    return { ok: false, error: firstIssue };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return { ok: false, error: TRY_AGAIN };
  }
  if (profile.role !== "photographer") {
    return { ok: false, error: FORBIDDEN };
  }

  const safeLeaf = sanitizePreviewLeafName(parsed.data.previewFileName);
  const stamp = Date.now();
  const suffix = randomUUID().slice(0, 8);
  const storagePath = `${user.id}/${stamp}-${suffix}-${safeLeaf}`;

  const { data, error } = await supabase.storage
    .from(PREVIEW_LAB_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: true });

  if (error || !data?.signedUrl) {
    return { ok: false, error: TRY_AGAIN };
  }

  return {
    ok: true,
    signedUrl: data.signedUrl,
    storagePath: data.path,
    bucket: PREVIEW_LAB_BUCKET,
  };
}
