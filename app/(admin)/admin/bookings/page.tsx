import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import { Card, Skeleton } from "@/components/ui";
import { listAdminBookings } from "@/lib/admin/bookings";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { AdminBookingsClient } from "./AdminBookingsClient";

async function AdminBookingsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await searchParams;
  const result = await listAdminBookings(resolvedParams);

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
          Could not load bookings. Refresh the page and try again.
        </p>
      </Card>
    );
  }

  const filterKey = JSON.stringify(result.data.filters);
  return <AdminBookingsClient key={filterKey} initial={result.data} />;
}

function AdminBookingsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading bookings">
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

export default function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Bookings"
        lede="Review direct and gig-awarded bookings, filter by status or event date, and cancel eligible bookings."
      />
      <Suspense fallback={<AdminBookingsSkeleton />}>
        <AdminBookingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
