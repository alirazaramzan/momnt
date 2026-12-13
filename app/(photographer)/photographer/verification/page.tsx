import React, { Suspense } from "react";
import { SectionHeader } from "@/components/patterns";
import { VerificationScreen, VerificationSkeleton } from "./VerificationScreen";

export default function PhotographerVerificationPage() {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Verification"
        lede="Submit your CNIC and confirm your profile details so Momnt can verify your account."
      />
      <Suspense fallback={<VerificationSkeleton />}>
        <VerificationScreen />
      </Suspense>
    </div>
  );
}
