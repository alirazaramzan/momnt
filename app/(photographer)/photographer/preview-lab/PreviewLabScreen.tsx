import React from "react";
import { redirect } from "next/navigation";
import { Card, Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { dashboardPathForRole } from "@/lib/auth/roles";
import { PreviewLabClient } from "./PreviewLabClient";

/**
 * Server loader for /photographer/preview-lab. Rendered inside <Suspense>
 * because it reads session cookies.
 */
export async function PreviewLabScreen() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || !profile) {
    return (
      <Card className="p-6 max-w-3xl" role="alert">
        <p className="font-sans text-sm font-semibold text-midnight">
          We could not verify your photographer account
        </p>
        <p className="font-sans text-sm text-slate mt-1">
          Check your connection, then refresh this page.
        </p>
      </Card>
    );
  }

  if (profile.role !== "photographer") {
    redirect(dashboardPathForRole(profile.role));
  }

  return <PreviewLabClient />;
}

/** Loading state: skeleton blocks in mist. */
export function PreviewLabSkeleton() {
  return (
    <div
      className="space-y-8"
      aria-busy="true"
      aria-label="Loading preview lab"
    >
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-10 w-32" />
        </div>
        <Skeleton className="h-20 w-full" />
      </Card>
      <Card className="p-6 space-y-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </Card>
    </div>
  );
}
