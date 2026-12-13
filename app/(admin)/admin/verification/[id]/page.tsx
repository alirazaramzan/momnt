import React, { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button, Card, Skeleton } from "@/components/ui";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { loadAdminVerificationDetail } from "@/lib/verification/admin-queries";
import { AdminReviewClient } from "./AdminReviewClient";

async function AdminReviewContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadAdminVerificationDetail(id);

  if (result.status === "signed-out") {
    redirect("/sign-in");
  }
  if (result.status === "forbidden") {
    redirect(dashboardPathForRole(result.role));
  }
  if (result.status === "not-found") {
    notFound();
  }
  if (result.status === "error") {
    return (
      <Card className="p-6 space-y-3" role="alert">
        <p className="font-sans text-sm text-alert font-medium">
          Could not load this verification request. Refresh the page and try again.
        </p>
        <Link href="/admin">
          <Button variant="secondary" size="sm">
            Back to queue
          </Button>
        </Link>
      </Card>
    );
  }

  return <AdminReviewClient detail={result.data} />;
}

function AdminReviewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export default function AdminVerificationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin"
          className="font-sans text-xs text-slate hover:text-midnight underline underline-offset-4"
        >
          &larr; Back to verification queue
        </Link>
      </div>
      <Suspense fallback={<AdminReviewSkeleton />}>
        <AdminReviewContent params={params} />
      </Suspense>
    </div>
  );
}
