import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { loadPublicPhotographerWithPackages } from "@/lib/photographers/public-packages";
import { BookingFormClient } from "./BookingFormClient";

async function BookingPageContent({
  params,
}: {
  params: Promise<{ photographerId: string }>;
}) {
  const { photographerId } = await params;
  const photographer = await loadPublicPhotographerWithPackages(photographerId);

  if (!photographer) {
    notFound();
  }

  return <BookingFormClient photographer={photographer} />;
}

export default function BookingPage({
  params,
}: {
  params: Promise<{ photographerId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div
          className="max-w-[1120px] mx-auto px-6 py-10 space-y-6"
          aria-busy="true"
        >
          <Skeleton className="h-9 w-64" />
          <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-8">
            <div className="space-y-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
            <Skeleton className="h-72 w-full" />
          </div>
        </div>
      }
    >
      <BookingPageContent params={params} />
    </Suspense>
  );
}
