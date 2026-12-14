"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/patterns";
import { Button, Card, Chip } from "@/components/ui";
import type { PhotographerOwnBidItem } from "@/lib/gigs/queries";
import {
  bidStatusChipVariant,
  formatBidStatusLabel,
  formatGigStatusLabel,
  formatPkr,
  gigStatusChipVariant,
} from "@/lib/validators/gigs";

export interface MyBidsClientProps {
  bids: PhotographerOwnBidItem[];
}

export function MyBidsClient({ bids }: MyBidsClientProps) {
  const router = useRouter();

  if (bids.length === 0) {
    return (
      <EmptyState
        message="You have not placed any bids yet. Browse open gigs to submit your first proposal."
        actionLabel="Browse gig board"
        onAction={() => router.push("/photographer/gigs")}
      />
    );
  }

  return (
    <div className="space-y-4">
      {bids.map((bid) => (
        <Card key={bid.id} className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/photographer/gigs/${bid.gigId}`}
                  className="font-sans text-base font-semibold text-midnight hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight rounded-[2px]"
                >
                  {bid.gigTitle}
                </Link>
                <Chip variant={bidStatusChipVariant(bid.status)} size="sm">
                  {formatBidStatusLabel(bid.status)}
                </Chip>
                <Chip variant={gigStatusChipVariant(bid.gigStatus)} size="sm">
                  Gig: {formatGigStatusLabel(bid.gigStatus)}
                </Chip>
              </div>
              <p className="font-sans text-sm text-slate tabular-nums">
                {bid.eventType} &bull; {bid.city} &bull; {bid.eventDateLabel}
                {bid.hours ? ` · ${bid.hours} hours` : ""}
              </p>
              <p className="font-sans text-xs text-slate">
                {bid.countdownLabel}
                {bid.packageName ? ` · Package: ${bid.packageName}` : ""}
              </p>
            </div>

            <div className="shrink-0 flex flex-col sm:items-end gap-2">
              <div className="font-sans text-base font-semibold text-midnight tabular-nums">
                {formatPkr(bid.price)}
              </div>
              <div className="flex items-center gap-2">
                {bid.status === "awarded" ? (
                  <Link href="/photographer/projects" tabIndex={-1}>
                    <Button variant="primary" size="sm">
                      View booking
                    </Button>
                  </Link>
                ) : (
                  <Link href={`/photographer/gigs/${bid.gigId}`} tabIndex={-1}>
                    <Button variant="secondary" size="sm">
                      {bid.canEdit ? "Edit bid" : "View gig"}
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          </div>

          {bid.message && (
            <p className="font-sans text-sm text-midnight/85 leading-relaxed border-t border-[#CFCFCB] pt-3">
              {bid.message}
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}
