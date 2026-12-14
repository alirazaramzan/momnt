import React, { Suspense } from "react";
import Link from "next/link";
import { GigBoardClient } from "@/app/(photographer)/photographer/gigs/GigBoardClient";
import { Button, Card, Chip, Skeleton } from "@/components/ui";
import {
  loadClientGigs,
  loadPhotographerGigBoard,
  loadViewerGigContext,
} from "@/lib/gigs/queries";
import {
  formatGigStatusLabel,
  formatPkrRange,
  gigStatusChipVariant,
} from "@/lib/validators/gigs";

interface PageProps {
  searchParams: Promise<{
    city?: string;
    eventType?: string;
    budget?: string;
  }>;
}

async function PublicGigsContent({ searchParams }: PageProps) {
  const [viewer, params] = await Promise.all([
    loadViewerGigContext(),
    searchParams,
  ]);

  // Verified photographers see the live gig board right here.
  if (viewer.role === "photographer") {
    const board = await loadPhotographerGigBoard({
      city: params.city,
      eventType: params.eventType,
      budget: params.budget,
    });

    if (board.status === "ok") {
      return (
        <div className="max-w-[1120px] mx-auto px-6 py-10 md:py-14 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="font-sans text-xs text-slate">
                Verified photographer board
              </p>
              <h1 className="font-serif text-[32px] md:text-[40px] leading-tight text-midnight">
                Open gigs
              </h1>
              <p className="font-sans text-base text-slate max-w-xl">
                Filter open briefs by city, event type, and budget. Every bid
                remains private between you and the client.
              </p>
            </div>
            <Link href="/photographer/bids" tabIndex={-1}>
              <Button variant="secondary" size="md">
                My bids
              </Button>
            </Link>
          </div>

          <GigBoardClient
            gigs={board.gigs}
            packages={board.packages}
            portfolioImages={board.portfolioImages}
            appliedFilters={board.appliedFilters}
            baseDetailHref="/photographer/gigs"
          />
        </div>
      );
    }

    if (board.status === "unverified") {
      return (
        <div className="max-w-[720px] mx-auto px-6 py-14">
          <Card className="p-8 border-t-2 border-t-[#C2A267] space-y-4">
            <p className="font-sans text-xs text-slate">Gig board</p>
            <h1 className="font-serif text-[32px] leading-tight text-midnight">
              Verification required to browse gigs
            </h1>
            <p className="font-sans text-base text-slate leading-relaxed">
              Only verified photographers can view open client briefs and submit
              bids. Finish your verification to unlock the gig board.
            </p>
            <div className="pt-2">
              <Link href="/photographer/verification" tabIndex={-1}>
                <Button variant="primary" size="md">
                  Check verification status
                </Button>
              </Link>
            </div>
          </Card>
        </div>
      );
    }
  }

  // Clients & agencies see their posted gigs and a direct CTA to post a new brief.
  if (viewer.role === "client" || viewer.role === "agency") {
    const clientGigs = await loadClientGigs();
    const gigs = clientGigs.status === "ok" ? clientGigs.gigs : [];

    return (
      <div className="max-w-[1120px] mx-auto px-6 py-10 md:py-14 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="font-sans text-xs text-slate">Client gig board</p>
            <h1 className="font-serif text-[32px] md:text-[40px] leading-tight text-midnight">
              Post a brief, compare verified bids
            </h1>
            <p className="font-sans text-base text-slate max-w-xl">
              Share your event date, budget range, and references. Only verified
              photographers can bid, and bids stay private from other
              photographers.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/client/gigs" tabIndex={-1}>
              <Button variant="secondary" size="md">
                My gigs
              </Button>
            </Link>
            <Link href="/gigs/new" tabIndex={-1}>
              <Button variant="primary" size="md">
                Post a gig
              </Button>
            </Link>
          </div>
        </div>

        {gigs.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-sans text-base font-semibold text-midnight">
              Your posted gigs
            </h2>
            <div className="space-y-3">
              {gigs.slice(0, 5).map((gig) => (
                <Card
                  key={gig.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-sans text-base font-medium text-midnight">
                        {gig.title}
                      </span>
                      <Chip variant={gigStatusChipVariant(gig.status)} size="sm">
                        {formatGigStatusLabel(gig.status)}
                      </Chip>
                    </div>
                    <p className="font-sans text-xs text-slate tabular-nums">
                      {gig.eventType} &bull; {gig.city} &bull;{" "}
                      {gig.eventDateLabel} &bull;{" "}
                      {formatPkrRange(gig.budgetMin, gig.budgetMax)} &bull;{" "}
                      {gig.bidCount} {gig.bidCount === 1 ? "bid" : "bids"}
                    </p>
                  </div>
                  <Link href={`/client/gigs/${gig.id}`} tabIndex={-1}>
                    <Button variant="secondary" size="sm">
                      Compare bids
                    </Button>
                  </Link>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Signed-out or other role overview
  return (
    <div className="max-w-[1120px] mx-auto px-6 py-12 md:py-16">
      <div className="max-w-2xl space-y-6">
        <div className="border-t border-[#C2A267] pt-5 space-y-3">
          <p className="font-sans text-xs text-slate">Momnt gig board</p>
          <h1 className="font-serif text-[36px] md:text-[44px] leading-tight text-midnight">
            Private bids from verified photographers
          </h1>
          <p className="font-sans text-base text-slate leading-relaxed">
            Clients and agencies post an event brief with their date, city, and
            budget range. Verified photographers submit one private bid each,
            and awarding turns the chosen proposal directly into a confirmed
            booking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Link href="/gigs/new" tabIndex={-1}>
            <Button variant="primary" size="md">
              Post a gig
            </Button>
          </Link>
          <Link href="/sign-in" tabIndex={-1}>
            <Button variant="secondary" size="md">
              Sign in as photographer
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function PublicGigsPage({ searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="max-w-[1120px] mx-auto px-6 py-12 space-y-6" aria-busy="true">
          <Skeleton className="h-10 w-64" />
          <Card className="p-6 space-y-3">
            <Skeleton className="h-5 w-80" />
            <Skeleton className="h-4 w-full" />
          </Card>
        </div>
      }
    >
      <PublicGigsContent searchParams={searchParams} />
    </Suspense>
  );
}
