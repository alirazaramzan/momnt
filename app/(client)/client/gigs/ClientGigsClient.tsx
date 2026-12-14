"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/patterns";
import { Button, Card, Chip } from "@/components/ui";
import { closeGigAction } from "@/lib/gigs/actions";
import type { ClientGigSummary } from "@/lib/gigs/queries";
import {
  formatGigStatusLabel,
  formatPkrRange,
  gigStatusChipVariant,
} from "@/lib/validators/gigs";

export interface ClientGigsClientProps {
  gigs: ClientGigSummary[];
}

export function ClientGigsClient({ gigs }: ClientGigsClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [closingId, setClosingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCloseGig = async (gigId: string) => {
    setError(null);
    setClosingId(gigId);
    try {
      const res = await closeGigAction({ gigId });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError("Could not close this gig. Try again in a moment.");
    } finally {
      setClosingId(null);
    }
  };

  if (gigs.length === 0) {
    return (
      <EmptyState
        message="You have not posted any gigs yet. Post a brief to receive private bids from verified photographers."
        actionLabel="Post a gig"
        onAction={() => router.push("/gigs/new")}
      />
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="border border-alert px-4 py-3 rounded-[2px] text-sm font-sans text-alert"
        >
          {error}
        </div>
      )}

      {gigs.map((gig) => (
        <Card key={gig.id} className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/client/gigs/${gig.id}`}
                  className="font-sans text-base font-semibold text-midnight hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px]"
                >
                  {gig.title}
                </Link>
                <Chip variant={gigStatusChipVariant(gig.status)} size="sm">
                  {formatGigStatusLabel(gig.status)}
                </Chip>
              </div>
              <p className="font-sans text-sm text-slate tabular-nums">
                {gig.eventType} &bull; {gig.city} &bull; {gig.eventDateLabel}
                {gig.hours ? ` · ${gig.hours} hours` : ""}
              </p>
              <p className="font-sans text-xs text-slate tabular-nums">
                Budget {formatPkrRange(gig.budgetMin, gig.budgetMax)} &bull;{" "}
                {gig.status === "open"
                  ? `${gig.countdownLabel} (deadline ${gig.bidDeadlineLabel})`
                  : `Deadline ${gig.bidDeadlineLabel}`}
              </p>
            </div>

            <div className="shrink-0 flex flex-col sm:items-end gap-2">
              <div className="font-sans text-sm font-medium text-midnight tabular-nums">
                {gig.bidCount} {gig.bidCount === 1 ? "bid" : "bids"}
                {gig.shortlistedCount > 0
                  ? ` · ${gig.shortlistedCount} shortlisted`
                  : ""}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {gig.status === "awarded" && gig.awardedBookingId && (
                  <Link href="/client/bookings" tabIndex={-1}>
                    <Button variant="secondary" size="sm">
                      View booking
                    </Button>
                  </Link>
                )}
                {gig.status === "open" && (
                  <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    loading={closingId === gig.id}
                    onClick={() => handleCloseGig(gig.id)}
                  >
                    Close gig
                  </Button>
                )}
                <Link href={`/client/gigs/${gig.id}`} tabIndex={-1}>
                  <Button variant="primary" size="sm">
                    {gig.bidCount > 0 ? "Compare bids" : "View gig"}
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
