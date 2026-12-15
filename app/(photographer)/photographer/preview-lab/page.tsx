import React, { Suspense } from "react";
import { SectionHeader } from "@/components/patterns";
import { PreviewLabScreen, PreviewLabSkeleton } from "./PreviewLabScreen";

export default function PhotographerPreviewLabPage() {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Preview lab"
        lede="Generate 2048 px JPEG previews from RAW and JPEG files in a Web Worker, upload only previews to private storage, and export metrics for SSIM and PSNR evaluation."
        withBrassHairline
      />
      <Suspense fallback={<PreviewLabSkeleton />}>
        <PreviewLabScreen />
      </Suspense>
    </div>
  );
}
