import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { loadPublicPhotographerWithPackages } from "@/lib/photographers/public-packages";
import { PhotographerProfileClient } from "./PhotographerProfileClient";

async function PhotographerProfileContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const photographer = await loadPublicPhotographerWithPackages(id);

  if (!photographer) {
    notFound();
  }

  return <PhotographerProfileClient photographer={photographer} />;
}

export default function PhotographerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div
          className="max-w-[1120px] mx-auto px-6 py-10 space-y-8"
          aria-busy="true"
        >
          <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-8 lg:gap-12">
            <Skeleton className="h-[360px] w-full" />
            <div className="space-y-4">
              <Skeleton className="h-9 w-56" />
              <Skeleton className="h-4 w-72" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          </div>
        </div>
      }
    >
      <PhotographerProfileContent params={params} />
    </Suspense>
  );
}
