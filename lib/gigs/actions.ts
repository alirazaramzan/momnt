"use server";

import { revalidatePath } from "next/cache";
import {
  notifyGigAwardEmails,
  notifyGigBidReceived,
  sendGigOwnerMessage,
} from "@/lib/email/notifications";
import { expireOverdueGigsSafe } from "@/lib/gigs/queries";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validators/auth";
import { formatIsoDateHuman } from "@/lib/validators/booking";
import {
  ALLOWED_GIG_IMAGE_TYPES,
  awardBidSchema,
  closeGigSchema,
  createGigSchema,
  MAX_GIG_REFERENCE_BYTES,
  MAX_GIG_REFERENCE_IMAGES,
  messageBidderSchema,
  parseBidDeadlineToIso,
  sanitizeReferenceFileName,
  submitBidSchema,
  updateBidStatusSchema,
  type DbBidStatus,
} from "@/lib/validators/gigs";

const SIGNED_OUT = "Sign in to your Momnt account to continue.";
const TRY_AGAIN = "Something went wrong on our side. Try again in a moment.";

function revalidateGigPaths(gigId?: string | null) {
  revalidatePath("/gigs");
  revalidatePath("/client");
  revalidatePath("/client/gigs");
  revalidatePath("/client/bookings");
  revalidatePath("/photographer");
  revalidatePath("/photographer/gigs");
  revalidatePath("/photographer/bids");
  revalidatePath("/photographer/projects");
  revalidatePath("/photographer/calendar");
  if (gigId) {
    revalidatePath(`/client/gigs/${gigId}`);
    revalidatePath(`/photographer/gigs/${gigId}`);
  }
}

// ---------------------------------------------------------------------------
// 1. Post a gig (clients & agencies only)
// ---------------------------------------------------------------------------

export type CreateGigActionResult =
  | { ok: true; gigId: string; referenceCount: number }
  | { ok: false; error: string; fieldErrors?: Partial<Record<string, string>> };

export async function createGigAction(
  formData: FormData
): Promise<CreateGigActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "client" && profile?.role !== "agency") {
    return {
      ok: false,
      error: "Only client and agency accounts can post gigs.",
    };
  }

  const parsed = createGigSchema.safeParse({
    title: formData.get("title"),
    eventType: formData.get("eventType"),
    city: formData.get("city"),
    eventDate: formData.get("eventDate"),
    hours: formData.get("hours"),
    budgetMin: formData.get("budgetMin"),
    budgetMax: formData.get("budgetMax"),
    description: formData.get("description") ?? "",
    bidDeadline: formData.get("bidDeadline"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Check the highlighted fields and try again.",
      fieldErrors: toFieldErrors(parsed.error),
    };
  }

  const deadlineIso = parseBidDeadlineToIso(parsed.data.bidDeadline);
  if (!deadlineIso) {
    return {
      ok: false,
      error: "Select a valid bid deadline.",
      fieldErrors: { bidDeadline: "Select a valid bid deadline." },
    };
  }

  // Validate reference images before inserting the gig row.
  const rawFiles = formData
    .getAll("referenceImages")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (rawFiles.length > MAX_GIG_REFERENCE_IMAGES) {
    return {
      ok: false,
      error: `Upload at most ${MAX_GIG_REFERENCE_IMAGES} reference images.`,
      fieldErrors: {
        referenceImages: `Upload at most ${MAX_GIG_REFERENCE_IMAGES} reference images.`,
      },
    };
  }

  for (const file of rawFiles) {
    if (
      !ALLOWED_GIG_IMAGE_TYPES.includes(
        file.type as (typeof ALLOWED_GIG_IMAGE_TYPES)[number]
      )
    ) {
      return {
        ok: false,
        error: `"${file.name}" must be a JPEG, PNG, or WebP image.`,
        fieldErrors: {
          referenceImages: `"${file.name}" must be a JPEG, PNG, or WebP image.`,
        },
      };
    }
    if (file.size > MAX_GIG_REFERENCE_BYTES) {
      return {
        ok: false,
        error: `"${file.name}" exceeds the 5 MB per-image limit.`,
        fieldErrors: {
          referenceImages: `"${file.name}" exceeds the 5 MB per-image limit.`,
        },
      };
    }
  }

  // Insert the gig row via RLS-scoped user client.
  const { data: createdGig, error: insertError } = await supabase
    .from("gigs")
    .insert({
      client_id: user.id,
      title: parsed.data.title,
      event_type: parsed.data.eventType,
      event_date: parsed.data.eventDate,
      city: parsed.data.city,
      hours: parsed.data.hours,
      budget_min: parsed.data.budgetMin,
      budget_max: parsed.data.budgetMax,
      description: parsed.data.description,
      bid_deadline: deadlineIso,
      status: "open",
    })
    .select("id")
    .single();

  if (insertError || !createdGig) {
    return {
      ok: false,
      error: insertError?.message || TRY_AGAIN,
    };
  }

  // Upload any attached reference images into gig-references/{gigId}/...
  const uploadedPaths: string[] = [];
  if (rawFiles.length > 0) {
    const stamp = Date.now();
    for (let i = 0; i < rawFiles.length; i++) {
      const file = rawFiles[i];
      const safeName = sanitizeReferenceFileName(file.name);
      const storagePath = `${createdGig.id}/${stamp}-${i + 1}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      const { error: uploadErr } = await supabase.storage
        .from("gig-references")
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: false,
        });

      if (!uploadErr) {
        uploadedPaths.push(storagePath);
      }
    }

    if (uploadedPaths.length > 0) {
      await supabase
        .from("gigs")
        .update({ reference_images: uploadedPaths })
        .eq("id", createdGig.id)
        .eq("client_id", user.id);
    }
  }

  revalidateGigPaths(createdGig.id);
  return {
    ok: true,
    gigId: createdGig.id,
    referenceCount: uploadedPaths.length,
  };
}

// ---------------------------------------------------------------------------
// 2. Place or update a bid (verified photographers only, one per gig)
// ---------------------------------------------------------------------------

export type SubmitBidActionResult =
  | { ok: true; bidId: string; updated: boolean }
  | { ok: false; error: string; fieldErrors?: Partial<Record<string, string>> };

export async function submitBidAction(
  input: unknown
): Promise<SubmitBidActionResult> {
  const parsed = submitBidSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Check your bid details and try again.",
      fieldErrors: toFieldErrors(parsed.error),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const [{ data: profile }, { data: phProfile }] = await Promise.all([
    supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("photographer_profiles")
      .select("verification_status")
      .eq("profile_id", user.id)
      .maybeSingle(),
  ]);

  if (profile?.role !== "photographer") {
    return {
      ok: false,
      error: "Only verified photographers can place bids on gigs.",
    };
  }
  if (phProfile?.verification_status !== "verified") {
    return {
      ok: false,
      error:
        "Complete verification before placing bids on open gigs.",
    };
  }

  // Expire overdue gigs before checking gig status.
  await expireOverdueGigsSafe(supabase);

  const { gigId, price, message, packageId, portfolioImageIds } = parsed.data;

  // Fetch gig metadata (using admin to produce an exact message if expired/closed).
  const admin = createAdminClient();
  const { data: gigMeta } = await admin
    .from("gigs")
    .select("id, client_id, title, event_type, event_date, city, bid_deadline, status")
    .eq("id", gigId)
    .maybeSingle();

  if (!gigMeta) {
    return { ok: false, error: "This gig could not be found." };
  }
  if (
    gigMeta.status !== "open" ||
    new Date(gigMeta.bid_deadline).getTime() <= Date.now()
  ) {
    return {
      ok: false,
      error: "Bidding on this gig has closed because the deadline has passed.",
    };
  }

  // Check if photographer already has a bid on this gig (RLS allows reading own bid).
  const { data: existingBid } = await supabase
    .from("bids")
    .select("id, status")
    .eq("gig_id", gigId)
    .eq("photographer_id", user.id)
    .maybeSingle();

  if (existingBid) {
    if (existingBid.status === "awarded" || existingBid.status === "rejected") {
      return {
        ok: false,
        error: "This bid can no longer be edited.",
      };
    }

    const { error: updateErr } = await supabase
      .from("bids")
      .update({
        price,
        message,
        package_id: packageId,
        portfolio_image_ids: portfolioImageIds,
      })
      .eq("id", existingBid.id)
      .eq("photographer_id", user.id);

    if (updateErr) {
      return {
        ok: false,
        error: mapBidSqlError(updateErr.message),
      };
    }

    revalidateGigPaths(gigId);
    return { ok: true, bidId: existingBid.id, updated: true };
  }

  // Insert new bid via RLS-scoped user client.
  const { data: inserted, error: insertErr } = await supabase
    .from("bids")
    .insert({
      gig_id: gigId,
      photographer_id: user.id,
      price,
      message,
      package_id: packageId,
      portfolio_image_ids: portfolioImageIds,
      status: "submitted",
    })
    .select("id")
    .single();

  if (insertErr || !inserted) {
    return {
      ok: false,
      error: mapBidSqlError(insertErr?.message),
    };
  }

  if (gigMeta.client_id) {
    notifyGigBidReceived({
      gigId: gigMeta.id,
      bidId: inserted.id,
      clientId: gigMeta.client_id,
      photographerId: user.id,
      photographerName: profile.full_name,
      gigTitle: gigMeta.title,
      eventType: gigMeta.event_type,
      eventDate: formatIsoDateHuman(gigMeta.event_date, "long"),
      city: gigMeta.city,
      pricePkr: price,
      message,
    });
  }

  revalidateGigPaths(gigId);
  return { ok: true, bidId: inserted.id, updated: false };
}

function mapBidSqlError(rawMessage?: string): string {
  const msg = (rawMessage ?? "").toLowerCase();
  if (msg.includes("bids_gig_photographer_key") || msg.includes("duplicate")) {
    return "You have already placed a bid on this gig.";
  }
  if (msg.includes("row-level security") || msg.includes("closed")) {
    return "Bidding on this gig has closed or requires a verified photographer account.";
  }
  if (msg.includes("own package")) {
    return "Select one of your own packages.";
  }
  if (msg.includes("own portfolio")) {
    return "Select only images from your own portfolio.";
  }
  return rawMessage || TRY_AGAIN;
}

// ---------------------------------------------------------------------------
// 3. Shortlist / un-shortlist / reject a bid (gig owner only)
// ---------------------------------------------------------------------------

export type UpdateBidStatusResult =
  | { ok: true; bidId: string; status: DbBidStatus }
  | { ok: false; error: string };

export async function updateBidStatusAction(
  input: unknown
): Promise<UpdateBidStatusResult> {
  const parsed = updateBidStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid bid action.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const { gigId, bidId, status } = parsed.data;

  // RLS + enforce_bid_update trigger ensure only the gig owner can change status.
  const { data: updated, error } = await supabase
    .from("bids")
    .update({ status })
    .eq("id", bidId)
    .eq("gig_id", gigId)
    .select("id, status")
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message || TRY_AGAIN };
  }
  if (!updated) {
    return {
      ok: false,
      error: "Bid not found or you do not have permission to update it.",
    };
  }

  revalidateGigPaths(gigId);
  return { ok: true, bidId: updated.id, status: updated.status };
}

// ---------------------------------------------------------------------------
// 4. Message a bidder (gig owner only)
// ---------------------------------------------------------------------------

export type MessageBidderResult =
  | { ok: true }
  | { ok: false; error: string };

export async function messageBidderAction(
  input: unknown
): Promise<MessageBidderResult> {
  const parsed = messageBidderSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Enter a message to send.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const { gigId, bidId, message } = parsed.data;

  const { data: gig } = await supabase
    .from("gigs")
    .select("id, client_id, title, event_date, city")
    .eq("id", gigId)
    .eq("client_id", user.id)
    .maybeSingle();

  if (!gig) {
    return {
      ok: false,
      error: "Only the gig owner can message bidders on this gig.",
    };
  }

  const { data: bid } = await supabase
    .from("bids")
    .select("id, photographer_id")
    .eq("id", bidId)
    .eq("gig_id", gigId)
    .maybeSingle();

  if (!bid || !bid.photographer_id) {
    return { ok: false, error: "Bidder could not be found." };
  }

  const delivered = await sendGigOwnerMessage({
    gigId: gig.id,
    bidId: bid.id,
    clientId: user.id,
    photographerId: bid.photographer_id,
    gigTitle: gig.title,
    eventDate: formatIsoDateHuman(gig.event_date, "long"),
    city: gig.city,
    message,
  });

  if (!delivered.notification.ok && !delivered.email.ok) {
    return { ok: false, error: TRY_AGAIN };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// 5. Award a bid in one database transaction (gig owner only)
// ---------------------------------------------------------------------------

export type AwardBidActionResult =
  | {
      ok: true;
      bookingId: string;
      price: number;
      depositAmount: number;
    }
  | { ok: false; error: string };

export async function awardBidAction(
  input: unknown
): Promise<AwardBidActionResult> {
  const parsed = awardBidSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid award request.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const { gigId, bidId } = parsed.data;

  // Verify ownership with RLS-scoped client before invoking the transactional RPC.
  const { data: gig } = await supabase
    .from("gigs")
    .select("id, client_id, title, event_type, event_date, city")
    .eq("id", gigId)
    .eq("client_id", user.id)
    .maybeSingle();

  if (!gig) {
    return {
      ok: false,
      error: "Only the gig owner can award a bid on this gig.",
    };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("award_gig_bid", {
    p_gig_id: gigId,
    p_bid_id: bidId,
    p_actor_id: user.id,
  });

  if (error || !data || data.length === 0) {
    return {
      ok: false,
      error: error?.message || TRY_AGAIN,
    };
  }

  const outcome = data[0];

  // In-app notifications were inserted atomically inside award_gig_bid().
  // Dispatch matching transactional emails asynchronously via Resend.
  notifyGigAwardEmails({
    gigId: gig.id,
    gigTitle: gig.title,
    eventType: gig.event_type,
    eventDate: formatIsoDateHuman(gig.event_date, "long"),
    city: gig.city,
    clientId: user.id,
    winningPhotographerId: outcome.winning_photographer_id,
    rejectedPhotographerIds: outcome.rejected_photographer_ids ?? [],
    pricePkr: outcome.price,
    depositPkr: outcome.deposit_amount,
  });

  revalidateGigPaths(gigId);
  return {
    ok: true,
    bookingId: outcome.booking_id,
    price: outcome.price,
    depositAmount: outcome.deposit_amount,
  };
}

// ---------------------------------------------------------------------------
// 6. Close an open gig (gig owner only)
// ---------------------------------------------------------------------------

export type CloseGigActionResult =
  | { ok: true }
  | { ok: false; error: string };

export async function closeGigAction(
  input: unknown
): Promise<CloseGigActionResult> {
  const parsed = closeGigSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid gig.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGNED_OUT };

  const { error } = await supabase
    .from("gigs")
    .update({ status: "closed" })
    .eq("id", parsed.data.gigId)
    .eq("client_id", user.id)
    .eq("status", "open");

  if (error) {
    return { ok: false, error: error.message || TRY_AGAIN };
  }

  revalidateGigPaths(parsed.data.gigId);
  return { ok: true };
}
