import React, { Suspense } from "react";
import { Card, Skeleton } from "@/components/ui";
import { loadViewerGigContext } from "@/lib/gigs/queries";
import { GigPostingClient } from "./GigPostingClient";

async function NewGigContent() {
  const viewer = await loadViewerGigContext();
  return <GigPostingClient signedIn={viewer.signedIn} role={viewer.role} />;
}

export default function NewGigPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-[1120px] mx-auto px-6 py-10 space-y-6" aria-busy="true">
          <Skeleton className="h-9 w-48" />
          <Card className="p-6 space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </Card>
        </div>
      }
    >
      <NewGigContent />
    </Suspense>
  );
}
