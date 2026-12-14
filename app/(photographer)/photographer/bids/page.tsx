import React, { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadPhotographerOwnBids } from "@/lib/gigs/queries";
import { MyBidsClient } from "./MyBidsClient";

async function MyBidsContent() {
  const result = await loadPhotographerOwnBids();

  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "forbidden") redirect("/client");

  if (result.status === "error") {
    return (
      <Card className="p-6 max-w-2xl" role="alert">
        <p className="font-sans text-sm font-semibold text-midnight">
          We could not load your bids
        </p>
        <p className="font-sans text-sm text-slate mt-1">
          Check your connection and refresh this page.
        </p>
      </Card>
    );
  }

  return <MyBidsClient bids={result.bids} />;
}

export default function PhotographerBidsPage() {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="My bids"
        lede="Track your submitted proposals, shortlisted bids, and awarded bookings."
        action={
          <Link href="/photographer/gigs" tabIndex={-1}>
            <Button variant="primary" size="md">
              Browse gig board
            </Button>
          </Link>
        }
      />

      <Suspense
        fallback={
          <div className="space-y-4" aria-busy="true">
            <Card className="p-6 space-y-3">
              <Skeleton className="h-5 w-60" />
              <Skeleton className="h-4 w-80" />
              <Skeleton className="h-10 w-full" />
            </Card>
          </div>
        }
      >
        <MyBidsContent />
      </Suspense>
    </div>
  );
}
