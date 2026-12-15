import React from "react";
import { requirePortalSession } from "@/lib/auth/session";
import type { UserRole } from "@/lib/auth/roles";

export interface PortalSessionGuardProps {
  allowedRoles: readonly UserRole[];
  portalPath: string;
  children: React.ReactNode;
}

/**
 * Server-side session & role gate for every portal layout.
 * Redirects signed-out visitors to `/sign-in?next=<portalPath>`,
 * redirects wrong-role users to their own portal, and keys the
 * subtree by `session.id` so switching accounts cannot bleed React state.
 */
export async function PortalSessionGuard({
  allowedRoles,
  portalPath,
  children,
}: PortalSessionGuardProps) {
  const session = await requirePortalSession(allowedRoles, portalPath);
  return (
    <div key={session.id} className="contents">
      {children}
    </div>
  );
}
