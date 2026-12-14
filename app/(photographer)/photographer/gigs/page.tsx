import React, { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadPhotographerGigBoard } from "@/lib/gigs/queries";
import { GigBoardClient } from "./GigBoardClient";

interface PageProps {
  searchParams: Promise<{
    city?: string;
    eventType?: string;
    budget?: string;
  }>;
}

async function PhotographerGigBoardContent({
  searchParams,
}: {
  searchParams: Promise<{
    city?: string;
    eventType?: string;
    budget?: string;
  }>;
}) {
  const params = await searchParams;
  const result = await loadPhotographerGigBoard({
    city: params.city,
    eventType: params.eventType,
    budget: params.budget,
  });

  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "forbidden") redirect("/client");

  if (result.status === "unverified") {
    return (
      <Card className="p-6 max-w-2xl border-t-2 border-t-[#C2A267] space-y-4">
        <div className="space-y-1.5">
          <h2 className="font-sans text-lg font-semibold text-midnight">
            Verification required for the gig board
          </h2>
          <p className="font-sans text-sm text-slate leading-relaxed">
            Only verified photographers can browse open client briefs and place
            bids. Your verification status is currently{" "}
            <span className="font-medium text-midnight">
              {result.verificationStatus.replace("_", " ")}
            </span>
            .
          </p>
        </div>
        <div>
          <Link href="/photographer/verification" tabIndex={-1}>
            <Button variant="primary" size="md">
              Complete verification
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  if (result.status === "error") {
    return (
      <Card className="p-6 max-w-2xl" role="alert">
        <p className="font-sans text-sm font-semibold text-midnight">
          We could not load open gigs
        </p>
        <p className="font-sans text-sm text-slate mt-1">
          Check your connection and refresh this page.
        </p>
      </Card>
    );
  }

  return (
    <GigBoardClient
      gigs={result.gigs}
      packages={result.packages}
      portfolioImages={result.portfolioImages}
      appliedFilters={result.appliedFilters}
      baseDetailHref="/photographer/gigs"
    />
  );
}

export default function PhotographerGigsPage({ searchParams }: PageProps) {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Gig board"
        lede="Open briefs from clients and agencies. Your bids remain private from other photographers."
        action={
          <Link href="/photographer/bids" tabIndex={-1}>
            <Button variant="secondary" size="md">
              My bids
            </Button>
          </Link>
        }
      />

      <Suspense
        fallback={
          <div className="space-y-4" aria-busy="true">
            <Card className="p-5">
              <Skeleton className="h-10 w-full" />
            </Card>
            <Card className="p-6 space-y-3">
              <Skeleton className="h-6 w-64" />
              <Skeleton className="h-4 w-80" />
              <Skeleton className="h-12 w-full" />
            </Card>
          </div>
        }
      >
        <PhotographerGigBoardContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
