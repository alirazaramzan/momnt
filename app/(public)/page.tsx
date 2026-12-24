import React, { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { getServerSessionUser } from "@/lib/auth/session";
import { BRAND_COPY } from "@/lib/brand/copy";
import { loadHomeShowcaseData } from "@/lib/home/queries";
import { localPublicImageExists } from "@/lib/images/local-slots";
import { HomePageClient, type HomeImageAvailability } from "./HomePageClient";

async function HomePageContent() {
  const [session, showcase] = await Promise.all([
    getServerSessionUser(),
    loadHomeShowcaseData(),
  ]);

  const categoriesAvailability: Record<string, boolean> = {};
  for (const cat of BRAND_COPY.categories.items) {
    categoriesAvailability[cat.id] = localPublicImageExists(cat.imageSrc);
  }

  const images: HomeImageAvailability = {
    hero: localPublicImageExists("/images/home/hero.jpg"),
    forClients: localPublicImageExists("/images/home/for-clients.jpg"),
    forPhotographers: localPublicImageExists("/images/home/for-photographers.jpg"),
    gigsShowcase: localPublicImageExists("/images/gigs/showcase.jpg"),
    academyTeaser: localPublicImageExists("/images/home/academy-teaser.jpg"),
    vendorsTeaser: localPublicImageExists("/images/home/vendors-teaser.jpg"),
    closingCta: localPublicImageExists("/images/home/closing-cta.jpg"),
    categories: categoriesAvailability,
    gigsCards: {
      shareBrief: localPublicImageExists("/images/gigs/share-brief.jpg"),
      privateBids: localPublicImageExists("/images/gigs/private-bids.jpg"),
      awardBooking: localPublicImageExists("/images/gigs/award-booking.jpg"),
    },
  };

  return (
    <HomePageClient
      signedIn={Boolean(session)}
      viewerRole={session?.role ?? null}
      featuredPhotographers={showcase.featuredPhotographers}
      openGigs={showcase.openGigs}
      images={images}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div
          className="max-w-[1160px] mx-auto px-6 py-14 space-y-12"
          aria-busy="true"
        >
          <div className="space-y-4 max-w-2xl">
            <Skeleton className="h-14 w-3/4" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-14 w-full" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/5] w-full rounded-[8px]" />
            ))}
          </div>
        </div>
      }
    >
      <HomePageContent />
    </Suspense>
  );
}
