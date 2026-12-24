import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { BRAND_COPY } from "@/lib/brand/copy";
import { SkipToContent } from "./SkipToContent";

export interface AuthSplitShellProps {
  children: React.ReactNode;
  backgroundPhotoAvailable?: boolean;
}

export function AuthSplitShell({
  children,
  backgroundPhotoAvailable = false,
}: AuthSplitShellProps) {
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col lg:flex-row bg-ivory text-midnight">
      <SkipToContent targetId="auth-form-content" />

      {/* Left panel: Deep midnight stage-light brand canvas with optional photography */}
      <aside
        data-surface="dark"
        className="relative overflow-hidden w-full max-w-full lg:w-1/2 lg:min-h-screen bg-dark-stage-glow text-ivory flex flex-col justify-between px-6 py-5 lg:p-16 shrink-0 border-b lg:border-b-0 lg:border-r border-dark-hairline"
      >
        {backgroundPhotoAvailable && (
          <>
            <Image
              src="/images/home/auth-split.jpg"
              alt="Pakistani wedding portrait photography in warm evening light"
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              priority
              className="object-cover opacity-45"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-midnight via-midnight/75 to-midnight/45"
              aria-hidden="true"
            />
          </>
        )}

        {/* Top marigold-to-rose accent hairline */}
        <div
          className="absolute inset-x-0 top-0 h-[3px] bg-brand-gradient z-10"
          aria-hidden="true"
        />

        {/* Top-left: Wordmark Logo */}
        <div className="relative z-10">
          <Link
            href="/"
            aria-label="Momnt home"
            className="inline-block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron rounded-[4px]"
          >
            <Logo
              variant="dark"
              size="sm"
              className="hidden lg:block lg:text-[40px]"
            />
            <Logo variant="dark" size="sm" className="lg:hidden" />
          </Link>
        </div>

        {/* Bottom-left: Display line in Bodoni Moda (desktop only) */}
        <div className="relative z-10 hidden lg:block space-y-5 max-w-md select-none">
          <div
            className="h-1 w-14 rounded-full bg-brand-gradient"
            aria-hidden="true"
          />
          <h2 className="font-display text-[38px] xl:text-[46px] leading-[1.12] font-normal text-ivory">
            {BRAND_COPY.auth.splitHeadline}
          </h2>
          <p className="font-sans text-sm text-dark-secondary leading-relaxed">
            {BRAND_COPY.auth.splitSubline}
          </p>
        </div>
      </aside>

      {/* Right panel: Warm ivory surface, vertically centered form */}
      <main
        id="auth-form-content"
        tabIndex={-1}
        data-surface="light"
        className="w-full max-w-full min-w-0 flex-1 bg-ivory text-midnight px-6 py-8 sm:py-12 lg:py-16 flex flex-col justify-center outline-none"
      >
        <div className="w-full max-w-[420px] mx-auto space-y-6 min-w-0">
          {children}
        </div>
      </main>
    </div>
  );
}
