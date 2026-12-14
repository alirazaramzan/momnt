import React, { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Card, Skeleton } from "@/components/ui";
import { loadClientGigCompare } from "@/lib/gigs/queries";
import { CompareBidsClient } from "./CompareBidsClient";

interface PageProps {
  params: Promise<{ id: string }>;
}

async function CompareBidsContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadClientGigCompare(id);

  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "forbidden") redirect("/photographer");
  if (result.status === "not-found") notFound();

  if (result.status === "error") {
    return (
      <Card className="p-6 max-w-2xl" role="alert">
        <p className="font-sans text-sm font-semibold text-midnight">
          We could not load bids for this gig
        </p>
        <p className="font-sans text-sm text-slate mt-1">
          Check your connection and refresh this page.
        </p>
      </Card>
    );
  }

  return <CompareBidsClient data={result.data} />;
}

export default function ClientGigComparePage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6" aria-busy="true">
          <Skeleton className="h-9 w-80" />
          <Card className="p-6 space-y-4">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </Card>
        </div>
      }
    >
      <CompareBidsContent params={params} />
    </Suspense>
  );
}
