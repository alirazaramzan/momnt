import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import {
  dashboardPathForRole,
  portalPrefixForPath,
  resolvePostAuthRedirect,
} from "@/lib/auth/roles";

const AUTH_ENTRY_PAGES = new Set(["/sign-in", "/sign-up"]);

function isClientOnlyRoute(pathname: string): boolean {
  return pathname === "/gigs/new" || pathname.startsWith("/gigs/new/");
}

function applyNoStoreHeaders(res: NextResponse) {
  res.headers.set(
    "Cache-Control",
    "private, no-store, no-cache, must-revalidate, max-age=0"
  );
  res.headers.set("Pragma", "no-cache");
  res.headers.set("Vary", "Cookie");
}

/**
 * Refreshes the Supabase auth session and writes updated cookies
 * to both the request (for this render) and the response (for the browser).
 * Called from the root proxy.ts on every matched request.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Do not add code between createServerClient and getUser().
  // getUser() revalidates the token with Supabase and triggers the refresh.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const portal = portalPrefixForPath(path);
  const clientOnly = isClientOnlyRoute(path);
  const isAuthEntry = AUTH_ENTRY_PAGES.has(path);

  // Signed-in users visiting /sign-in or /sign-up (GET/HEAD) are redirected
  // straight to their validated ?next= destination or role dashboard.
  // POST is left untouched so Server Actions still run normally.
  if (isAuthEntry) {
    applyNoStoreHeaders(response);
    if (user && (request.method === "GET" || request.method === "HEAD")) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (profile?.role) {
        const target = resolvePostAuthRedirect(
          profile.role,
          request.nextUrl.searchParams.get("next")
        );
        return redirectKeepingCookies(request, response, target);
      }
    }
    return response;
  }

  // Public routes (/, /photographers, /photographers/[id], /gigs, /book/[id], etc.)
  if (!portal && !clientOnly) {
    response.headers.set("Vary", "Cookie");
    return response;
  }

  // Portal and protected routes must never be cached by browsers or intermediaries,
  // preventing stale portal pages from appearing on back-button navigation after sign-out.
  applyNoStoreHeaders(response);

  const requestedPath = path + request.nextUrl.search;
  const signInWithNext = `/sign-in?next=${encodeURIComponent(requestedPath)}`;

  if (!user) {
    return redirectKeepingCookies(request, response, signInWithNext);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.role) {
    return redirectKeepingCookies(request, response, signInWithNext);
  }

  const home = dashboardPathForRole(profile.role);

  if (portal && home !== portal) {
    return redirectKeepingCookies(request, response, home);
  }

  if (clientOnly && profile.role !== "client" && profile.role !== "agency") {
    return redirectKeepingCookies(request, response, home);
  }

  return response;
}

/** Redirect while carrying over any refreshed session cookies and no-store headers. */
function redirectKeepingCookies(
  request: NextRequest,
  response: NextResponse,
  targetPathAndQuery: string
) {
  const url = new URL(targetPathAndQuery, request.nextUrl.origin);
  const redirect = NextResponse.redirect(url);
  applyNoStoreHeaders(redirect);
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}
