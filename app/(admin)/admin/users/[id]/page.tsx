import React, { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadAdminUserDetail } from "@/lib/admin/users";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { AdminUserDetailClient } from "./AdminUserDetailClient";

async function AdminUserDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadAdminUserDetail(id);

  if (result.status === "signed-out") {
    redirect("/sign-in");
  }
  if (result.status === "forbidden") {
    redirect(dashboardPathForRole(result.role));
  }
  if (result.status === "not-found") {
    notFound();
  }
  if (result.status === "error") {
    return (
      <Card className="p-6 space-y-3" role="alert">
        <p className="font-sans text-sm text-alert font-medium">
          Could not load this user profile. Refresh the page and try again.
        </p>
        <Link href="/admin/users">
          <Button variant="secondary" size="sm">
            Back to users
          </Button>
        </Link>
      </Card>
    );
  }

  return <AdminUserDetailClient detail={result.data} />;
}

function AdminUserDetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading user">
      <Skeleton className="h-8 w-64" />
      <Card className="p-6 space-y-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
      </Card>
      <Card className="p-6 space-y-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-24 w-full" />
      </Card>
    </div>
  );
}

export default function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/users"
          className="font-sans text-xs text-slate hover:text-midnight underline underline-offset-4"
        >
          &larr; Back to users
        </Link>
      </div>
      <Suspense fallback={<AdminUserDetailSkeleton />}>
        <AdminUserDetailContent params={params} />
      </Suspense>
    </div>
  );
}
