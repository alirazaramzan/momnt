"use server";

import { revalidatePath } from "next/cache";
import { deleteUserAsAdmin } from "@/lib/admin/users";
import { adminDeleteUserSchema } from "@/lib/validators/admin-users";

export type AdminDeleteUserActionResult =
  | { ok: true; deletedUserId: string; deletedName: string }
  | {
      ok: false;
      error: string;
      fieldErrors?: Partial<Record<"userId" | "confirmation", string>>;
    };

/**
 * Admin-only server action to delete a user account.
 * Reuses `deleteUserAsAdmin` -> `deleteAccountAndData` (active-bookings guard,
 * cascades, SET NULL history preservation, and storage cleanup).
 */
export async function deleteAdminUserAction(
  input: unknown
): Promise<AdminDeleteUserActionResult> {
  const parsed = adminDeleteUserSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<"userId" | "confirmation", string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "userId" || key === "confirmation") && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      error:
        fieldErrors.confirmation ??
        fieldErrors.userId ??
        "Check the confirmation field and try again.",
      fieldErrors,
    };
  }

  const result = await deleteUserAsAdmin(parsed.data.userId);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${result.deletedUserId}`);
  revalidatePath("/photographers");
  revalidatePath(`/photographers/${result.deletedUserId}`);

  return {
    ok: true,
    deletedUserId: result.deletedUserId,
    deletedName: result.deletedName,
  };
}
