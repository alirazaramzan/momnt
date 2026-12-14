import React, { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadPhotographerGigDetail } from "@/lib/gigs/queries";
import { GigDetailBidClient } from "./GigDetailBidClient";

interface PageProps {
  params: Promise<{ id: string }>;
}

async function PhotographerGigDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadPhotographerGigDetail(id);

  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "forbidden") redirect("/client");
  if (result.status === "not-found") notFound();

  if (result.status === "unverified") {
    return (
      <Card className="p-6 max-w-2xl border-t-2 border-t-[#C2A267] space-y-4">
        <p className="font-sans text-base font-semibold text-midnight">
          Verification required to view gigs
        </p>
        <p className="font-sans text-sm text-slate">
          Complete your verification before viewing briefs or placing bids.
        </p>
        <Link href="/photographer/verification" tabIndex={-1}>
          <Button variant="primary" size="md">
            Go to verification
          </Button>
        </Link>
      </Card>
    );
  }

  if (result.status === "error") {
    return (
      <Card className="p-6 max-w-2xl" role="alert">
        <p className="font-sans text-sm font-semibold text-midnight">
          We could not load this gig
        </p>
        <p className="font-sans text-sm text-slate mt-1">
          Refresh the page or return to the gig board.
        </p>
      </Card>
    );
  }

  return (
    <GigDetailBidClient
      gig={result.gig}
      packages={result.packages}
      portfolioImages={result.portfolioImages}
      availabilityOnDate={result.availabilityOnDate}
    />
  );
}

export default function PhotographerGigDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6" aria-busy="true">
          <Skeleton className="h-8 w-72" />
          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-8">
            <Card className="p-6 space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-24 w-full" />
            </Card>
            <Card className="p-6 space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-32 w-full" />
            </Card>
          </div>
        </div>
      }
    >
      <PhotographerGigDetailContent params={params} />
    </Suspense>
  );
}
