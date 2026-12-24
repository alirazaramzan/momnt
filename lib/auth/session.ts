import "server-only";

import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dashboardPathForRole, type UserRole } from "@/lib/auth/roles";

export interface ServerSessionUser {
  id: string;
  email: string | null;
  role: UserRole;
  fullName: string;
  city: string | null;
  avatarUrl: string | null;
}

/**
 * Reads the authenticated user directly from Supabase Auth (`getUser()`)
 * and resolves their role from `public.profiles`.
 * Calls `connection()` so Next.js 16 Cache Components always evaluates
 * session-dependent UI dynamically per request without prerender leakage.
 * Returns `null` when signed out or when no profile row exists.
 */
export async function getServerSessionUser(): Promise<ServerSessionUser | null> {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name, city, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.role) return null;

  return {
    id: user.id,
    email: user.email ?? null,
    role: profile.role,
    fullName: profile.full_name ?? user.email ?? "Account",
    city: profile.city,
    avatarUrl: profile.avatar_url ?? null,
  };
}

/**
 * Server-side guard for portal layouts and protected pages.
 * - Signed-out visitors are redirected to `/sign-in?next=<nextPath>`.
 * - Signed-in users with a mismatched role are redirected to their own portal.
 */
export async function requirePortalSession(
  allowedRoles: readonly UserRole[],
  nextPath: string
): Promise<ServerSessionUser> {
  const session = await getServerSessionUser();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(nextPath)}`);
  }
  if (!allowedRoles.includes(session.role)) {
    redirect(dashboardPathForRole(session.role));
  }
  return session;
}
