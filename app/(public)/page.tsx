import React, { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { getServerSessionUser } from "@/lib/auth/session";
import { localPublicImageExists } from "@/lib/images/local-slots";
import { HomePageClient } from "./HomePageClient";

async function HomePageContent() {
  const session = await getServerSessionUser();
  const heroImages = {
    mehndiAvailable: localPublicImageExists("/images/home/mehndi-014.jpg"),
    baraatAvailable: localPublicImageExists("/images/home/baraat-021.jpg"),
    portraitAvailable: localPublicImageExists("/images/home/portrait-007.jpg"),
  };

  return <HomePageClient signedIn={Boolean(session)} heroImages={heroImages} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-[1120px] mx-auto px-6 py-12 space-y-8" aria-busy="true">
          <Skeleton className="h-16 w-2/3" />
          <Skeleton className="h-14 w-full max-w-[760px]" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Skeleton className="aspect-[4/3] w-full" />
            <Skeleton className="aspect-[4/3] w-full" />
            <Skeleton className="aspect-[4/3] w-full" />
          </div>
        </div>
      }
    >
      <HomePageContent />
    </Suspense>
  );
}
