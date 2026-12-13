import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { PortalLayout } from "@/components/layout";
import { ADMIN_NAV_ITEMS } from "@/components/layout/nav-config";
import { Skeleton } from "@/components/ui";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/verification/admin-auth";

async function AdminGuard({ children }: { children: React.ReactNode }) {
  const auth = await requireAdmin();
  if (!auth.ok) {
    if (auth.reason === "signed-out") {
      redirect("/sign-in");
    }
    redirect(dashboardPathForRole(auth.role));
  }

  return <>{children}</>;
}

export default function AdminLayout({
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
      <PortalLayout
        portalName="Admin"
        portalPrefix="/admin"
        navItems={ADMIN_NAV_ITEMS}
      >
        <AdminGuard>{children}</AdminGuard>
      </PortalLayout>
    </Suspense>
  );
}
