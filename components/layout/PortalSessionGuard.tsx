import React from "react";
import { requirePortalSession } from "@/lib/auth/session";
import type { UserRole } from "@/lib/auth/roles";
import { PortalLayout, type PortalNavItem } from "./PortalLayout";

export interface PortalSessionGuardProps {
  allowedRoles: readonly UserRole[];
  portalPath: string;
  portalName?: string;
  navItems?: PortalNavItem[];
  children: React.ReactNode;
}

/**
 * Server-side session & role gate for every portal layout.
 * Redirects signed-out visitors to `/sign-in?next=<portalPath>`,
 * redirects wrong-role users to their own portal, keys the subtree by
 * `session.id`, and passes the real authenticated user to `PortalLayout`
 * for the avatar dropdown menu.
 */
export async function PortalSessionGuard({
  allowedRoles,
  portalPath,
  portalName,
  navItems,
  children,
}: PortalSessionGuardProps) {
  const session = await requirePortalSession(allowedRoles, portalPath);
  const content =
    portalName && navItems ? (
      <PortalLayout
        portalName={portalName}
        portalPrefix={portalPath}
        navItems={navItems}
        user={{
          id: session.id,
          role: session.role,
          fullName: session.fullName,
          avatarUrl: session.avatarUrl,
        }}
      >
        {children}
      </PortalLayout>
    ) : (
      children
    );

  return (
    <div key={session.id} className="contents">
      {content}
    </div>
  );
}
