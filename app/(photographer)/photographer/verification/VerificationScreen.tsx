import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button, Card, Skeleton } from "@/components/ui";
import { loadUserVerificationState } from "@/lib/verification/queries";
import { VerificationClient } from "./VerificationClient";

export async function VerificationScreen() {
  const result = await loadUserVerificationState();

  if (result.status === "signed-out") {
    redirect("/sign-in");
  }

  if (result.status === "unsupported-role") {
    return (
      <Card className="p-6 max-w-2xl space-y-3">
        <p className="font-sans text-sm text-midnight">
          Verification submissions are only available for photographer and vendor accounts.
        </p>
        <Link href="/photographer">
          <Button variant="secondary" size="sm">
            Back to overview
          </Button>
        </Link>
      </Card>
    );
  }

  if (result.status === "error") {
    return (
      <Card className="p-6 max-w-2xl space-y-3" role="alert">
        <p className="font-sans text-sm text-alert font-medium">
          Could not load your verification details. Refresh the page and try again.
        </p>
      </Card>
    );
  }

  return <VerificationClient initial={result.data} />;
}

export function VerificationSkeleton() {
  return (
    <div className="space-y-6 max-w-2xl" aria-busy="true">
      <Card className="p-6 space-y-3">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-full" />
      </Card>
      <Card className="p-6 space-y-4">
        <Skeleton className="h-5 w-40" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </Card>
    </div>
  );
}
