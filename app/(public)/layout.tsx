import React, { Suspense } from "react";
import { Logo } from "@/components/brand";
import { PublicHeader, PublicFooter, SkipToContent } from "@/components/layout";
import { Skeleton } from "@/components/ui";
import { getServerSessionUser } from "@/lib/auth/session";

async function PublicHeaderWithSession() {
  const session = await getServerSessionUser();
  return (
    <PublicHeader
      viewer={
        session
          ? {
              signedIn: true,
              id: session.id,
              role: session.role,
              fullName: session.fullName,
              avatarUrl: session.avatarUrl,
            }
          : { signedIn: false, id: null, role: null }
      }
    />
  );
}

function PublicHeaderSkeleton() {
  return (
    <header
      className="w-full h-16 bg-chalk border-b border-[#CFCFCB] sticky top-0 z-40"
      aria-busy="true"
    >
      <div className="max-w-[1120px] mx-auto px-6 h-full flex items-center justify-between">
        <div className="flex items-center gap-8">
          <Logo size="sm" />
          <div className="hidden md:flex items-center gap-6">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-8 w-8 rounded-full" />
        </div>
      </div>
    </header>
  );
}

async function PublicFooterWithSession() {
  const session = await getServerSessionUser();
  return (
    <PublicFooter
      signedIn={Boolean(session)}
      role={session?.role ?? null}
    />
  );
}

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-ivory text-midnight">
      <SkipToContent targetId="main-content" />
      <Suspense fallback={<PublicHeaderSkeleton />}>
        <PublicHeaderWithSession />
      </Suspense>
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <Suspense fallback={<div className="h-48 bg-blush/55 border-t border-border" />}>
        <PublicFooterWithSession />
      </Suspense>
    </div>
  );
}
