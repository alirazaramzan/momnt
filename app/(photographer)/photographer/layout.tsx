import React, { Suspense } from "react";
import { PortalLayout } from "@/components/layout";
import { PortalSessionGuard } from "@/components/layout/PortalSessionGuard";
import { PHOTOGRAPHER_NAV_ITEMS } from "@/components/layout/nav-config";
import { Skeleton } from "@/components/ui";

export default function PhotographerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-chalk p-6 space-y-4" aria-busy="true">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-32 w-full" />
        </div>
      }
    >
      <PortalSessionGuard
        allowedRoles={["photographer"]}
        portalPath="/photographer"
      >
        <PortalLayout
          portalName="Photographer"
          portalPrefix="/photographer"
          navItems={PHOTOGRAPHER_NAV_ITEMS}
        >
          {children}
        </PortalLayout>
      </PortalSessionGuard>
    </Suspense>
  );
}
