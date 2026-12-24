import React from "react";
import Image from "next/image";
import {
  PhotoPlaceholder,
  type CaptionData,
  type PhotoTone,
} from "./PhotoPlaceholder";
import { cn } from "@/lib/utils";

export type LocalImageAspect = "3/2" | "4/3" | "4/5" | "1/1" | "16/9";

export interface LocalImageSlotProps {
  src: string;
  available: boolean;
  alt: string;
  width: number;
  height: number;
  sizes: string;
  tone: PhotoTone;
  aspect?: LocalImageAspect;
  caption?: string | CaptionData;
  className?: string;
}

const ASPECT_CLASSES: Record<LocalImageAspect, string> = {
  "3/2": "aspect-[3/2]",
  "4/3": "aspect-[4/3]",
  "4/5": "aspect-[4/5]",
  "1/1": "aspect-square",
  "16/9": "aspect-video",
};

/**
 * Renders a local Next.js `<Image>` from `public/images/` when the asset is
 * present on disk; otherwise renders the editorial `PhotoPlaceholder` gradient
 * so no broken image or third-party hotlink ever appears.
 */
export function LocalImageSlot({
  src,
  available,
  alt,
  width,
  height,
  sizes,
  tone,
  aspect = "4/3",
  caption,
  className,
}: LocalImageSlotProps) {
  if (available) {
    return (
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-[2px] border border-[#CFCFCB] bg-mist/20",
          ASPECT_CLASSES[aspect],
          className
        )}
      >
        <Image
          src={src}
          alt={alt}
          width={width}
          height={height}
          sizes={sizes}
          className="size-full object-cover"
        />
      </div>
    );
  }

  return (
    <PhotoPlaceholder
      tone={tone}
      aspect={aspect}
      withCorners={false}
      caption={caption}
      className={cn("w-full", className)}
    />
  );
}
