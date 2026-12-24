import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { updateSession } from "../../lib/supabase/proxy";
import { signUpSchema } from "../../lib/validators/auth";
import { packageFieldsSchema } from "../../lib/validators/packages";
import { PORTFOLIO_MAX_BYTES, sniffImageType } from "../../lib/validators/portfolio";
import {
  admin,
  createAnonClient,
  createQaUser,
  futureIsoDate,
  makeTestJpeg,
  makeTestPng,
  type QaCleanup,
  type QaRunner,
  type QaUser,
} from "./helpers";

export interface SharedQaContext {
  client: QaUser;
  agency: QaUser;
  ph1: QaUser;
  ph2: QaUser;
  phUnverified: QaUser;
  adminUser: QaUser;
}

async function probePortal(
  pathname: string,
  cookies: Array<{ name: string; value: string }> = []
): Promise<{ status: number; location: string | null }> {
  const req = new NextRequest(`http://localhost:3000${pathname}`, {
    method: "GET",
  });
  for (const c of cookies) {
    req.cookies.set(c.name, c.value);
  }
  const res = await updateSession(req);
  const loc = res.headers.get("location");
  return {
    status: res.status,
    location: loc ? new URL(loc).pathname : null,
  };
}

export async function runScenariosAToC(
  runner: QaRunner,
  tracker: QaCleanup,
  ctx: SharedQaContext
): Promise<void> {
  // =========================================================================
  // SCENARIO (a): Auth & Role Protection
  // =========================================================================
  await runner.run("a", "Signup rejects role 'admin' in Zod and DB trigger sanitizes to 'client'", async () => {
    const zodRes = signUpSchema.safeParse({
      full_name: "Evil Admin",
      email: "evil.admin@momnt-qa.local",
      password: "StrongPassword123!",
      role: "admin",
    });
    assert.equal(zodRes.success, false, "signUpSchema must reject role=admin");

    // Attempt creating an auth user directly with metadata role = 'admin'
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: created, error } = await admin.auth.admin.createUser({
      email: `qa-evil-admin-${suffix}@momnt-qa.local`,
      password: `QaPass!${suffix}9`,
      email_confirm: true,
      user_metadata: { role: "admin", full_name: "Attempted Admin" },
    });
    assert.ifError(error);
    assert.ok(created.user?.id);
    tracker.userIds.push(created.user.id);

    const { data: profile, error: profErr } = await admin
      .from("profiles")
      .select("id, role, full_name")
      .eq("id", created.user.id)
      .single();
    assert.ifError(profErr);
    assert.equal(
      profile.role,
      "client",
      "handle_new_user trigger must downgrade role='admin' to 'client'"
    );
    assert.equal(profile.full_name, "Attempted Admin");

    // Verify all 4 self-service roles in Zod (and Agency requiring business_name)
    for (const validRole of ["client", "photographer", "vendor"] as const) {
      const okRes = signUpSchema.safeParse({
        full_name: "Role Test",
        email: `role-${validRole}@momnt-qa.local`,
        password: "StrongPassword123!",
        role: validRole,
      });
      assert.equal(okRes.success, true, `signUpSchema should accept role=${validRole}`);
    }

    const agencyMissingBiz = signUpSchema.safeParse({
      full_name: "Agency Owner",
      email: "agency-no-biz@momnt-qa.local",
      password: "StrongPassword123!",
      role: "agency",
    });
    assert.equal(
      agencyMissingBiz.success,
      false,
      "signUpSchema must require business_name when role=agency"
    );

    const agencyOk = signUpSchema.safeParse({
      full_name: "Agency Owner",
      business_name: "Indus Events Studio",
      email: "agency-ok@momnt-qa.local",
      password: "StrongPassword123!",
      role: "agency",
    });
    assert.equal(agencyOk.success, true, "signUpSchema should accept role=agency with business_name");

    // Verify handle_new_user persists role='agency' + business_name
    const { data: agencyCreated, error: agCreateErr } = await admin.auth.admin.createUser({
      email: `qa-agency-meta-${suffix}@momnt-qa.local`,
      password: `QaPass!${suffix}9`,
      email_confirm: true,
      user_metadata: {
        role: "agency",
        full_name: "QA Agency Meta",
        business_name: "QA Agency Studio",
      },
    });
    assert.ifError(agCreateErr);
    assert.ok(agencyCreated.user?.id);
    tracker.userIds.push(agencyCreated.user.id);

    const { data: agProf, error: agProfErr } = await admin
      .from("profiles")
      .select("role, full_name, business_name")
      .eq("id", agencyCreated.user.id)
      .single();
    assert.ifError(agProfErr);
    assert.equal(agProf.role, "agency");
    assert.equal(agProf.business_name, "QA Agency Studio");
  });

  await runner.run("a", "Profile row is auto-created for all self-service roles", async () => {
    for (const u of [ctx.client, ctx.agency, ctx.ph1, ctx.ph2, ctx.adminUser]) {
      const { data: row, error } = await u.client
        .from("profiles")
        .select("id, role, full_name")
        .eq("id", u.id)
        .single();
      assert.ifError(error);
      assert.equal(row.id, u.id);
      assert.equal(row.role, u.role);
    }
  });

  await runner.run("a", "User cannot escalate or change their own role via RLS client", async () => {
    const { error: clientErr } = await ctx.client.client
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", ctx.client.id);
    assert.ok(clientErr, "Client updating own role to admin must fail");

    const { error: phErr } = await ctx.ph1.client
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", ctx.ph1.id);
    assert.ok(phErr, "Photographer updating own role to admin must fail");

    // Verify role stayed unchanged
    const { data: verify } = await admin
      .from("profiles")
      .select("role")
      .eq("id", ctx.client.id)
      .single();
    assert.equal(verify?.role, "client");
  });

  await runner.run("a", "Wrong-role access to each portal is redirected by proxy.ts", async () => {
    // Signed-out user -> /sign-in on every portal
    for (const portal of ["/client", "/photographer", "/vendor", "/admin"]) {
      const res = await probePortal(portal);
      assert.equal(res.status, 307, `Signed-out ${portal} must redirect`);
      assert.equal(res.location, "/sign-in");
    }

    const portalMatrix: Array<{ user: QaUser; own: string; forbidden: string[] }> = [
      { user: ctx.client, own: "/client", forbidden: ["/photographer", "/vendor", "/admin"] },
      { user: ctx.agency, own: "/client", forbidden: ["/photographer", "/vendor", "/admin"] },
      { user: ctx.ph1, own: "/photographer", forbidden: ["/client", "/vendor", "/admin"] },
      { user: ctx.adminUser, own: "/admin", forbidden: ["/client", "/photographer", "/vendor"] },
    ];

    for (const row of portalMatrix) {
      const okRes = await probePortal(row.own, row.user.cookies);
      assert.equal(
        okRes.status,
        200,
        `${row.user.role} accessing own portal ${row.own} must pass (got ${okRes.status} -> ${okRes.location})`
      );
      for (const wrong of row.forbidden) {
        const redir = await probePortal(wrong, row.user.cookies);
        assert.equal(
          redir.status,
          307,
          `${row.user.role} accessing ${wrong} must redirect`
        );
        assert.equal(
          redir.location,
          row.own,
          `${row.user.role} on ${wrong} must redirect to ${row.own}`
        );
      }
    }
  });

  // =========================================================================
  // SCENARIO (b): Profiles / Portfolio / Packages
  // =========================================================================
  await runner.run("b", "Owner-only writes on photographer_profiles, portfolio_images, and packages + verification_status protection", async () => {
    // Photographer 1 updates own profile bio -> succeeds
    const { error: ownUpdErr } = await ctx.ph1.client
      .from("photographer_profiles")
      .update({ bio: "Updated QA bio for ph1" })
      .eq("profile_id", ctx.ph1.id);
    assert.ifError(ownUpdErr);

    // Photographer 1 cannot self-verify or tamper verification_status
    const { error: selfVerifyErr } = await ctx.phUnverified.client
      .from("photographer_profiles")
      .update({ verification_status: "verified" })
      .eq("profile_id", ctx.phUnverified.id);
    assert.ok(selfVerifyErr, "Unverified photographer must not self-verify");

    // Photographer 2 cannot update Photographer 1's profile
    const { data: crossProf } = await ctx.ph2.client
      .from("photographer_profiles")
      .update({ bio: "Hacked by ph2" })
      .eq("profile_id", ctx.ph1.id)
      .select("profile_id");
    assert.equal(crossProf?.length ?? 0, 0, "ph2 must not update ph1 profile");

    // Photographer 1 creates a package -> succeeds
    const { data: pkg1, error: pkgErr } = await ctx.ph1.client
      .from("packages")
      .insert({
        photographer_id: ctx.ph1.id,
        name: "QA Standard Mehndi",
        price: 80000,
        hours: 6,
        num_photographers: 2,
        edited_photos: 200,
        delivery_days: 14,
      })
      .select("id")
      .single();
    assert.ifError(pkgErr);
    assert.ok(pkg1?.id);

    // Photographer 2 cannot update or delete Photographer 1's package
    const { data: crossPkgUpd } = await ctx.ph2.client
      .from("packages")
      .update({ price: 1 })
      .eq("id", pkg1.id)
      .select("id");
    assert.equal(crossPkgUpd?.length ?? 0, 0, "ph2 must not update ph1 package");

    const { data: crossPkgDel } = await ctx.ph2.client
      .from("packages")
      .delete()
      .eq("id", pkg1.id)
      .select("id");
    assert.equal(crossPkgDel?.length ?? 0, 0, "ph2 must not delete ph1 package");

    // Client cannot insert a package for Photographer 1
    const { error: clientPkgErr } = await ctx.client.client.from("packages").insert({
      photographer_id: ctx.ph1.id,
      name: "Spoofed package",
      price: 50000,
      hours: 4,
      num_photographers: 1,
      edited_photos: 50,
      delivery_days: 7,
    });
    assert.ok(clientPkgErr, "Client must not insert packages");

    // Portfolio owner-only write
    const { data: img1, error: imgErr } = await ctx.ph1.client
      .from("portfolio_images")
      .insert({
        photographer_id: ctx.ph1.id,
        storage_path: `${ctx.ph1.id}/qa-owner-check.png`,
        caption: "Owner frame",
        sort_order: 0,
      })
      .select("id")
      .single();
    assert.ifError(imgErr);

    const { data: crossImgDel } = await ctx.ph2.client
      .from("portfolio_images")
      .delete()
      .eq("id", img1!.id)
      .select("id");
    assert.equal(crossImgDel?.length ?? 0, 0, "ph2 must not delete ph1 portfolio image");

    // Cleanup temp package/image
    await ctx.ph1.client.from("portfolio_images").delete().eq("id", img1!.id);
    await ctx.ph1.client.from("packages").delete().eq("id", pkg1.id);
  });

  await runner.run("b", "Portfolio storage enforces 5MB limit, MIME allowlist, magic-byte sniffing, and owner folder", async () => {
    const validPng = makeTestPng();
    const ownPath = `${ctx.ph1.id}/qa-valid-${Date.now()}.png`;
    tracker.storageObjects.push({ bucket: "portfolio", path: ownPath });

    // Valid PNG upload to own folder succeeds
    const { error: okErr } = await ctx.ph1.client.storage
      .from("portfolio")
      .upload(ownPath, validPng, { contentType: "image/png" });
    assert.ifError(okErr);

    // Cross-folder upload to ph2's folder is blocked by Storage RLS
    const { error: crossFolderErr } = await ctx.ph1.client.storage
      .from("portfolio")
      .upload(`${ctx.ph2.id}/hacked.png`, validPng, { contentType: "image/png" });
    assert.ok(crossFolderErr, "Upload to another photographer's portfolio folder must fail");

    // Non-image MIME rejected by bucket
    const { error: badMimeErr } = await ctx.ph1.client.storage
      .from("portfolio")
      .upload(`${ctx.ph1.id}/bad.txt`, new TextEncoder().encode("not an image"), {
        contentType: "text/plain",
      });
    assert.ok(badMimeErr, "text/plain upload to portfolio bucket must fail");

    // > 5 MB file rejected by bucket
    const overLimit = makeTestJpeg(PORTFOLIO_MAX_BYTES + 1024);
    const { error: bigErr } = await ctx.ph1.client.storage
      .from("portfolio")
      .upload(`${ctx.ph1.id}/too-big.jpg`, overLimit, {
        contentType: "image/jpeg",
      });
    assert.ok(bigErr, "> 5 MB upload to portfolio bucket must fail");

    // Magic-byte sniffer rejects spoofed bytes
    assert.equal(sniffImageType(new TextEncoder().encode("fake jpeg")), null);
    assert.equal(sniffImageType(validPng)?.mime, "image/png");
    assert.equal(sniffImageType(makeTestJpeg(64))?.mime, "image/jpeg");
  });

  await runner.run("b", "Unverified photographer is hidden from public (RLS + default search) but visible to owner & admin", async () => {
    // Seed a package & portfolio row on phUnverified
    const { data: unvPkg, error: unvPkgErr } = await ctx.phUnverified.client
      .from("packages")
      .insert({
        photographer_id: ctx.phUnverified.id,
        name: "Unverified Pkg",
        price: 55000,
        hours: 3,
        num_photographers: 1,
        edited_photos: 50,
        delivery_days: 7,
      })
      .select("id")
      .single();
    assert.ifError(unvPkgErr);
    assert.ok(unvPkg?.id);
    const unvPkgId: string = unvPkg.id;

    const { data: unvImg, error: unvImgErr } = await ctx.phUnverified.client
      .from("portfolio_images")
      .insert({
        photographer_id: ctx.phUnverified.id,
        storage_path: `${ctx.phUnverified.id}/hidden.png`,
        caption: "Hidden frame",
        sort_order: 0,
      })
      .select("id")
      .single();
    assert.ifError(unvImgErr);
    assert.ok(unvImg?.id);
    const unvImgId: string = unvImg.id;

    const anon = createAnonClient();

    // Anon and client see 0 rows for unverified photographer on profiles, packages, portfolio
    for (const reader of [anon, ctx.client.client]) {
      const pRes = await reader
        .from("photographer_profiles")
        .select("profile_id")
        .eq("profile_id", ctx.phUnverified.id);
      const pkgRes = await reader
        .from("packages")
        .select("id")
        .eq("id", unvPkgId);
      const imgRes = await reader
        .from("portfolio_images")
        .select("id")
        .eq("id", unvImgId);
      assert.equal(pRes.data?.length ?? 0, 0, "Unverified photographer_profiles must be hidden from public");
      assert.equal(pkgRes.data?.length ?? 0, 0, "Unverified packages must be hidden from public");
      assert.equal(imgRes.data?.length ?? 0, 0, "Unverified portfolio_images must be hidden from public");
    }

    // Default search_photographers (verified_only = true) hides unverified photographer
    const { data: defaultSearch, error: searchErr } = await anon.rpc("search_photographers", {
      p_verified_only: true,
      p_page_size: 50,
    });
    assert.ifError(searchErr);
    assert.equal(
      (defaultSearch ?? []).some((r) => r.id === ctx.phUnverified.id),
      false,
      "Default public search must exclude unverified photographer"
    );

    // Owner and Admin CAN read the unverified photographer
    for (const privileged of [ctx.phUnverified.client, ctx.adminUser.client]) {
      const { data: row } = await privileged
        .from("photographer_profiles")
        .select("profile_id")
        .eq("profile_id", ctx.phUnverified.id);
      assert.equal(row?.length, 1, "Owner and admin must see unverified photographer");
    }
  });

  await runner.run("b", "Package validation enforces positive integer PKR (Zod + DB CHECK)", async () => {
    const valid = packageFieldsSchema.safeParse({
      name: "Nikah Session",
      price: 75000,
      hours: 4,
      num_photographers: 1,
      edited_photos: 100,
      delivery_days: 10,
      addons: [{ name: "Album", price: 15000 }],
    });
    assert.equal(valid.success, true);

    for (const badPrice of [0, -5000, 12500.5, "abc"]) {
      const res = packageFieldsSchema.safeParse({
        name: "Invalid",
        price: badPrice,
        hours: 4,
        num_photographers: 1,
        edited_photos: 50,
        delivery_days: 7,
      });
      assert.equal(res.success, false, `Zod must reject price=${String(badPrice)}`);
    }

    // DB-level CHECK rejects price = 0 and price = -100
    const { error: zeroErr } = await ctx.ph1.client.from("packages").insert({
      photographer_id: ctx.ph1.id,
      name: "Zero PKR",
      price: 0,
      hours: 2,
      num_photographers: 1,
      edited_photos: 10,
      delivery_days: 5,
    });
    assert.ok(zeroErr, "DB CHECK must reject price = 0");

    const { error: negErr } = await ctx.ph1.client.from("packages").insert({
      photographer_id: ctx.ph1.id,
      name: "Negative PKR",
      price: -100,
      hours: 2,
      num_photographers: 1,
      edited_photos: 10,
      delivery_days: 5,
    });
    assert.ok(negErr, "DB CHECK must reject negative price");
  });

  // =========================================================================
  // SCENARIO (c): Search & Compare
  // =========================================================================
  await runner.run("c", "Search filters (individual + combined), all 4 sorts, pagination, and 3-ID compare with response time & date availability", async () => {
    // Create a third verified QA photographer (videographer in Lahore) for clean 3-ID compare & filters
    const ph3 = await createQaUser(tracker, {
      label: "ph3-video",
      role: "photographer",
      fullName: "QA Video Specialist",
      city: "Lahore",
      verified: true,
      specializations: ["Corporate", "Editorial"],
      styles: ["Cinematic"],
      isVideographer: true,
      yearsExperience: 9,
    });

    // Configure distinct attributes on ph1, ph2, ph3
    await admin.from("profiles").update({ city: "Karachi" }).eq("id", ctx.ph1.id);
    await admin.from("photographer_profiles").update({
      specializations: ["Weddings"],
      styles: ["Documentary"],
      is_videographer: false,
    }).eq("profile_id", ctx.ph1.id);

    await admin.from("profiles").update({ city: "Islamabad" }).eq("id", ctx.ph2.id);
    await admin.from("photographer_profiles").update({
      specializations: ["Portraits"],
      styles: ["Fine art"],
      is_videographer: false,
    }).eq("profile_id", ctx.ph2.id);

    // Distinct package prices on ph1 (60k), ph2 (120k), ph3 (200k)
    const [p1, p2, p3] = await Promise.all([
      ctx.ph1.client.from("packages").insert({
        photographer_id: ctx.ph1.id,
        name: "QA Karachi Starter",
        price: 60000,
        hours: 4,
        num_photographers: 1,
        edited_photos: 100,
        delivery_days: 7,
      }).select("id").single(),
      ctx.ph2.client.from("packages").insert({
        photographer_id: ctx.ph2.id,
        name: "QA Islamabad Mid",
        price: 120000,
        hours: 6,
        num_photographers: 2,
        edited_photos: 200,
        delivery_days: 14,
      }).select("id").single(),
      ph3.client.from("packages").insert({
        photographer_id: ph3.id,
        name: "QA Lahore Cinema",
        price: 200000,
        hours: 8,
        num_photographers: 2,
        edited_photos: 80,
        delivery_days: 21,
      }).select("id").single(),
    ]);
    assert.ifError(p1.error);
    assert.ifError(p2.error);
    assert.ifError(p3.error);

    // Mark a test date unavailable on ph2 and booked on ph3
    const testDate = futureIsoDate(95);
    await ctx.ph2.client.from("availability").upsert({
      photographer_id: ctx.ph2.id,
      date: testDate,
      status: "unavailable",
    }, { onConflict: "photographer_id,date" });
    await ph3.client.from("availability").upsert({
      photographer_id: ph3.id,
      date: testDate,
      status: "booked",
    }, { onConflict: "photographer_id,date" });

    // Create a gig + bid by ph1 with a known 3-hour response offset so compare returns avg_response_hours ~= 3
    const gigCreated = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
    const bidCreated = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const { data: timingGig, error: tgErr } = await admin
      .from("gigs")
      .insert({
        client_id: ctx.client.id,
        title: "QA Response Time Gig",
        event_type: "Weddings",
        event_date: futureIsoDate(110),
        city: "Karachi",
        hours: 5,
        budget_min: 50000,
        budget_max: 90000,
        bid_deadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
        status: "open",
        created_at: gigCreated,
      })
      .select("id")
      .single();
    assert.ifError(tgErr);
    tracker.gigIds.push(timingGig!.id);

    const { error: tbErr } = await admin.from("bids").insert({
      gig_id: timingGig!.id,
      photographer_id: ctx.ph1.id,
      price: 65000,
      message: "Fast QA response time test bid",
      created_at: bidCreated,
    });
    assert.ifError(tbErr);

    const anon = createAnonClient();

    // 1. Individual filters
    const byCity = await anon.rpc("search_photographers", { p_city: "Lahore", p_page_size: 50 });
    assert.ifError(byCity.error);
    assert.ok((byCity.data ?? []).length > 0);
    assert.ok((byCity.data ?? []).every((r) => r.city.toLowerCase() === "lahore"));
    assert.ok((byCity.data ?? []).some((r) => r.id === ph3.id));

    const byEvent = await anon.rpc("search_photographers", { p_event_type: "Corporate", p_page_size: 50 });
    assert.ifError(byEvent.error);
    assert.ok((byEvent.data ?? []).every((r) => r.specializations.includes("Corporate")));

    const byStyle = await anon.rpc("search_photographers", { p_style: "Cinematic", p_page_size: 50 });
    assert.ifError(byStyle.error);
    assert.ok((byStyle.data ?? []).every((r) => r.styles.includes("Cinematic")));

    const byBudget = await anon.rpc("search_photographers", {
      p_min_budget: 100000,
      p_max_budget: 150000,
      p_page_size: 50,
    });
    assert.ifError(byBudget.error);
    assert.ok(
      (byBudget.data ?? []).every(
        (r) => r.starting_price !== null && r.starting_price >= 100000 && r.starting_price <= 150000
      )
    );
    assert.ok((byBudget.data ?? []).some((r) => r.id === ctx.ph2.id));

    const byVideo = await anon.rpc("search_photographers", { p_role: "videographer", p_page_size: 50 });
    assert.ifError(byVideo.error);
    assert.ok((byVideo.data ?? []).every((r) => r.is_videographer === true));
    assert.ok((byVideo.data ?? []).some((r) => r.id === ph3.id));

    const byPhoto = await anon.rpc("search_photographers", { p_role: "photographer", p_page_size: 50 });
    assert.ifError(byPhoto.error);
    assert.ok((byPhoto.data ?? []).every((r) => r.is_videographer === false));

    const byDate = await anon.rpc("search_photographers", {
      p_available_date: testDate,
      p_page_size: 50,
    });
    assert.ifError(byDate.error);
    const dateIds = new Set((byDate.data ?? []).map((r) => r.id));
    assert.equal(dateIds.has(ctx.ph1.id), true, "Free photographer must be included on testDate");
    assert.equal(dateIds.has(ctx.ph2.id), false, "Unavailable photographer must be excluded on testDate");
    assert.equal(dateIds.has(ph3.id), false, "Booked photographer must be excluded on testDate");

    const verifiedFalse = await anon.rpc("search_photographers", {
      p_verified_only: false,
      p_page_size: 50,
    });
    assert.ifError(verifiedFalse.error);
    assert.equal(
      (verifiedFalse.data ?? []).some((r) => r.id === ctx.phUnverified.id),
      true,
      "verified_only=false must include unverified photographers"
    );

    // 2. Combined filter query matching ph3 specifically
    const combined = await anon.rpc("search_photographers", {
      p_city: "Lahore",
      p_event_type: "Corporate",
      p_style: "Cinematic",
      p_min_budget: 180000,
      p_max_budget: 250000,
      p_role: "videographer",
      p_available_date: futureIsoDate(96),
      p_verified_only: true,
      p_page_size: 20,
    });
    assert.ifError(combined.error);
    assert.ok((combined.data ?? []).some((r) => r.id === ph3.id));

    // 3. All 4 sorts
    const priceAsc = await anon.rpc("search_photographers", { p_sort: "price_asc", p_page_size: 50 });
    assert.ifError(priceAsc.error);
    const ascPrices = (priceAsc.data ?? [])
      .map((r) => r.starting_price)
      .filter((p): p is number => p !== null);
    for (let i = 1; i < ascPrices.length; i++) {
      assert.ok(ascPrices[i] >= ascPrices[i - 1], "price_asc must be non-decreasing");
    }

    const priceDesc = await anon.rpc("search_photographers", { p_sort: "price_desc", p_page_size: 50 });
    assert.ifError(priceDesc.error);
    const descPrices = (priceDesc.data ?? [])
      .map((r) => r.starting_price)
      .filter((p): p is number => p !== null);
    for (let i = 1; i < descPrices.length; i++) {
      assert.ok(descPrices[i] <= descPrices[i - 1], "price_desc must be non-increasing");
    }

    const byRating = await anon.rpc("search_photographers", { p_sort: "rating", p_page_size: 50 });
    assert.ifError(byRating.error);
    const ratings = (byRating.data ?? []).map((r) => Number(r.rating));
    assert.ok(ratings[0] > 0, "Demo reviews must populate non-zero ratings for rating sort");
    for (let i = 1; i < ratings.length; i++) {
      assert.ok(ratings[i] <= ratings[i - 1], "rating sort must be non-increasing");
    }

    const byNewest = await anon.rpc("search_photographers", { p_sort: "newest", p_page_size: 50 });
    assert.ifError(byNewest.error);
    const createdTimes = (byNewest.data ?? []).map((r) => new Date(r.created_at).getTime());
    for (let i = 1; i < createdTimes.length; i++) {
      assert.ok(createdTimes[i] <= createdTimes[i - 1], "newest sort must be descending");
    }

    // 4. Pagination
    const page1 = await anon.rpc("search_photographers", { p_sort: "price_asc", p_page: 1, p_page_size: 3 });
    const page2 = await anon.rpc("search_photographers", { p_sort: "price_asc", p_page: 2, p_page_size: 3 });
    assert.ifError(page1.error);
    assert.ifError(page2.error);
    assert.equal(page1.data?.length, 3);
    assert.equal(page2.data?.length, 3);
    const p1Ids = new Set((page1.data ?? []).map((r) => r.id));
    for (const r of page2.data ?? []) {
      assert.equal(p1Ids.has(r.id), false, "Page 1 and Page 2 must be disjoint");
    }
    assert.equal(page1.data?.[0]?.total_count, page2.data?.[0]?.total_count);

    // 5. Compare with 3 IDs (order preserved + derived response time + event-date availability)
    const compareOrder = [ph3.id, ctx.ph1.id, ctx.ph2.id];
    const cmpRes = await anon.rpc("get_photographers_for_compare", {
      p_ids: compareOrder,
      p_event_date: testDate,
    });
    assert.ifError(cmpRes.error);
    assert.equal(cmpRes.data?.length, 3);
    assert.deepEqual(
      (cmpRes.data ?? []).map((r) => r.id),
      compareOrder,
      "Compare RPC must preserve selection order"
    );

    const cmpById = new Map((cmpRes.data ?? []).map((r) => [r.id, r]));
    assert.equal(cmpById.get(ctx.ph1.id)?.availability_on_date, "free");
    assert.equal(cmpById.get(ctx.ph2.id)?.availability_on_date, "unavailable");
    assert.equal(cmpById.get(ph3.id)?.availability_on_date, "booked");

    const ph1RespHours = Number(cmpById.get(ctx.ph1.id)?.avg_response_hours);
    assert.ok(
      Number.isFinite(ph1RespHours) && ph1RespHours >= 2.8 && ph1RespHours <= 3.2,
      `Expected ph1 avg_response_hours ~= 3.0 from bids.created_at - gigs.created_at, got ${ph1RespHours}`
    );
  });
}
