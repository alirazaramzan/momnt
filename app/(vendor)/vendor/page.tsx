import React, { Suspense } from "react";
import Link from "next/link";
import { EmptyState, SectionHeader } from "@/components/patterns";
import { Button, Card, Skeleton } from "@/components/ui";
import { requirePortalSession } from "@/lib/auth/session";

async function VendorOverviewContent() {
  const session = await requirePortalSession(["vendor"], "/vendor");

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Overview"
        lede={`Signed in as ${session.fullName}. Client quote inquiries, production orders, and studio availability will appear here as vendor tools open.`}
        action={
          <Link href="/vendor/settings" tabIndex={-1}>
            <Button variant="secondary" size="md">
              Account settings
            </Button>
          </Link>
        }
      />

      {/* Quote inquiries */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-sans text-lg font-semibold text-midnight">
            Recent quote requests
          </h2>
          <span className="font-sans text-xs text-slate">0 active quotes</span>
        </div>

        <EmptyState message="No client quote requests yet. Keep your account profile up to date so clients can reach you once vendor listings go live." />
      </div>

      {/* Location booking slot summary */}
      <div className="space-y-4 pt-4">
        <h2 className="font-sans text-lg font-semibold text-midnight">
          Managed location
        </h2>
        <Card className="p-5 space-y-2">
          <div className="font-sans text-base font-semibold text-midnight">
            {session.fullName}
          </div>
          <p className="font-sans text-xs text-slate">
            {session.city
              ? `${session.city} · No managed location slots published yet.`
              : "Add your city in Account settings to prepare your location profile."}
          </p>
        </Card>
      </div>
    </div>
  );
}

export default function VendorOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-8" aria-busy="true">
          <Skeleton className="h-10 w-56" />
          <Card className="p-6 space-y-3">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-72" />
          </Card>
        </div>
      }
    >
      <VendorOverviewContent />
    </Suspense>
  );
}
