import React, { Suspense } from "react";
import Link from "next/link";
import { LocalImageSlot } from "@/components/brand/LocalImageSlot";
import { Button, Card, Skeleton } from "@/components/ui";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { getServerSessionUser } from "@/lib/auth/session";
import { localPublicImageExists } from "@/lib/images/local-slots";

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

const GIG_STEPS = [
  {
    id: "share-brief",
    title: "1. Share your brief",
    body: "Set the city, event date, hours, budget range, and bidding deadline.",
    src: "/images/gigs/share-brief.jpg",
    alt: "Client reviewing event moodboard and photography brief",
    tone: "warm" as const,
    caption: { number: "001", event: "Brief", aperture: "f/2.0" },
  },
  {
    id: "private-bids",
    title: "2. Receive private bids",
    body: "Only verified photographers can bid, and competing bids stay hidden from other photographers.",
    src: "/images/gigs/private-bids.jpg",
    alt: "Verified photographer preparing a proposal and portfolio samples",
    tone: "midnight" as const,
    caption: { number: "002", event: "Proposals", aperture: "f/1.8" },
  },
  {
    id: "award-booking",
    title: "3. Award into a booking",
    body: "Choosing a bid automatically creates the booking and holds the date on the photographer's calendar.",
    src: "/images/gigs/award-booking.jpg",
    alt: "Confirmed event photography shoot on location",
    tone: "slate" as const,
    caption: { number: "003", event: "Confirmed", aperture: "f/2.8" },
  },
];

export default function PublicGigsPage() {
  const stepAvailability = GIG_STEPS.map((step) => ({
    ...step,
    available: localPublicImageExists(step.src),
  }));

  return (
    <div className="max-w-[1120px] mx-auto px-6 py-12 md:py-16 space-y-10">
      <div className="max-w-2xl space-y-6">
        <div className="border-t-2 border-saffron pt-5 space-y-3">
          <p className="font-sans text-xs font-semibold text-rose">Momnt gig board</p>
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
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-border">
        {stepAvailability.map((step) => (
          <Card key={step.id} className="overflow-hidden flex flex-col">
            <LocalImageSlot
              src={step.src}
              available={step.available}
              alt={step.alt}
              width={800}
              height={600}
              sizes="(max-width: 640px) 100vw, 33vw"
              tone={step.tone}
              aspect="4/3"
              caption={step.caption}
              className="border-0 rounded-none"
            />
            <div className="p-5 space-y-1.5">
              <h2 className="font-sans text-sm font-semibold text-midnight">
                {step.title}
              </h2>
              <p className="font-sans text-xs text-slate leading-relaxed">
                {step.body}
              </p>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
