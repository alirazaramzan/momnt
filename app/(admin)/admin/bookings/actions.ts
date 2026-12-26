"use server";

import { revalidatePath } from "next/cache";
import { cancelBookingAsAdmin } from "@/lib/admin/bookings";
import { adminCancelBookingSchema } from "@/lib/validators/admin-bookings";

export type AdminCancelBookingActionResult =
  | {
      ok: true;
      bookingId: string;
      status: "cancelled";
      cancellationReason: string;
      cancelledAt: string | null;
      availabilityReleased: boolean;
    }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<"bookingId" | "cancellationReason", string>>;
    };

/**
 * Admin-only server action to cancel a booking (when its current status allows it).
 * Validates input with Zod, then delegates to `cancelBookingAsAdmin` and revalidates
 * admin, client, photographer, and public calendar paths.
 */
export async function cancelAdminBookingAction(
  input: unknown
): Promise<AdminCancelBookingActionResult> {
  const parsed = adminCancelBookingSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<
      Record<"bookingId" | "cancellationReason", string>
    > = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (
        (key === "bookingId" || key === "cancellationReason") &&
        !fieldErrors[key]
      ) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      error:
        fieldErrors.cancellationReason ??
        fieldErrors.bookingId ??
        "Enter a valid cancellation reason.",
      fieldErrors,
    };
  }

  const result = await cancelBookingAsAdmin(parsed.data);
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      fieldErrors: result.fieldErrors,
    };
  }

  revalidatePath("/admin/bookings");
  revalidatePath(`/admin/bookings/${result.bookingId}`);
  revalidatePath("/client");
  revalidatePath("/client/bookings");
  revalidatePath("/photographer");
  revalidatePath("/photographer/calendar");
  revalidatePath("/photographer/requests");
  revalidatePath("/photographer/projects");
  revalidatePath("/photographers");
  if (result.photographerId) {
    revalidatePath(`/photographers/${result.photographerId}`);
    revalidatePath(`/book/${result.photographerId}`);
  }

  return {
    ok: true,
    bookingId: result.bookingId,
    status: "cancelled",
    cancellationReason: result.cancellationReason,
    cancelledAt: result.cancelledAt,
    availabilityReleased: result.availabilityReleased,
  };
}
