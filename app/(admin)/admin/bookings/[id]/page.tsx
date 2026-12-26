import React, { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadAdminBookingDetail } from "@/lib/admin/bookings";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { AdminBookingDetailClient } from "./AdminBookingDetailClient";

async function AdminBookingDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadAdminBookingDetail(id);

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
          Could not load this booking. Refresh the page and try again.
        </p>
        <Link href="/admin/bookings">
          <Button variant="secondary" size="sm">
            Back to bookings
          </Button>
        </Link>
      </Card>
    );
  }

  return <AdminBookingDetailClient detail={result.data} />;
}

function AdminBookingDetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading booking">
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

export default function AdminBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/bookings"
          className="font-sans text-xs text-slate hover:text-midnight underline underline-offset-4"
        >
          &larr; Back to bookings
        </Link>
      </div>
      <Suspense fallback={<AdminBookingDetailSkeleton />}>
        <AdminBookingDetailContent params={params} />
      </Suspense>
    </div>
  );
}
