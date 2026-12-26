import React, { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadAdminGigDetail } from "@/lib/admin/gigs";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { AdminGigDetailClient } from "./AdminGigDetailClient";

async function AdminGigDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadAdminGigDetail(id);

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
          Could not load this gig. Refresh the page and try again.
        </p>
        <Link href="/admin/gigs">
          <Button variant="secondary" size="sm">
            Back to gigs
          </Button>
        </Link>
      </Card>
    );
  }

  return <AdminGigDetailClient detail={result.data} />;
}

function AdminGigDetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading gig">
      <Skeleton className="h-8 w-72" />
      <Card className="p-6 space-y-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </Card>
      <Card className="p-6 space-y-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-28 w-full" />
      </Card>
    </div>
  );
}

export default function AdminGigDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/gigs"
          className="font-sans text-xs text-slate hover:text-midnight underline underline-offset-4"
        >
          &larr; Back to gigs
        </Link>
      </div>
      <Suspense fallback={<AdminGigDetailSkeleton />}>
        <AdminGigDetailContent params={params} />
      </Suspense>
    </div>
  );
}
