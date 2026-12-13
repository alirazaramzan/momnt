"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validators/auth";
import {
  VERIFICATION_DOC_MAX_BYTES,
  VERIFICATION_DOC_SIZE_MESSAGE,
  VERIFICATION_DOC_TYPE_MESSAGE,
  photographerVerificationSchema,
  sniffImageType,
  vendorVerificationSchema,
  type SubmittedSocialLinks,
  type VerificationSubmissionField,
  type VerificationSubmissionResult,
} from "@/lib/validators/verification";

const SIGNED_OUT = "Your session has ended. Sign in again, then retry.";
const TRY_AGAIN = "Something went wrong on our side. Try again in a moment.";
const UNSUPPORTED_ROLE =
  "Only photographer and vendor accounts can submit verification documents.";

async function validateDocFile(
  entry: FormDataEntryValue | null,
  label: string
): Promise<
  | { ok: true; bytes: Uint8Array; mime: string; ext: string }
  | { ok: false; error: string }
> {
  if (!(entry instanceof File) || entry.size === 0) {
    return { ok: false, error: `Upload your ${label}` };
  }
  if (entry.size > VERIFICATION_DOC_MAX_BYTES) {
    return { ok: false, error: VERIFICATION_DOC_SIZE_MESSAGE };
  }
  const bytes = new Uint8Array(await entry.arrayBuffer());
  const detected = sniffImageType(bytes);
  if (!detected) {
    return { ok: false, error: VERIFICATION_DOC_TYPE_MESSAGE };
  }
  return { ok: true, bytes, mime: detected.mime, ext: detected.ext };
}

/**
 * Submits a verification request for the signed-in photographer (or vendor).
 *
 * Security & integrity:
 * - Validates all fields with Zod and sniffs real image bytes for CNIC front/back.
 * - Blocks resubmission if already verified or if a `pending`/`under_review`
 *   request exists (backed by the DB unique index `verification_requests_one_open_per_user`).
 * - Uploads CNIC photos to the private `verification-docs` bucket under
 *   `{user.id}/...` using the user's Supabase client so storage RLS applies.
 * - Saves confirmed details to `profiles` / `photographer_profiles` and stores
 *   an immutable snapshot in `verification_requests.submitted_details`.
 */
export async function submitVerificationRequest(
  formData: FormData
): Promise<VerificationSubmissionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, fieldErrors: {}, formError: SIGNED_OUT };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, full_name, city")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return { ok: false, fieldErrors: {}, formError: TRY_AGAIN };
  }

  if (profile.role !== "photographer" && profile.role !== "vendor") {
    return { ok: false, fieldErrors: {}, formError: UNSUPPORTED_ROLE };
  }

  // Block resubmission if already verified or if an open request exists.
  if (profile.role === "photographer") {
    const { data: phRow } = await supabase
      .from("photographer_profiles")
      .select("verification_status")
      .eq("profile_id", user.id)
      .maybeSingle();

    if (phRow?.verification_status === "verified") {
      return {
        ok: false,
        fieldErrors: {},
        formError: "Your account is already verified.",
      };
    }
  }

  const { data: openRequest, error: openCheckError } = await supabase
    .from("verification_requests")
    .select("id, status")
    .eq("user_id", user.id)
    .in("status", ["pending", "under_review"])
    .limit(1)
    .maybeSingle();

  if (openCheckError) {
    return { ok: false, fieldErrors: {}, formError: TRY_AGAIN };
  }

  if (openRequest) {
    return {
      ok: false,
      fieldErrors: {},
      formError:
        openRequest.status === "under_review"
          ? "Your verification request is currently under review. You cannot resubmit until our team finishes reviewing it."
          : "You already have a pending verification request. You cannot resubmit until it has been reviewed.",
    };
  }

  // Validate text fields with Zod.
  const rawSpecializations = formData
    .getAll("specializations")
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0);

  const rawFields = {
    phone: typeof formData.get("phone") === "string" ? String(formData.get("phone")) : "",
    years_experience:
      typeof formData.get("years_experience") === "string"
        ? String(formData.get("years_experience"))
        : "",
    specializations: rawSpecializations,
    instagram:
      typeof formData.get("instagram") === "string"
        ? String(formData.get("instagram"))
        : "",
    facebook:
      typeof formData.get("facebook") === "string"
        ? String(formData.get("facebook"))
        : "",
    website:
      typeof formData.get("website") === "string"
        ? String(formData.get("website"))
        : "",
  };

  const fieldErrors: Partial<Record<VerificationSubmissionField, string>> = {};

  let validatedPhone = "";
  let validatedExperience: number | null = null;
  let validatedSpecializations: string[] = [];
  const socialLinks: SubmittedSocialLinks = {};

  if (profile.role === "photographer") {
    const parsed = photographerVerificationSchema.safeParse(rawFields);
    if (!parsed.success) {
      Object.assign(
        fieldErrors,
        toFieldErrors<VerificationSubmissionField>(parsed.error)
      );
    } else {
      validatedPhone = parsed.data.phone;
      validatedExperience = parsed.data.years_experience;
      validatedSpecializations = parsed.data.specializations;
      if (parsed.data.instagram) socialLinks.instagram = parsed.data.instagram;
      if (parsed.data.facebook) socialLinks.facebook = parsed.data.facebook;
      if (parsed.data.website) socialLinks.website = parsed.data.website;
    }
  } else {
    const parsed = vendorVerificationSchema.safeParse(rawFields);
    if (!parsed.success) {
      Object.assign(
        fieldErrors,
        toFieldErrors<VerificationSubmissionField>(parsed.error)
      );
    } else {
      validatedPhone = parsed.data.phone;
      if (parsed.data.instagram) socialLinks.instagram = parsed.data.instagram;
      if (parsed.data.facebook) socialLinks.facebook = parsed.data.facebook;
      if (parsed.data.website) socialLinks.website = parsed.data.website;
    }
  }

  // Validate CNIC front & back files before uploading anything.
  const [frontCheck, backCheck] = await Promise.all([
    validateDocFile(formData.get("cnic_front"), "CNIC front image"),
    validateDocFile(formData.get("cnic_back"), "CNIC back image"),
  ]);

  if (!frontCheck.ok) fieldErrors.cnic_front = frontCheck.error;
  if (!backCheck.ok) fieldErrors.cnic_back = backCheck.error;

  if (Object.keys(fieldErrors).length > 0 || !frontCheck.ok || !backCheck.ok) {
    return {
      ok: false,
      fieldErrors,
      formError: "Check the highlighted fields and try again.",
    };
  }

  // Upload both files to the private verification-docs bucket under {user.id}/.
  const stamp = Date.now();
  const frontPath = `${user.id}/cnic-front-${stamp}-${randomUUID().slice(0, 8)}.${frontCheck.ext}`;
  const backPath = `${user.id}/cnic-back-${stamp}-${randomUUID().slice(0, 8)}.${backCheck.ext}`;

  const bucket = supabase.storage.from("verification-docs");
  const { error: frontUploadError } = await bucket.upload(
    frontPath,
    frontCheck.bytes,
    {
      contentType: frontCheck.mime,
      upsert: false,
    }
  );
  if (frontUploadError) {
    return {
      ok: false,
      fieldErrors: { cnic_front: "Could not upload CNIC front image. Try again." },
      formError: TRY_AGAIN,
    };
  }

  const { error: backUploadError } = await bucket.upload(
    backPath,
    backCheck.bytes,
    {
      contentType: backCheck.mime,
      upsert: false,
    }
  );
  if (backUploadError) {
    return {
      ok: false,
      fieldErrors: { cnic_back: "Could not upload CNIC back image. Try again." },
      formError: TRY_AGAIN,
    };
  }

  // Save confirmed details onto profiles and photographer_profiles.
  const { error: phoneUpdateError } = await supabase
    .from("profiles")
    .update({ phone: validatedPhone })
    .eq("id", user.id);

  if (phoneUpdateError) {
    return { ok: false, fieldErrors: {}, formError: TRY_AGAIN };
  }

  if (profile.role === "photographer") {
    const { data: existingPh } = await supabase
      .from("photographer_profiles")
      .select("profile_id")
      .eq("profile_id", user.id)
      .maybeSingle();

    if (existingPh) {
      const { error: phUpdateError } = await supabase
        .from("photographer_profiles")
        .update({
          years_experience: validatedExperience,
          specializations: validatedSpecializations,
          social_links: socialLinks,
        })
        .eq("profile_id", user.id);

      if (phUpdateError) {
        return { ok: false, fieldErrors: {}, formError: TRY_AGAIN };
      }
    } else {
      const { error: phInsertError } = await supabase
        .from("photographer_profiles")
        .insert({
          profile_id: user.id,
          years_experience: validatedExperience,
          specializations: validatedSpecializations,
          social_links: socialLinks,
          verification_status: "pending",
        });

      if (phInsertError) {
        return { ok: false, fieldErrors: {}, formError: TRY_AGAIN };
      }
    }
  }

  // Create the verification_requests row with status = 'pending'.
  const submittedDetails = {
    full_name: profile.full_name,
    city: profile.city,
    phone: validatedPhone,
    years_experience: validatedExperience,
    specializations: validatedSpecializations,
    social_links: socialLinks,
  };

  const { data: inserted, error: insertError } = await supabase
    .from("verification_requests")
    .insert({
      user_id: user.id,
      role_requested: profile.role,
      cnic_front_path: frontPath,
      cnic_back_path: backPath,
      status: "pending",
      submitted_details: submittedDetails,
    })
    .select("id, status")
    .single();

  if (insertError || !inserted) {
    if (insertError?.code === "23505") {
      return {
        ok: false,
        fieldErrors: {},
        formError:
          "You already have a verification request waiting for review.",
      };
    }
    return { ok: false, fieldErrors: {}, formError: TRY_AGAIN };
  }

  revalidatePath("/photographer");
  revalidatePath("/photographer/verification");
  revalidatePath("/admin");

  return {
    ok: true,
    requestId: inserted.id,
    status: inserted.status,
  };
}
