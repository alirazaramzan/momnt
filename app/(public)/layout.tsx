import React, { Suspense } from "react";
import { PublicHeader, PublicFooter, SkipToContent } from "@/components/layout";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-chalk text-midnight">
      <SkipToContent targetId="main-content" />
      <Suspense
        fallback={
          <header className="w-full h-16 bg-chalk border-b border-[#CFCFCB]" />
        }
      >
        <PublicHeader />
      </Suspense>
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
