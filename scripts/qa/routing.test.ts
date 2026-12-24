/**
 * Automated routing & session isolation QA test suite for Momnt.
 *
 * Spawns the built Next.js server (or connects to ROUTING_TEST_URL), creates
 * temporary Supabase users & bookings, drives real HTTP requests with a
 * browser-like cookie jar through `/auth/callback`, `proxy.ts`, portal layouts,
 * and public routes, and deletes every test record in `finally`.
 *
 * Run via: npm run test:routing
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createServerClient } from "@supabase/ssr";
import {
  buildHomeSearchDestination,
  dashboardPathForRole,
  resolvePostAuthRedirect,
  safeNextPath,
} from "../../lib/auth/roles";
import { transitionBookingStatusSchema } from "../../lib/validators/booking";
import type { Database } from "../../lib/database.types";
import {
  admin,
  ANON_KEY,
  cleanupQaData,
  createCleanupTracker,
  createQaUser,
  futureIsoDate,
  QaRunner,
  SUPABASE_URL,
} from "./helpers";

const TEST_PORT = Number(process.env.ROUTING_TEST_PORT ?? "3457");
const BASE_URL =
  process.env.ROUTING_TEST_URL?.replace(/\/$/, "") ??
  `http://127.0.0.1:${TEST_PORT}`;

/** Minimal browser-accurate HTTP cookie jar supporting Set-Cookie updates & deletions. */
class BrowserCookieJar {
  private store = new Map<string, string>();

  header(): string {
    return Array.from(this.store.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  entries(): Array<{ name: string; value: string }> {
    return Array.from(this.store.entries()).map(([name, value]) => ({
      name,
      value,
    }));
  }

  clear(): void {
    this.store.clear();
  }

  ingest(res: Response): void {
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const parts = raw.split(";").map((p) => p.trim());
      const [nameVal, ...attrs] = parts;
      const eq = nameVal.indexOf("=");
      if (eq === -1) continue;
      const name = nameVal.slice(0, eq).trim();
      const value = nameVal.slice(eq + 1).trim();

      const maxAgeAttr = attrs.find((a) => /^max-age=/i.test(a));
      const expiresAttr = attrs.find((a) => /^expires=/i.test(a));
      const expired =
        (maxAgeAttr && Number(maxAgeAttr.split("=")[1]) <= 0) ||
        (expiresAttr && Date.parse(expiresAttr.split("=")[1]) <= Date.now());

      if (expired || value === "") {
        this.store.delete(name);
      } else {
        this.store.set(name, value);
      }
    }
  }

  async request(
    pathnameWithQuery: string,
    init: RequestInit = {}
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    const cookieHeader = this.header();
    if (cookieHeader) {
      headers.set("cookie", cookieHeader);
    }
    const res = await fetch(`${BASE_URL}${pathnameWithQuery}`, {
      ...init,
      headers,
      redirect: "manual",
    });
    this.ingest(res);
    return res;
  }

  /**
   * Signs in through the real `/auth/callback` route handler using a server-generated
   * Supabase magiclink token_hash, capturing the exact `@supabase/ssr` session cookies.
   */
  async signInViaCallback(
    email: string,
    next?: string
  ): Promise<{ status: number; location: string | null }> {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    if (error || !data.properties?.hashed_token) {
      throw new Error(
        `generateLink failed for ${email}: ${error?.message ?? "missing token"}`
      );
    }

    const params = new URLSearchParams({
      token_hash: data.properties.hashed_token,
      type: "magiclink",
    });
    if (next !== undefined) {
      params.set("next", next);
    }

    const res = await this.request(`/auth/callback?${params.toString()}`);
    return {
      status: res.status,
      location: res.headers.get("location"),
    };
  }
}

async function waitForServerReady(url: string, timeoutMs = 45000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`, { redirect: "manual" });
      if (res.status >= 200 && res.status < 500) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

function startNextServer(): ChildProcess {
  const buildIdPath = path.join(process.cwd(), ".next", "BUILD_ID");
  const mode = fs.existsSync(buildIdPath) ? "start" : "dev";
  const nextBin = path.join(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "bin",
    "next"
  );

  const child = spawn(
    process.execPath,
    [nextBin, mode, "-H", "127.0.0.1", "-p", String(TEST_PORT)],
    {
      cwd: process.cwd(),
      env: { ...process.env, PORT: String(TEST_PORT) },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  child.stderr?.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    if (text.toLowerCase().includes("error")) {
      process.stderr.write(`[next ${mode}] ${text}`);
    }
  });

  return child;
}

function stopChild(child: ChildProcess | null): void {
  if (!child || child.killed) return;
  try {
    child.kill("SIGTERM");
  } catch {
    // ignore
  }
}

function locationPath(location: string | null): string {
  assert.ok(location, "Expected Location header on redirect response");
  const parsed = new URL(location, BASE_URL);
  return parsed.pathname + parsed.search;
}

function assertNoStore(res: Response, context: string): void {
  const cc = (res.headers.get("cache-control") ?? "").toLowerCase();
  assert.ok(
    cc.includes("no-store"),
    `${context}: expected Cache-Control to include no-store, got "${cc}"`
  );
}

async function main() {
  const tracker = createCleanupTracker();
  const runner = new QaRunner();
  let serverChild: ChildProcess | null = null;
  const runId = Date.now().toString(36);

  try {
    if (!process.env.ROUTING_TEST_URL) {
      console.log(`Starting local Next.js server on ${BASE_URL}...`);
      serverChild = startNextServer();
      await waitForServerReady(BASE_URL);
      console.log("Server ready.\n");
    }

    // Create temporary users across all roles
    const [clientUser, photoA, photoB, vendorUser, adminUser] =
      await Promise.all([
        createQaUser(tracker, {
          label: "rt-client",
          role: "client",
          fullName: `QA Client ${runId}`,
          city: "Karachi",
        }),
        createQaUser(tracker, {
          label: "rt-photo-a",
          role: "photographer",
          fullName: `QA Photo Alpha ${runId}`,
          city: "Karachi",
          verified: true,
        }),
        createQaUser(tracker, {
          label: "rt-photo-b",
          role: "photographer",
          fullName: `QA Photo Beta ${runId}`,
          city: "Lahore",
          verified: true,
        }),
        createQaUser(tracker, {
          label: "rt-vendor",
          role: "vendor",
          fullName: `QA Vendor Studio ${runId}`,
          city: "Islamabad",
        }),
        createQaUser(tracker, {
          label: "rt-admin",
          role: "admin",
          fullName: `QA Admin ${runId}`,
          city: "Karachi",
        }),
      ]);

    // Seed distinct packages + bookings for Photographer A and Photographer B
    const locAlpha = `QA_LOC_ALPHA_${runId}`;
    const locBeta = `QA_LOC_BETA_${runId}`;

    const { data: pkgA, error: pkgAErr } = await admin
      .from("packages")
      .insert({
        photographer_id: photoA.id,
        name: `Alpha Pkg ${runId}`,
        price: 80000,
        hours: 5,
        num_photographers: 1,
        edited_photos: 150,
        delivery_days: 14,
      })
      .select("id")
      .single();
    if (pkgAErr || !pkgA) throw new Error(`pkgA insert failed: ${pkgAErr?.message}`);

    const { data: pkgB, error: pkgBErr } = await admin
      .from("packages")
      .insert({
        photographer_id: photoB.id,
        name: `Beta Pkg ${runId}`,
        price: 95000,
        hours: 6,
        num_photographers: 2,
        edited_photos: 200,
        delivery_days: 21,
      })
      .select("id")
      .single();
    if (pkgBErr || !pkgB) throw new Error(`pkgB insert failed: ${pkgBErr?.message}`);

    const { data: bkA, error: bkAErr } = await admin
      .from("bookings")
      .insert({
        client_id: clientUser.id,
        photographer_id: photoA.id,
        package_id: pkgA.id,
        event_type: "Mehndi",
        event_date: futureIsoDate(30),
        start_time: "18:00:00",
        duration_hours: 5,
        location: locAlpha,
        price: 80000,
        deposit_amount: 20000,
        status: "requested",
      })
      .select("id")
      .single();
    if (bkAErr || !bkA) throw new Error(`bkA insert failed: ${bkAErr?.message}`);
    tracker.bookingIds.push(bkA.id);

    const { data: bkB, error: bkBErr } = await admin
      .from("bookings")
      .insert({
        client_id: clientUser.id,
        photographer_id: photoB.id,
        package_id: pkgB.id,
        event_type: "Walima",
        event_date: futureIsoDate(35),
        start_time: "19:00:00",
        duration_hours: 6,
        location: locBeta,
        price: 95000,
        deposit_amount: 23750,
        status: "requested",
      })
      .select("id")
      .single();
    if (bkBErr || !bkB) throw new Error(`bkB insert failed: ${bkBErr?.message}`);
    tracker.bookingIds.push(bkB.id);

    console.log("Running routing & session isolation checks...\n");

    // -----------------------------------------------------------------------
    // 1. Role helper invariants (no default fallback to /client)
    // -----------------------------------------------------------------------
    await runner.run("helpers", "missing role never defaults to a portal and ?next= validation blocks open redirects", async () => {
      assert.equal(dashboardPathForRole(null), "/sign-in");
      assert.equal(dashboardPathForRole(undefined), "/sign-in");
      assert.equal(safeNextPath("https://evil.com"), null);
      assert.equal(safeNextPath("//evil.com/path"), null);
      assert.equal(safeNextPath("/\\evil.com"), null);
      assert.equal(safeNextPath("/client/bookings"), "/client/bookings");
      assert.equal(
        resolvePostAuthRedirect("client", "/client/bookings"),
        "/client/bookings"
      );
      assert.equal(
        resolvePostAuthRedirect("client", "/photographer"),
        "/client"
      );
      assert.equal(
        resolvePostAuthRedirect("photographer", "/gigs/new"),
        "/photographer"
      );
      assert.equal(
        resolvePostAuthRedirect("client", "https://evil.com"),
        "/client"
      );
    });

    // -----------------------------------------------------------------------
    // 2. Logged-out access to EVERY portal route + /gigs/new redirects to /sign-in?next=...
    // -----------------------------------------------------------------------
    await runner.run("logged-out", "every portal route and /gigs/new redirects to /sign-in?next=...", async () => {
      const protectedRoutes = [
        "/client",
        "/client/bookings",
        "/client/gigs",
        "/client/settings",
        "/photographer",
        "/photographer/calendar",
        "/photographer/requests",
        "/photographer/projects",
        "/photographer/gigs",
        "/photographer/bids",
        "/photographer/packages",
        "/photographer/portfolio",
        "/photographer/verification",
        "/photographer/preview-lab",
        "/photographer/settings",
        "/vendor",
        "/vendor/settings",
        "/admin",
        "/gigs/new",
      ];

      const anonJar = new BrowserCookieJar();
      for (const route of protectedRoutes) {
        const res = await anonJar.request(route);
        assert.equal(
          res.status,
          307,
          `Expected 307 for logged-out ${route}, got ${res.status}`
        );
        const dest = locationPath(res.headers.get("location"));
        assert.equal(
          dest,
          `/sign-in?next=${encodeURIComponent(route)}`,
          `Unexpected redirect target for ${route}: ${dest}`
        );
        assertNoStore(res, `logged-out ${route}`);
      }
    });

    // -----------------------------------------------------------------------
    // 3. Logged-out public pages load with 200 and zero user/portal/mock data
    // -----------------------------------------------------------------------
    await runner.run("logged-out", "public pages render 200 with Sign in/Sign up navbar and no portal or user data", async () => {
      const anonJar = new BrowserCookieJar();

      const homeRes = await anonJar.request("/");
      assert.equal(homeRes.status, 200);
      const homeHtml = await homeRes.text();
      assert.ok(homeHtml.includes('href="/sign-in"'), "Homepage should show Sign in link");
      assert.ok(homeHtml.includes('href="/sign-up"'), "Homepage should show Sign up link");
      assert.ok(homeHtml.includes("Be in Momnt"), "Homepage sign-up CTA must use 'Be in Momnt'");
      assert.ok(homeHtml.includes("Find my photographer"), "Homepage search button must use 'Find my photographer'");
      assert.ok(homeHtml.includes("Coming soon"), "Homepage Academy/Vendors teasers must be marked 'Coming soon'");
      assert.ok(!homeHtml.includes('href="/academy"'), "Homepage must not have dead /academy links");
      assert.ok(!homeHtml.includes('href="/vendors"'), "Homepage must not have dead /vendors links");
      assert.ok(
        homeHtml.includes('href="/sign-in?next=%2Fclient%2Fbookings"'),
        "Logged-out navbar Bookings link must route to /sign-in?next=%2Fclient%2Fbookings"
      );
      assert.ok(
        homeHtml.includes('href="/sign-in?next=%2Fgigs"'),
        "Logged-out navbar Gigs link must route to /sign-in?next=%2Fgigs"
      );
      assert.ok(!homeHtml.includes('href="/client"'), "Homepage must not link directly to /client");
      assert.ok(!homeHtml.includes('href="/vendor"'), "Homepage must not link directly to /vendor");
      assert.ok(!homeHtml.includes("Client portal"), "Logged-out homepage must not show Client portal");
      assert.ok(!homeHtml.includes("Photographer portal"), "Logged-out homepage must not show Photographer portal");
      assert.ok(!homeHtml.includes('data-testid="user-avatar-menu"'), "Logged-out homepage must never show avatar menu");
      assert.ok(homeHtml.includes('data-search-gated="true"'), "Logged-out homepage search must be gated");

      const gigsRes = await anonJar.request("/gigs");
      assert.equal(gigsRes.status, 200);
      const gigsHtml = await gigsRes.text();
      assert.ok(!gigsHtml.includes("Verified photographer board"), "/gigs must not show photographer portal");
      assert.ok(!gigsHtml.includes("Your posted gigs"), "/gigs must not show client portal data");
      assert.ok(!gigsHtml.includes('data-testid="user-avatar-menu"'), "Logged-out /gigs must never show avatar menu");
      assert.ok(
        gigsHtml.includes('href="/sign-in?next=%2Fgigs%2Fnew"'),
        "/gigs logged-out CTA should route through /sign-in?next=%2Fgigs%2Fnew"
      );

      const dirRes = await anonJar.request("/photographers");
      assert.equal(dirRes.status, 200);
      const dirHtml = await dirRes.text();
      assert.ok(!dirHtml.includes('data-testid="user-avatar-menu"'), "Logged-out /photographers must never show avatar menu");
      assert.ok(dirHtml.includes(">Profession<"), "Directory filter label must be renamed to Profession");
      assert.ok(!dirHtml.includes(">Professional<"), "Directory must no longer render old Professional label");
      assert.ok(dirHtml.includes("View Profile"), "Directory photographer cards must include View Profile button");

      for (const pub of ["/sign-in", "/sign-up"]) {
        const res = await anonJar.request(pub);
        assert.equal(res.status, 200, `Expected 200 for logged-out ${pub}, got ${res.status}`);
      }
    });

    // -----------------------------------------------------------------------
    // 4. Client role isolation + auth-page redirect when already signed in
    // -----------------------------------------------------------------------
    await runner.run("role-guard", "client cannot open /photographer, /vendor, /admin and is redirected from /sign-in & /sign-up to /client", async () => {
      const clientJar = new BrowserCookieJar();
      const login = await clientJar.signInViaCallback(clientUser.email);
      assert.equal(login.status, 307);
      assert.equal(locationPath(login.location), "/client");

      // Own portal works
      const ownRes = await clientJar.request("/client");
      assert.equal(ownRes.status, 200);
      assertNoStore(ownRes, "signed-in /client");

      // Other portals redirect to /client
      for (const forbidden of [
        "/photographer",
        "/photographer/requests",
        "/vendor",
        "/admin",
      ]) {
        const res = await clientJar.request(forbidden);
        assert.equal(
          res.status,
          307,
          `Client visiting ${forbidden} should redirect, got ${res.status}`
        );
        assert.equal(
          locationPath(res.headers.get("location")),
          "/client",
          `Client visiting ${forbidden} should redirect to /client`
        );
      }

      // Signed-in user visiting /sign-in or /sign-up redirects to /client
      for (const authPage of ["/sign-in", "/sign-up"]) {
        const res = await clientJar.request(authPage);
        assert.equal(
          res.status,
          307,
          `Signed-in client visiting ${authPage} should redirect, got ${res.status}`
        );
        assert.equal(locationPath(res.headers.get("location")), "/client");
      }

      // Public navbar shows ONLY client's portal link + avatar dropdown, never Sign in/Sign up
      for (const signedInPublicPath of ["/", "/photographers", "/gigs", "/gigs/new"]) {
        const pubRes = await clientJar.request(signedInPublicPath);
        assert.equal(pubRes.status, 200, `Expected 200 for signed-in client on ${signedInPublicPath}`);
        const pubHtml = await pubRes.text();
        assert.ok(
          pubHtml.includes('data-testid="user-avatar-menu"'),
          `Signed-in client on ${signedInPublicPath} must see avatar menu`
        );
        assert.ok(
          pubHtml.includes("Client portal"),
          `Signed-in client on ${signedInPublicPath} must see Client portal link`
        );
        assert.ok(
          !pubHtml.includes('href="/sign-in"'),
          `Signed-in client on ${signedInPublicPath} must never see Sign in button`
        );
        assert.ok(
          !pubHtml.includes('href="/sign-up"'),
          `Signed-in client on ${signedInPublicPath} must never see Sign up button`
        );
        assert.ok(!pubHtml.includes("Photographer portal"), "Client must not see Photographer portal link");
        assert.ok(!pubHtml.includes("Vendor portal"), "Client must not see Vendor portal link");
        assert.ok(!pubHtml.includes("Admin portal"), "Client must not see Admin portal link");
        if (signedInPublicPath === "/") {
          assert.ok(
            pubHtml.includes('data-search-gated="false"'),
            "Signed-in homepage search must not be gated"
          );
        }
      }

      // Client portal header has Back to homepage (not Public site) + avatar menu
      const clientPortalHtml = await ownRes.text();
      assert.ok(clientPortalHtml.includes("Back to homepage"), "Portal header must say Back to homepage");
      assert.ok(!clientPortalHtml.includes("Public site"), "Portal header must not say Public site");
      assert.ok(clientPortalHtml.includes('data-testid="user-avatar-menu"'), "Portal header must include avatar menu");
    });

    // -----------------------------------------------------------------------
    // 5. Photographer A vs Photographer B strict data isolation (no cross-bleed, no mocks)
    // -----------------------------------------------------------------------
    await runner.run("isolation", "Photographer A sees only A's bookings and never B's (and vice versa)", async () => {
      const jarA = new BrowserCookieJar();
      const loginA = await jarA.signInViaCallback(photoA.email);
      assert.equal(loginA.status, 307);
      assert.equal(locationPath(loginA.location), "/photographer");

      const dashA = await jarA.request("/photographer");
      assert.equal(dashA.status, 200);
      assertNoStore(dashA, "photographer A /photographer");
      const htmlA = await dashA.text();
      assert.ok(htmlA.includes(locAlpha), "Photographer A dashboard must contain A's booking location");
      assert.ok(!htmlA.includes(locBeta), "Photographer A dashboard must NEVER contain B's booking location");
      assert.ok(!htmlA.includes("Preview empty states"), "Mock empty-state debug toggle must be removed");

      const reqsA = await jarA.request("/photographer/requests");
      assert.equal(reqsA.status, 200);
      const reqsHtmlA = await reqsA.text();
      assert.ok(reqsHtmlA.includes(locAlpha), "Photographer A requests page must contain A's booking");
      assert.ok(!reqsHtmlA.includes(locBeta), "Photographer A requests page must NEVER contain B's booking");

      // Photographer cannot access /client or /gigs/new
      for (const blocked of ["/client", "/client/bookings", "/gigs/new"]) {
        const res = await jarA.request(blocked);
        assert.equal(res.status, 307);
        assert.equal(locationPath(res.headers.get("location")), "/photographer");
      }

      const jarB = new BrowserCookieJar();
      const loginB = await jarB.signInViaCallback(photoB.email);
      assert.equal(loginB.status, 307);
      assert.equal(locationPath(loginB.location), "/photographer");

      const dashB = await jarB.request("/photographer");
      assert.equal(dashB.status, 200);
      const htmlB = await dashB.text();
      assert.ok(htmlB.includes(locBeta), "Photographer B dashboard must contain B's booking location");
      assert.ok(!htmlB.includes(locAlpha), "Photographer B dashboard must NEVER contain A's booking location");
    });

    // -----------------------------------------------------------------------
    // 6. Vendor & Admin portals render real data (zero mock quotes) and enforce roles
    // -----------------------------------------------------------------------
    await runner.run("vendor-admin", "vendor portal has zero mock fixtures and admin portal is admin-only", async () => {
      const vendorJar = new BrowserCookieJar();
      const vLogin = await vendorJar.signInViaCallback(vendorUser.email);
      assert.equal(vLogin.status, 307);
      assert.equal(locationPath(vLogin.location), "/vendor");

      const vPage = await vendorJar.request("/vendor");
      assert.equal(vPage.status, 200);
      assertNoStore(vPage, "vendor /vendor");
      const vHtml = await vPage.text();
      assert.ok(vHtml.includes(vendorUser.fullName), "Vendor overview must render signed-in vendor's real name");
      assert.ok(!vHtml.includes("Clifton Glasshouse"), "Vendor overview must not render mock locations");
      assert.ok(!vHtml.includes("Noor Decor"), "Vendor overview must not render mock quotes");

      const vWrong = await vendorJar.request("/admin");
      assert.equal(vWrong.status, 307);
      assert.equal(locationPath(vWrong.headers.get("location")), "/vendor");

      const adminJar = new BrowserCookieJar();
      const aLogin = await adminJar.signInViaCallback(adminUser.email);
      assert.equal(aLogin.status, 307);
      assert.equal(locationPath(aLogin.location), "/admin");

      const aPage = await adminJar.request("/admin");
      assert.equal(aPage.status, 200);
      assertNoStore(aPage, "admin /admin");
    });

    // -----------------------------------------------------------------------
    // 7. ?next= parameter honoured when valid same-origin and ignored when external/cross-role
    // -----------------------------------------------------------------------
    await runner.run("next-param", "valid same-origin ?next= is honoured; external or cross-role ?next= falls back to role dashboard", async () => {
      const jar1 = new BrowserCookieJar();
      const r1 = await jar1.signInViaCallback(clientUser.email, "/client/bookings");
      assert.equal(r1.status, 307);
      assert.equal(locationPath(r1.location), "/client/bookings");

      const jar2 = new BrowserCookieJar();
      const r2 = await jar2.signInViaCallback(clientUser.email, "https://evil.example/steal");
      assert.equal(r2.status, 307);
      assert.equal(locationPath(r2.location), "/client");

      const jar3 = new BrowserCookieJar();
      const r3 = await jar3.signInViaCallback(clientUser.email, "/photographer");
      assert.equal(r3.status, 307);
      assert.equal(locationPath(r3.location), "/client");
    });

    // -----------------------------------------------------------------------
    // 8. Sign-out then Back-button / re-fetch shows NO portal content
    // -----------------------------------------------------------------------
    await runner.run("sign-out", "after sign-out, Back-button / stale-cookie re-fetch of portal redirects to /sign-in with no portal content", async () => {
      const jar = new BrowserCookieJar();
      await jar.signInViaCallback(photoA.email);

      const before = await jar.request("/photographer");
      assert.equal(before.status, 200);
      assertNoStore(before, "pre-signout /photographer");
      const beforeHtml = await before.text();
      assert.ok(beforeHtml.includes(locAlpha));

      // Sign out the exact session held by `jar` via Supabase SSR client
      const staleSnapshot = jar.entries();
      const ssrSignOutClient = createServerClient<Database>(
        SUPABASE_URL,
        ANON_KEY,
        {
          cookies: {
            getAll: () => staleSnapshot,
            setAll: () => undefined,
          },
        }
      );
      await ssrSignOutClient.auth.signOut();

      // (a) Even if a browser replays the stale cookie on Back-button, proxy.ts
      //     revalidates via getUser() and redirects to /sign-in with zero portal data
      const afterStaleReplay = await jar.request("/photographer");
      assert.equal(afterStaleReplay.status, 307);
      assert.equal(
        locationPath(afterStaleReplay.headers.get("location")),
        "/sign-in?next=%2Fphotographer"
      );
      assertNoStore(afterStaleReplay, "stale-cookie post-signout /photographer");
      const staleBody = await afterStaleReplay.text();
      assert.ok(!staleBody.includes(locAlpha), "Stale-cookie replay must not leak portal data");

      // (b) With cookies cleared (matching signOutSession() Max-Age=0), Back redirects cleanly
      jar.clear();
      const afterCleared = await jar.request("/photographer");
      assert.equal(afterCleared.status, 307);
      assert.equal(
        locationPath(afterCleared.headers.get("location")),
        "/sign-in?next=%2Fphotographer"
      );
      assertNoStore(afterCleared, "post-signout /photographer");
      const afterBody = await afterCleared.text();
      assert.ok(!afterBody.includes(locAlpha), "Post-signout response must not leak portal booking data");
    });

    // -----------------------------------------------------------------------
    // 9. Same-browser sequential login: Account B after Account A shows ONLY B
    // -----------------------------------------------------------------------
    await runner.run("same-browser-switch", "signing in as Account B after Account A in the same browser jar yields B only with zero A bleed", async () => {
      // Single cookie jar simulating one browser profile (one active Supabase session per browser)
      const sharedBrowserJar = new BrowserCookieJar();

      // Step A: Sign in as Photographer A
      const loginA = await sharedBrowserJar.signInViaCallback(photoA.email);
      assert.equal(loginA.status, 307);
      assert.equal(locationPath(loginA.location), "/photographer");

      const resA = await sharedBrowserJar.request("/photographer");
      assert.equal(resA.status, 200);
      const bodyA = await resA.text();
      assert.ok(bodyA.includes(locAlpha), "Expected Photographer A data before switch");
      assert.ok(!bodyA.includes(locBeta), "Unexpected Photographer B data before switch");

      // Step B: In the SAME browser jar (without manual clearing), sign in as Photographer B
      const loginB = await sharedBrowserJar.signInViaCallback(photoB.email);
      assert.equal(loginB.status, 307);
      assert.equal(locationPath(loginB.location), "/photographer");

      const resB = await sharedBrowserJar.request("/photographer");
      assert.equal(resB.status, 200);
      const bodyB = await resB.text();
      assert.ok(bodyB.includes(locBeta), "Expected Photographer B data after switch");
      assert.ok(!bodyB.includes(locAlpha), "Photographer A data bled into Photographer B session!");

      // Step C: In the SAME browser jar, sign in as Client -> photographer portal is now blocked
      const loginC = await sharedBrowserJar.signInViaCallback(clientUser.email);
      assert.equal(loginC.status, 307);
      assert.equal(locationPath(loginC.location), "/client");

      const blockedPhoto = await sharedBrowserJar.request("/photographer");
      assert.equal(blockedPhoto.status, 307);
      assert.equal(locationPath(blockedPhoto.headers.get("location")), "/client");

      const resClient = await sharedBrowserJar.request("/client");
      assert.equal(resClient.status, 200);
      const bodyClient = await resClient.text();
      assert.ok(!bodyClient.includes("Photographer portal"));
    });

    // -----------------------------------------------------------------------
    // 10. Homepage search gate + ?next=/photographers?... works for all roles
    // -----------------------------------------------------------------------
    await runner.run("search-gate", "homepage search redirects logged-out users to /sign-in?next=/photographers?... and resumes after auth for all roles", async () => {
      const loggedOutDest = buildHomeSearchDestination(
        { city: "Karachi", event: "Mehndi", date: "2026-12-20" },
        false
      );
      assert.equal(
        loggedOutDest,
        `/sign-in?next=${encodeURIComponent("/photographers?city=Karachi&event=Mehndi&date=2026-12-20")}`
      );

      const signedInDest = buildHomeSearchDestination(
        { city: "Karachi", event: "Mehndi", date: "2026-12-20" },
        true
      );
      assert.equal(
        signedInDest,
        "/photographers?city=Karachi&event=Mehndi&date=2026-12-20"
      );

      // Verify /auth/callback honours ?next=/photographers?... for client & photographer
      for (const email of [clientUser.email, photoA.email, vendorUser.email]) {
        const jar = new BrowserCookieJar();
        const r = await jar.signInViaCallback(
          email,
          "/photographers?city=Karachi&event=Mehndi"
        );
        assert.equal(r.status, 307);
        assert.equal(
          locationPath(r.location),
          "/photographers?city=Karachi&event=Mehndi"
        );
      }
    });

    // -----------------------------------------------------------------------
    // 11. Auth pages: password show/hide toggle & sign-up role dropdown (no admin)
    // -----------------------------------------------------------------------
    await runner.run("auth-ui", "sign-in, sign-up, and reset-password render password toggles; sign-up renders role dropdown without admin", async () => {
      const anonJar = new BrowserCookieJar();

      const signInHtml = await (await anonJar.request("/sign-in")).text();
      assert.ok(
        signInHtml.includes('aria-label="Show password"'),
        "/sign-in must include accessible password visibility toggle"
      );
      assert.ok(
        signInHtml.includes("Welcome back to your moment."),
        "/sign-in must use centralized brand heading"
      );

      const signUpHtml = await (await anonJar.request("/sign-up")).text();
      assert.ok(
        signUpHtml.includes('aria-label="Show password"'),
        "/sign-up must include accessible password visibility toggle"
      );
      assert.ok(
        signUpHtml.includes("Step into Momnt."),
        "/sign-up must use centralized brand heading"
      );
      assert.ok(
        signUpHtml.includes("Create my account"),
        "/sign-up submit button must use 'Create my account'"
      );
      assert.ok(
        signUpHtml.includes('id="signup-role"') && signUpHtml.includes('name="role"'),
        "/sign-up must render Select role dropdown"
      );
      assert.ok(signUpHtml.includes('value="client"'), "Role dropdown must include Client");
      assert.ok(signUpHtml.includes('value="agency"'), "Role dropdown must include Agency");
      assert.ok(signUpHtml.includes('value="photographer"'), "Role dropdown must include Photographer");
      assert.ok(signUpHtml.includes('value="vendor"'), "Role dropdown must include Vendor");
      assert.ok(!signUpHtml.includes('value="admin"'), "Role dropdown must NEVER include Admin");

      const resetHtml = await (await anonJar.request("/reset-password")).text();
      assert.ok(
        resetHtml.includes('aria-label="Show password"'),
        "/reset-password must include accessible password visibility toggle"
      );
    });

    // -----------------------------------------------------------------------
    // 12. Cancellation reason validation (Zod + DB trigger + immutability)
    // -----------------------------------------------------------------------
    await runner.run("cancel-reason", "booking cancellation requires a reason in Zod and DB, stamps metadata, and is immutable afterward", async () => {
      // Zod rejects missing or blank reason
      assert.equal(
        transitionBookingStatusSchema.safeParse({
          booking_id: bkA.id,
          next_status: "cancelled",
        }).success,
        false
      );
      assert.equal(
        transitionBookingStatusSchema.safeParse({
          booking_id: bkA.id,
          next_status: "cancelled",
          cancellation_reason: "   ",
        }).success,
        false
      );
      assert.equal(
        transitionBookingStatusSchema.safeParse({
          booking_id: bkA.id,
          next_status: "cancelled",
          cancellation_reason: "Change of plans",
        }).success,
        true
      );

      // DB rejects cancellation without reason
      const { error: dbNoReasonErr } = await clientUser.client
        .from("bookings")
        .update({ status: "cancelled" })
        .eq("id", bkA.id);
      assert.ok(dbNoReasonErr, "DB must reject cancel with missing cancellation_reason");

      // DB accepts cancellation with reason & stamps cancelled_by / cancelled_at
      const { error: dbOkErr } = await clientUser.client
        .from("bookings")
        .update({
          status: "cancelled",
          cancellation_reason: "Found another photographer",
        })
        .eq("id", bkA.id);
      assert.ifError(dbOkErr);

      const { data: cancelled } = await clientUser.client
        .from("bookings")
        .select("cancellation_reason, cancelled_by, cancelled_at")
        .eq("id", bkA.id)
        .single();
      assert.equal(cancelled?.cancellation_reason, "Found another photographer");
      assert.equal(cancelled?.cancelled_by, clientUser.id);
      assert.ok(cancelled?.cancelled_at);

      // DB rejects modifying reason after cancellation
      const { error: dbMutateErr } = await clientUser.client
        .from("bookings")
        .update({ cancellation_reason: "Edited afterward" })
        .eq("id", bkA.id);
      assert.ok(dbMutateErr, "DB must reject modifying cancellation_reason after cancellation");
    });

    const passed = runner.results.filter((r) => r.passed).length;
    const failed = runner.results.filter((r) => !r.passed).length;
    console.log(
      `\nRouting QA summary: ${passed}/${runner.results.length} passed, ${failed} failed.`
    );
    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    stopChild(serverChild);
    await cleanupQaData(tracker);
  }
}

main().catch((err) => {
  console.error("Routing QA fatal error:", err);
  process.exit(1);
});
