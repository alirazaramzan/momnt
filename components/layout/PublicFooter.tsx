import React from "react";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { Chip } from "@/components/ui";
import { dashboardPathForRole, type UserRole } from "@/lib/auth/roles";
import { BRAND_COPY } from "@/lib/brand/copy";

export interface PublicFooterProps {
  signedIn?: boolean;
  role?: UserRole | null;
}

export function PublicFooter({
  signedIn = false,
  role = null,
}: PublicFooterProps) {
  const isSignedIn = Boolean(signedIn && role);
  const portalHref = isSignedIn ? dashboardPathForRole(role) : null;

  return (
    <footer className="w-full bg-blush/55 border-t border-border mt-auto">
      <div className="max-w-[1160px] mx-auto px-6 py-14 space-y-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] gap-10">
          {/* Brand column */}
          <div className="space-y-3">
            <Link
              href="/"
              aria-label="Momnt home"
              className="inline-block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron rounded-[4px]"
            >
              <Logo size="md" />
            </Link>
            <p className="font-sans text-sm text-midnight/85 max-w-xs leading-relaxed">
              {BRAND_COPY.tagline}
            </p>
            <p className="font-sans text-xs text-slate max-w-xs leading-relaxed">
              {BRAND_COPY.subTagline}
            </p>
          </div>

          {/* Explore column */}
          <nav aria-label="Explore Momnt" className="space-y-3">
            <h3 className="font-sans text-xs font-semibold text-midnight">
              Explore
            </h3>
            <ul className="space-y-2.5 font-sans text-sm text-slate">
              <li>
                <Link
                  href="/photographers"
                  className="hover:text-midnight transition-colors"
                >
                  Photographers
                </Link>
              </li>
              <li>
                <Link
                  href="/gigs"
                  className="hover:text-midnight transition-colors"
                >
                  Photography gigs
                </Link>
              </li>
              <li>
                <Link
                  href="/photographers?eventType=Weddings"
                  className="hover:text-midnight transition-colors"
                >
                  Weddings &amp; Mehndi
                </Link>
              </li>
              <li>
                <Link
                  href="/photographers?eventType=Portraits"
                  className="hover:text-midnight transition-colors"
                >
                  Editorial portraits
                </Link>
              </li>
            </ul>
          </nav>

          {/* Coming soon column (no dead links) */}
          <div className="space-y-3">
            <h3 className="font-sans text-xs font-semibold text-midnight">
              Next on Momnt
            </h3>
            <ul className="space-y-2.5 font-sans text-sm text-slate">
              <li className="flex items-center gap-2">
                <span>Momnt Academy</span>
                <Chip variant="brass-outline" size="sm">
                  {BRAND_COPY.comingSoon.badge}
                </Chip>
              </li>
              <li className="flex items-center gap-2">
                <span>Vendors &amp; Locations</span>
                <Chip variant="brass-outline" size="sm">
                  {BRAND_COPY.comingSoon.badge}
                </Chip>
              </li>
            </ul>
          </div>

          {/* Account column (session-aware so signed-in users never see Sign in/Sign up) */}
          <nav aria-label="Account links" className="space-y-3">
            <h3 className="font-sans text-xs font-semibold text-midnight">
              {isSignedIn ? "Your workspace" : "Get started"}
            </h3>
            <ul className="space-y-2.5 font-sans text-sm text-slate">
              {isSignedIn && portalHref ? (
                <>
                  <li>
                    <Link
                      href={portalHref}
                      className="font-medium text-midnight hover:text-rose transition-colors"
                    >
                      Open my dashboard
                    </Link>
                  </li>
                  {(role === "client" || role === "agency") && (
                    <li>
                      <Link
                        href="/gigs/new"
                        className="hover:text-midnight transition-colors"
                      >
                        Post a gig
                      </Link>
                    </li>
                  )}
                  {role === "photographer" && (
                    <li>
                      <Link
                        href="/photographer/gigs"
                        className="hover:text-midnight transition-colors"
                      >
                        Open gig board
                      </Link>
                    </li>
                  )}
                </>
              ) : (
                <>
                  <li>
                    <Link
                      href="/sign-in"
                      className="hover:text-midnight transition-colors"
                    >
                      {BRAND_COPY.nav.signIn}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/sign-up"
                      aria-label={BRAND_COPY.nav.signUpAriaLabel}
                      className="font-medium text-midnight hover:text-rose transition-colors"
                    >
                      {BRAND_COPY.nav.signUp}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/sign-in?next=%2Fgigs%2Fnew"
                      className="hover:text-midnight transition-colors"
                    >
                      Post a gig
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </nav>
        </div>

        <div className="pt-6 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-sans text-slate">
          <p>{BRAND_COPY.footer.copyright}</p>
          <p className="tabular-nums">Karachi &middot; Lahore &middot; Islamabad &middot; Rawalpindi</p>
        </div>
      </div>
    </footer>
  );
}
