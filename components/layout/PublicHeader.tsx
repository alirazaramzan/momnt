"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui";
import { signOutSession } from "@/app/(auth)/actions";
import { dashboardPathForRole, type UserRole } from "@/lib/auth/roles";
import { BRAND_COPY } from "@/lib/brand/copy";
import { cn } from "@/lib/utils";
import { Menu, X } from "lucide-react";
import { UserAvatarMenu } from "./UserAvatarMenu";

export interface PublicHeaderViewer {
  signedIn: boolean;
  id?: string | null;
  role: UserRole | null;
  fullName?: string | null;
  avatarUrl?: string | null;
}

interface NavLinkItem {
  href: string;
  label: string;
}

const LOGGED_OUT_LINKS: NavLinkItem[] = [
  { href: "/photographers", label: "Photographers" },
  { href: "/sign-in?next=%2Fgigs", label: "Gigs" },
  { href: "/sign-in?next=%2Fclient%2Fbookings", label: "Bookings" },
];

function linksForViewer(viewer: PublicHeaderViewer): NavLinkItem[] {
  if (!viewer.signedIn || !viewer.role) {
    return LOGGED_OUT_LINKS;
  }

  switch (viewer.role) {
    case "client":
    case "agency":
      return [
        { href: "/photographers", label: "Photographers" },
        { href: "/client/gigs", label: "Gigs" },
        { href: "/client/bookings", label: "Bookings" },
      ];
    case "photographer":
      return [
        { href: "/photographers", label: "Photographers" },
        { href: "/photographer/gigs", label: "Gigs" },
        { href: "/photographer/requests", label: "Requests" },
      ];
    case "vendor":
      return [{ href: "/photographers", label: "Photographers" }];
    case "admin":
      return [{ href: "/photographers", label: "Photographers" }];
  }
}

function portalLabelForRole(role: UserRole): string {
  switch (role) {
    case "client":
    case "agency":
      return "Client portal";
    case "photographer":
      return "Photographer portal";
    case "vendor":
      return "Vendor portal";
    case "admin":
      return "Admin portal";
  }
}

export function PublicHeader({
  viewer = { signedIn: false, role: null },
}: {
  viewer?: PublicHeaderViewer;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, startSignOut] = useTransition();

  const navLinks = linksForViewer(viewer);
  const isSignedIn = Boolean(viewer.signedIn && viewer.role && viewer.id);
  const portalHref = isSignedIn ? dashboardPathForRole(viewer.role) : null;
  const portalLabel =
    isSignedIn && viewer.role ? portalLabelForRole(viewer.role) : null;
  const profileHref =
    isSignedIn && viewer.role === "photographer" && viewer.id
      ? `/photographers/${viewer.id}`
      : isSignedIn && viewer.role === "vendor"
      ? "/vendor/settings"
      : isSignedIn && viewer.role === "admin"
      ? "/admin"
      : "/client/settings";
  const settingsHref =
    isSignedIn && viewer.role === "photographer"
      ? "/photographer/settings"
      : isSignedIn && viewer.role === "vendor"
      ? "/vendor/settings"
      : isSignedIn && viewer.role === "admin"
      ? "/admin"
      : "/client/settings";

  const handleSignOut = () => {
    setMobileMenuOpen(false);
    startSignOut(async () => {
      await signOutSession();
      router.replace("/");
      router.refresh();
    });
  };

  return (
    <header className="w-full bg-ivory/95 backdrop-blur-xs border-b border-border sticky top-0 z-40">
      <div className="max-w-[1160px] mx-auto px-6 h-16 flex items-center justify-between">
        {/* Left: Logo */}
        <div className="flex items-center gap-8">
          <Link
            href="/"
            aria-label="Momnt home"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron rounded-[4px]"
          >
            <Logo size="sm" />
          </Link>

          {/* Desktop navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7"
          >
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    "relative font-sans text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron rounded-[4px] py-1",
                    isActive
                      ? "text-midnight font-semibold after:absolute after:inset-x-0 after:-bottom-1 after:h-[2px] after:rounded-full after:bg-brand-gradient"
                      : "text-midnight/80 hover:text-midnight"
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right side: Auth buttons when logged out, or portal link + avatar dropdown when signed in */}
        <div className="flex items-center gap-3">
          {isSignedIn && portalHref && portalLabel && viewer.role && viewer.id ? (
            <>
              <Link
                href={portalHref}
                tabIndex={-1}
                className="hidden sm:inline-flex"
              >
                <Button
                  variant="secondary"
                  size="md"
                  className="text-sm font-sans font-medium"
                >
                  {portalLabel}
                </Button>
              </Link>
              <UserAvatarMenu
                user={{
                  id: viewer.id,
                  role: viewer.role,
                  fullName: viewer.fullName ?? "Account",
                  avatarUrl: viewer.avatarUrl ?? null,
                }}
              />
            </>
          ) : (
            <>
              <Link
                href="/sign-in"
                tabIndex={-1}
                className="hidden sm:inline-flex"
              >
                <Button
                  variant="quiet"
                  size="md"
                  className="text-sm font-sans font-medium"
                >
                  {BRAND_COPY.nav.signIn}
                </Button>
              </Link>
              <Link
                href="/sign-up"
                aria-label={BRAND_COPY.nav.signUpAriaLabel}
                tabIndex={-1}
                className="hidden sm:inline-flex"
              >
                <Button
                  variant="saffron"
                  size="md"
                  aria-label={BRAND_COPY.nav.signUpAriaLabel}
                  className="text-sm font-sans"
                >
                  {BRAND_COPY.nav.signUp}
                </Button>
              </Link>
            </>
          )}

          {/* Mobile hamburger button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            className="md:hidden p-2 text-midnight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron rounded-[4px]"
          >
            {mobileMenuOpen ? (
              <X className="size-5 stroke-[1.5]" />
            ) : (
              <Menu className="size-5 stroke-[1.5]" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-border bg-ivory px-6 py-4 space-y-3 animate-in fade-in duration-200"
        >
          {navLinks.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  "block py-2.5 font-sans text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron rounded-[4px]",
                  isActive
                    ? "text-midnight font-semibold"
                    : "text-midnight/80 hover:text-midnight"
                )}
              >
                {link.label}
              </Link>
            );
          })}
          <div className="pt-2 border-t border-border space-y-1">
            {isSignedIn && portalHref && portalLabel ? (
              <>
                <Link
                  href={portalHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2.5 font-sans text-base font-semibold text-midnight hover:opacity-80"
                >
                  {portalLabel}
                </Link>
                <Link
                  href={profileHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2 font-sans text-sm font-medium text-midnight/80 hover:text-midnight"
                >
                  Profile
                </Link>
                <Link
                  href={settingsHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2 font-sans text-sm font-medium text-midnight/80 hover:text-midnight"
                >
                  Account settings
                </Link>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  className="block w-full text-left py-2.5 font-sans text-sm font-medium text-alert hover:opacity-80"
                >
                  {signingOut ? "Signing out..." : "Sign out"}
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/sign-in"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2.5 font-sans text-base font-semibold text-midnight hover:opacity-80"
                >
                  {BRAND_COPY.nav.signIn}
                </Link>
                <Link
                  href="/sign-up"
                  aria-label={BRAND_COPY.nav.signUpAriaLabel}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2.5 px-3 mt-1 text-center rounded-[4px] bg-saffron font-sans text-base font-semibold text-midnight hover:bg-saffron/90"
                >
                  {BRAND_COPY.nav.signUp}
                </Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
