import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { SectionHeader } from "@/components/patterns";
import { Card, Skeleton } from "@/components/ui";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { listAdminVerificationQueue } from "@/lib/verification/admin-queries";
import { AdminQueueClient } from "./AdminQueueClient";

async function AdminQueueContent() {
  const result = await listAdminVerificationQueue();

  if (result.status === "signed-out") {
    redirect("/sign-in");
  }
  if (result.status === "forbidden") {
    redirect(dashboardPathForRole(result.role));
  }
  if (result.status === "error") {
    return (
      <Card className="p-6" role="alert">
        <p className="font-sans text-sm text-alert font-medium">
          Could not load the verification queue. Refresh the page and try again.
        </p>
      </Card>
    );
  }

  return <AdminQueueClient initial={result.data} />;
}

function AdminQueueSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-10 w-full" />
      <Card className="p-6 space-y-3">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-80" />
        <Skeleton className="h-4 w-full" />
      </Card>
      <Card className="p-6 space-y-3">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72" />
      </Card>
    </div>
  );
}

export default function AdminVerificationQueuePage() {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Verification queue"
        lede="Review portfolio submissions, submitted profile details, and identity verification."
      />
      <Suspense fallback={<AdminQueueSkeleton />}>
        <AdminQueueContent />
      </Suspense>
    </div>
  );
}
