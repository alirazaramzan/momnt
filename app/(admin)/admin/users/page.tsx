import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import { Card, Skeleton } from "@/components/ui";
import { listAdminUsers } from "@/lib/admin/users";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { AdminUsersClient } from "./AdminUsersClient";

async function AdminUsersContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await searchParams;
  const result = await listAdminUsers(resolvedParams);

  if (result.status === "signed-out") {
    redirect("/sign-in");
  }
  if (result.status === "forbidden") {
    redirect(dashboardPathForRole(result.role));
  }
  if (result.status === "error") {
    return (
      <Card className="p-6" role="alert">
        <p className="font-sans text-sm text-alert font-medium">
          Could not load the users directory. Refresh the page and try again.
        </p>
      </Card>
    );
  }

  const deletedParam = Array.isArray(resolvedParams.deleted)
    ? resolvedParams.deleted[0]
    : resolvedParams.deleted;
  const filterKey = JSON.stringify(result.data.filters);

  return (
    <AdminUsersClient
      key={filterKey}
      initial={result.data}
      deletedNotice={deletedParam === "1"}
    />
  );
}

function AdminUsersSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading users">
      <Skeleton className="h-10 w-full" />
      <Card className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <Skeleton className="h-10 md:col-span-2" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </Card>
      <div className="space-y-4">
        <Card className="p-6 space-y-3">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-80" />
          <Skeleton className="h-4 w-full" />
        </Card>
        <Card className="p-6 space-y-3">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-72" />
        </Card>
      </div>
    </div>
  );
}

export default function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Users"
        lede="Search accounts across all roles, review verification state, and inspect activity."
      />
      <Suspense fallback={<AdminUsersSkeleton />}>
        <AdminUsersContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
