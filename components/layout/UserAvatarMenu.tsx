"use client";

import React, { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Settings, User } from "lucide-react";
import { signOutSession } from "@/app/(auth)/actions";
import {
  Avatar,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui";
import type { UserRole } from "@/lib/auth/roles";
import { initials } from "@/lib/profiles/display";

export interface HeaderAvatarUser {
  id: string;
  role: UserRole;
  fullName: string;
  avatarUrl?: string | null;
}

function settingsHrefForRole(role: UserRole): string {
  switch (role) {
    case "photographer":
      return "/photographer/settings";
    case "client":
    case "agency":
      return "/client/settings";
    case "vendor":
      return "/vendor/settings";
    case "admin":
      return "/admin";
  }
}

function profileHrefForUser(user: HeaderAvatarUser): string {
  if (user.role === "photographer") {
    return `/photographers/${user.id}`;
  }
  return settingsHrefForRole(user.role);
}

function roleDisplayName(role: UserRole): string {
  switch (role) {
    case "client":
      return "Client";
    case "agency":
      return "Agency";
    case "photographer":
      return "Photographer";
    case "vendor":
      return "Vendor";
    case "admin":
      return "Admin";
  }
}

export function UserAvatarMenu({ user }: { user: HeaderAvatarUser }) {
  const router = useRouter();
  const [signingOut, startSignOut] = useTransition();

  const profileHref = profileHrefForUser(user);
  const settingsHref = settingsHrefForRole(user.role);

  const handleSignOut = () => {
    startSignOut(async () => {
      await signOutSession();
      router.replace("/");
      router.refresh();
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        aria-label="Account menu"
        data-testid="user-avatar-menu"
        className="inline-flex items-center justify-center rounded-full p-0.5 cursor-pointer transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-midnight"
      >
        <Avatar
          src={user.avatarUrl ?? undefined}
          alt={user.fullName}
          fallback={initials(user.fullName)}
          size="sm"
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <div className="font-medium text-midnight truncate max-w-[180px]">
            {user.fullName}
          </div>
          <div className="text-[11px] text-slate">{roleDisplayName(user.role)}</div>
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        <DropdownMenuItem onClick={() => router.push(profileHref)}>
          <User className="size-4 stroke-[1.5] text-slate" aria-hidden="true" />
          <span>Profile</span>
        </DropdownMenuItem>

        <DropdownMenuItem onClick={() => router.push(settingsHref)}>
          <Settings className="size-4 stroke-[1.5] text-slate" aria-hidden="true" />
          <span>Account settings</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          destructive
          disabled={signingOut}
          onClick={handleSignOut}
        >
          <LogOut className="size-4 stroke-[1.5]" aria-hidden="true" />
          <span>{signingOut ? "Signing out..." : "Sign out"}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
