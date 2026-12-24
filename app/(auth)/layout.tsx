import React from "react";
import { AuthSplitShell } from "@/components/layout";
import { localPublicImageExists } from "@/lib/images/local-slots";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hasPhoto = localPublicImageExists("/images/home/auth-split.jpg");
  return (
    <AuthSplitShell backgroundPhotoAvailable={hasPhoto}>
      {children}
    </AuthSplitShell>
  );
}
