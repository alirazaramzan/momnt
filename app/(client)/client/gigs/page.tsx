import React, { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadClientGigs } from "@/lib/gigs/queries";
import { ClientGigsClient } from "./ClientGigsClient";

async function ClientGigsContent() {
  const result = await loadClientGigs();

  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "forbidden") redirect("/photographer");

  if (result.status === "error") {
    return (
      <Card className="p-6 max-w-2xl" role="alert">
        <p className="font-sans text-sm font-semibold text-midnight">
          We could not load your gigs
        </p>
        <p className="font-sans text-sm text-slate mt-1">
          Check your connection and refresh this page.
        </p>
      </Card>
    );
  }

  return <ClientGigsClient gigs={result.gigs} />;
}

export default function ClientGigsPage() {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="My gigs"
        lede="Manage your posted briefs, compare private bids, and award a verified photographer."
        action={
          <Link href="/gigs/new" tabIndex={-1}>
            <Button variant="primary" size="md">
              Post a gig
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
            </Card>
          </div>
        }
      >
        <ClientGigsContent />
      </Suspense>
    </div>
  );
}
