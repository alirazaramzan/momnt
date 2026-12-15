import React, { Suspense } from "react";
import Link from "next/link";
import { Button, Card, Skeleton } from "@/components/ui";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { getServerSessionUser } from "@/lib/auth/session";

/**
 * Public read-only landing page for the Momnt gig board.
 * Never renders a portal workspace or exposes user-private gigs or bids.
 */
async function PublicGigsActions() {
  const session = await getServerSessionUser();

  if (!session) {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Link href="/sign-in?next=%2Fgigs%2Fnew" tabIndex={-1}>
          <Button variant="primary" size="md">
            Post a gig
          </Button>
        </Link>
        <Link href="/sign-in?next=%2Fphotographer%2Fgigs" tabIndex={-1}>
          <Button variant="secondary" size="md">
            Sign in as photographer
          </Button>
        </Link>
      </div>
    );
  }

  if (session.role === "client" || session.role === "agency") {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Link href="/gigs/new" tabIndex={-1}>
          <Button variant="primary" size="md">
            Post a gig
          </Button>
        </Link>
        <Link href="/client/gigs" tabIndex={-1}>
          <Button variant="secondary" size="md">
            Open my gigs
          </Button>
        </Link>
      </div>
    );
  }

  if (session.role === "photographer") {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Link href="/photographer/gigs" tabIndex={-1}>
          <Button variant="primary" size="md">
            Open gig board
          </Button>
        </Link>
        <Link href="/photographer/bids" tabIndex={-1}>
          <Button variant="secondary" size="md">
            My bids
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      <Link href={dashboardPathForRole(session.role)} tabIndex={-1}>
        <Button variant="secondary" size="md">
          Go to my portal
        </Button>
      </Link>
    </div>
  );
}

export default function PublicGigsPage() {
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

        <Suspense
          fallback={
            <div className="flex items-center gap-3 pt-2" aria-busy="true">
              <Skeleton className="h-10 w-32" />
              <Skeleton className="h-10 w-44" />
            </div>
          }
        >
          <PublicGigsActions />
        </Suspense>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-[#CFCFCB]">
          <Card className="p-5 space-y-1.5">
            <h2 className="font-sans text-sm font-semibold text-midnight">
              1. Share your brief
            </h2>
            <p className="font-sans text-xs text-slate leading-relaxed">
              Set the city, event date, hours, budget range, and bidding
              deadline.
            </p>
          </Card>
          <Card className="p-5 space-y-1.5">
            <h2 className="font-sans text-sm font-semibold text-midnight">
              2. Receive private bids
            </h2>
            <p className="font-sans text-xs text-slate leading-relaxed">
              Only verified photographers can bid, and competing bids stay
              hidden from other photographers.
            </p>
          </Card>
          <Card className="p-5 space-y-1.5">
            <h2 className="font-sans text-sm font-semibold text-midnight">
              3. Award into a booking
            </h2>
            <p className="font-sans text-xs text-slate leading-relaxed">
              Choosing a bid automatically creates the booking and holds the
              date on the photographer&apos;s calendar.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
