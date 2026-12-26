import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import { Card, Skeleton } from "@/components/ui";
import { listAdminGigs } from "@/lib/admin/gigs";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { AdminGigsClient } from "./AdminGigsClient";

async function AdminGigsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await searchParams;
  const result = await listAdminGigs(resolvedParams);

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
          Could not load gigs. Refresh the page and try again.
        </p>
      </Card>
    );
  }

  const filterKey = JSON.stringify(result.data.filters);
  return <AdminGigsClient key={filterKey} initial={result.data} />;
}

function AdminGigsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading gigs">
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
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-80" />
          <Skeleton className="h-4 w-full" />
        </Card>
        <Card className="p-6 space-y-3">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-4 w-72" />
        </Card>
      </div>
    </div>
  );
}

export default function AdminGigsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Gigs"
        lede="Review client briefs, inspect private bids, and close fake or abusive open gigs."
      />
      <Suspense fallback={<AdminGigsSkeleton />}>
        <AdminGigsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
