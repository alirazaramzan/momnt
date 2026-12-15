import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { Card, Skeleton } from "@/components/ui";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { getServerSessionUser } from "@/lib/auth/session";
import { loadPhotographerBookingsAndPackages } from "@/lib/booking/queries";
import { createClient } from "@/lib/supabase/server";
import { loadUserVerificationBanner } from "@/lib/verification/queries";
import {
  PhotographerDashboardClient,
  type GigItem,
} from "./PhotographerDashboardClient";

async function loadMatchingGigs(city: string | null): Promise<GigItem[]> {
  try {
    const supabase = await createClient();
    await supabase.rpc("expire_overdue_gigs");
    const { data: gigs } = await supabase
      .from("gigs")
      .select("id, title, city, event_type")
      .eq("status", "open")
      .gt("bid_deadline", new Date().toISOString())
      .order("bid_deadline", { ascending: true })
      .limit(3);

    if (!gigs || gigs.length === 0) return [];

    return gigs.map((g) => ({
      id: g.id,
      title: `${g.title}, ${g.city}`,
      reason:
        city && g.city.toLowerCase() === city.toLowerCase()
          ? `Matches your city (${g.city}) and ${g.event_type.toLowerCase()} coverage`
          : `Open ${g.event_type.toLowerCase()} inquiry`,
    }));
  } catch {
    return [];
  }
}

async function PhotographerOverviewContent() {
  const result = await loadPhotographerBookingsAndPackages();

  if (result.status === "signed-out") redirect("/sign-in?next=%2Fphotographer");
  if (result.status === "forbidden") {
    const session = await getServerSessionUser();
    redirect(dashboardPathForRole(session?.role));
  }
  if (result.status === "error") {
    return (
      <Card className="p-6" role="alert">
        <p className="font-sans text-sm font-semibold text-midnight">
          We could not load your dashboard
        </p>
        <p className="font-sans text-sm text-slate mt-1">
          Check your connection, then refresh this page.
        </p>
      </Card>
    );
  }

  const [matchingGigs, verificationBanner] = await Promise.all([
    loadMatchingGigs(result.city),
    loadUserVerificationBanner(result.verificationStatus),
  ]);

  return (
    <PhotographerDashboardClient
      initialBookings={result.bookings}
      packages={result.packages}
      verificationStatus={result.verificationStatus}
      verificationBanner={verificationBanner ?? undefined}
      matchingGigs={matchingGigs}
    />
  );
}

export default function PhotographerOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-8" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <Card className="p-6 space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
            <Card className="p-6 space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
            <Card className="p-6 space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
          </div>
        </div>
      }
    >
      <PhotographerOverviewContent />
    </Suspense>
  );
}
