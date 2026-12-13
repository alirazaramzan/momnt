import "server-only";

import type { User } from "@supabase/supabase-js";
import type { UserRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export type AdminAuthResult =
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      user: User;
      adminName: string;
    }
  | {
      ok: false;
      reason: "signed-out" | "forbidden";
      role: UserRole | null;
    };

/**
 * Server-side admin gate used by admin layouts, queries, and server actions.
 *
 * Checks BOTH:
 * 1. `public.is_admin()` RPC inside Postgres (evaluated with the caller's JWT),
 * 2. `public.profiles.role === 'admin'`.
 *
 * Never trusts client-passed flags or cookies alone.
 */
export async function requireAdmin(): Promise<AdminAuthResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, reason: "signed-out", role: null };
  }

  const [isAdminRes, profileRes] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  const role = profileRes.data?.role ?? null;
  const isAdmin = isAdminRes.data === true && role === "admin";

  if (!isAdmin) {
    return { ok: false, reason: "forbidden", role };
  }

  return {
    ok: true,
    supabase,
    user,
    adminName: profileRes.data?.full_name?.trim() || "Momnt admin",
  };
}
