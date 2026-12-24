import type { Database } from "@/lib/database.types";

export type UserRole = Database["public"]["Enums"]["user_role"];

export const PORTAL_PREFIXES = [
  "/client",
  "/photographer",
  "/vendor",
  "/admin",
] as const;

export type PortalPrefix = (typeof PORTAL_PREFIXES)[number];

/** Where each role lands after signing in. */
const DASHBOARD_BY_ROLE: Record<UserRole, PortalPrefix> = {
  client: "/client",
  agency: "/client",
  photographer: "/photographer",
  vendor: "/vendor",
  admin: "/admin",
};

/**
 * Maps a verified database role to its portal root.
 * Never defaults a missing/unknown role into a portal.
 */
export function dashboardPathForRole(role: UserRole | null | undefined): string {
  return role ? DASHBOARD_BY_ROLE[role] : "/sign-in";
}

/** Returns the portal prefix matched by a pathname, or null for non-portal routes. */
export function portalPrefixForPath(pathname: string): PortalPrefix | null {
  for (const prefix of PORTAL_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(prefix + "/")) {
      return prefix;
    }
  }
  return null;
}

/**
 * Accepts only same-site relative paths ("/reset-password", "/client/bookings"),
 * so a crafted link cannot send people to another website after authentication.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\") ||
    /[\r\n\0]/.test(next)
  ) {
    return null;
  }
  return next;
}

/**
 * True when a user with `role` is permitted to open `path`.
 * Prevents a client signing in with `?next=/photographer` from entering a redirect loop.
 */
export function isPathAllowedForRole(role: UserRole, path: string): boolean {
  const pathname = path.split("?")[0]?.split("#")[0] ?? path;
  const portal = portalPrefixForPath(pathname);
  if (portal) {
    return DASHBOARD_BY_ROLE[role] === portal;
  }
  if (pathname === "/gigs/new" || pathname.startsWith("/gigs/new/")) {
    return role === "client" || role === "agency";
  }
  return true;
}

/**
 * Computes the safe post-authentication destination for a signed-in user.
 * Honours validated same-origin `?next=` when allowed for the user's role;
 * otherwise falls back to `dashboardPathForRole(role)`.
 */
export function resolvePostAuthRedirect(
  role: UserRole | null | undefined,
  next: string | null | undefined
): string {
  if (!role) return "/sign-in";
  const safe = safeNextPath(next);
  if (safe) {
    const pathname = safe.split("?")[0]?.split("#")[0] ?? safe;
    if (
      pathname !== "/sign-in" &&
      pathname !== "/sign-up" &&
      isPathAllowedForRole(role, safe)
    ) {
      return safe;
    }
  }
  return DASHBOARD_BY_ROLE[role];
}

/**
 * Builds the homepage hero search target URL.
 * Signed-in visitors go straight to `/photographers?...`;
 * logged-out visitors go through `/sign-in?next=<encoded /photographers?...>`
 * so their search resumes immediately after authentication.
 */
export function buildHomeSearchDestination(
  params: { city: string; event: string; date: string },
  signedIn: boolean
): string {
  const qsParams = new URLSearchParams();
  if (params.city.trim()) qsParams.set("city", params.city.trim());
  if (params.event.trim()) qsParams.set("event", params.event.trim());
  if (params.date.trim()) qsParams.set("date", params.date.trim());
  const qs = qsParams.toString();
  const target = qs ? `/photographers?${qs}` : "/photographers";
  return signedIn ? target : `/sign-in?next=${encodeURIComponent(target)}`;
}

