/**
 * Automated verification suite for Admin Gigs backend & migration 0018.
 *
 * Tests:
 *   1. URL filter parser/serializer, effective expiry helper, and Zod close schema
 *   2. Anon & non-admin denial on admin_list_gigs, admin_gig_status_counts, admin_close_gig
 *   3. Photographer bid privacy: admin reads all bids, but Photographer A cannot see
 *      Photographer B's bid on the same gig
 *   4. Overdue open gig shows & counts as `expired` (never `open`) and cannot be closed
 *   5. Search (title & poster/agency), status/city/eventType filters, pagination,
 *      and admin short-lived signed URLs for `gig-references`
 *   6. Single-transaction admin_close_gig: sets gig to `closed` (never deletes),
 *      rejects pending bids (`submitted`/`shortlisted`), inserts `gig_closed_by_admin`
 *      notifications with `reason` in payload for owner + bidders, and refuses closing
 *      an awarded gig
 *
 * Run via: npx tsx --conditions=react-server scripts/test-admin-gigs.ts
 */
import assert from "node:assert/strict";
import {
  adminCloseGigSchema,
  buildAdminGigsQueryString,
  deriveEffectiveGigStatus,
  parseAdminGigsSearchParams,
} from "../lib/validators/admin-gigs";
import {
  admin,
  cleanupQaData,
  createAnonClient,
  createCleanupTracker,
  createQaUser,
  futureIsoDate,
  makeTestPng,
} from "./qa/helpers";

async function run(): Promise<void> {
  const tracker = createCleanupTracker();
  const runTag = `admg-${Date.now().toString(36)}`;
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  }

  try {
    console.log("Running admin gigs backend, RLS & transaction verification...\n");

    await test("URL parser/serializer, expiry helper, and Zod close schema work as specified", () => {
      const defaults = parseAdminGigsSearchParams({});
      assert.deepEqual(defaults, {
        q: "",
        status: "all",
        city: "all",
        eventType: "all",
        page: 1,
      });
      assert.equal(buildAdminGigsQueryString(defaults), "");

      const parsed = parseAdminGigsSearchParams({
        q: "  Mehndi brief ",
        status: "expired",
        city: "Lahore",
        eventType: "Mehndi",
        page: "2",
      });
      assert.deepEqual(parsed, {
        q: "Mehndi brief",
        status: "expired",
        city: "Lahore",
        eventType: "Mehndi",
        page: 2,
      });
      assert.equal(
        buildAdminGigsQueryString(parsed),
        "status=expired&q=Mehndi+brief&city=Lahore&eventType=Mehndi&page=2"
      );

      assert.equal(
        deriveEffectiveGigStatus("open", new Date(Date.now() - 60_000).toISOString()),
        "expired"
      );
      assert.equal(
        deriveEffectiveGigStatus("open", new Date(Date.now() + 60_000).toISOString()),
        "open"
      );
      assert.equal(
        deriveEffectiveGigStatus("awarded", new Date(Date.now() - 60_000).toISOString()),
        "awarded"
      );

      assert.equal(
        adminCloseGigSchema.safeParse({
          gigId: "00000000-0000-4000-8000-000000000001",
          reason: "Spam brief posted repeatedly",
        }).success,
        true
      );
      assert.equal(
        adminCloseGigSchema.safeParse({
          gigId: "00000000-0000-4000-8000-000000000001",
          reason: "bad",
        }).success,
        false
      );
    });

    const [adminUser, clientUser, agencyUser, phA, phB] = await Promise.all([
      createQaUser(tracker, {
        label: `${runTag}-admin`,
        role: "admin",
        fullName: `Admin ${runTag}`,
        city: "Islamabad",
      }),
      createQaUser(tracker, {
        label: `${runTag}-client`,
        role: "client",
        fullName: `Client ${runTag} Hina`,
        city: "Karachi",
      }),
      createQaUser(tracker, {
        label: `${runTag}-agency`,
        role: "agency",
        fullName: `Agency ${runTag} Lead`,
        businessName: `Noor ${runTag} Events`,
        city: "Lahore",
      }),
      createQaUser(tracker, {
        label: `${runTag}-pha`,
        role: "photographer",
        fullName: `Photo ${runTag} Alpha`,
        city: "Karachi",
        verified: true,
      }),
      createQaUser(tracker, {
        label: `${runTag}-phb`,
        role: "photographer",
        fullName: `Photo ${runTag} Beta`,
        city: "Lahore",
        verified: true,
      }),
    ]);

    const futureDeadline = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const pastDeadline = new Date(Date.now() - 2 * 3_600_000).toISOString();

    // 1. Open gig (to test bids, privacy, reference signed URL, and admin close)
    const { data: openGig, error: e1 } = await admin
      .from("gigs")
      .insert({
        client_id: clientUser.id,
        title: `Open Mehndi ${runTag}`,
        event_type: "Mehndi",
        event_date: futureIsoDate(40),
        city: "Karachi",
        hours: 6,
        budget_min: 80000,
        budget_max: 140000,
        description: "Test open gig for admin moderation.",
        bid_deadline: futureDeadline,
        status: "open",
      })
      .select("id")
      .single();
    assert.equal(e1, null, e1?.message);
    tracker.gigIds.push(openGig!.id);

    // Upload a private reference image for openGig
    const refPath = `${openGig!.id}/ref-1.png`;
    const { error: uploadErr } = await admin.storage
      .from("gig-references")
      .upload(refPath, makeTestPng(), { contentType: "image/png" });
    assert.equal(uploadErr, null, uploadErr?.message);
    tracker.storageObjects.push({ bucket: "gig-references", path: refPath });

    const { error: refPatchErr } = await admin
      .from("gigs")
      .update({ reference_images: [refPath] })
      .eq("id", openGig!.id);
    assert.equal(refPatchErr, null, refPatchErr?.message);

    // 2. Overdue open gig (stored status='open' but bid_deadline in the past -> MUST show & count as expired)
    const { data: overdueGig, error: e2 } = await admin
      .from("gigs")
      .insert({
        client_id: agencyUser.id,
        title: `Overdue Corporate ${runTag}`,
        event_type: "Corporate event",
        event_date: futureIsoDate(50),
        city: "Lahore",
        hours: 5,
        budget_min: 60000,
        budget_max: 90000,
        bid_deadline: pastDeadline,
        status: "open",
      })
      .select("id")
      .single();
    assert.equal(e2, null, e2?.message);
    tracker.gigIds.push(overdueGig!.id);

    // 3. Awarded gig (must NEVER be closable by admin)
    const { data: awardedGig, error: e3 } = await admin
      .from("gigs")
      .insert({
        client_id: clientUser.id,
        title: `Awarded Walima ${runTag}`,
        event_type: "Walima",
        event_date: futureIsoDate(60),
        city: "Islamabad",
        hours: 8,
        budget_min: 100000,
        budget_max: 180000,
        bid_deadline: futureDeadline,
        status: "open",
      })
      .select("id")
      .single();
    assert.equal(e3, null, e3?.message);
    tracker.gigIds.push(awardedGig!.id);

    // Place bids on openGig (phA = submitted, phB = shortlisted) and on awardedGig (phA -> award)
    const { data: bidA, error: baErr } = await phA.client
      .from("bids")
      .insert({
        gig_id: openGig!.id,
        photographer_id: phA.id,
        price: 110000,
        message: "Alpha bid on open gig",
      })
      .select("id")
      .single();
    assert.equal(baErr, null, baErr?.message);

    const { data: bidB, error: bbErr } = await phB.client
      .from("bids")
      .insert({
        gig_id: openGig!.id,
        photographer_id: phB.id,
        price: 120000,
        message: "Beta bid on open gig",
      })
      .select("id")
      .single();
    assert.equal(bbErr, null, bbErr?.message);

    // Shortlist bidB so we test both `submitted` and `shortlisted` rejection on close
    const { error: slErr } = await clientUser.client
      .from("bids")
      .update({ status: "shortlisted" })
      .eq("id", bidB!.id);
    assert.equal(slErr, null, slErr?.message);

    // Bid & award awardedGig via award_gig_bid
    const { data: awardBid, error: awBidErr } = await phA.client
      .from("bids")
      .insert({
        gig_id: awardedGig!.id,
        photographer_id: phA.id,
        price: 150000,
        message: "Winning bid",
      })
      .select("id")
      .single();
    assert.equal(awBidErr, null, awBidErr?.message);

    const { data: awardRes, error: awardErr } = await admin.rpc("award_gig_bid", {
      p_gig_id: awardedGig!.id,
      p_bid_id: awardBid!.id,
      p_actor_id: clientUser.id,
    });
    assert.equal(awardErr, null, awardErr?.message);
    if (awardRes?.[0]?.booking_id) {
      tracker.bookingIds.push(awardRes[0].booking_id);
    }

    await test("Anon and non-admin callers are denied access to admin gig RPCs", async () => {
      const anon = createAnonClient();
      for (const [label, client] of [
        ["anon", anon],
        ["client", clientUser.client],
        ["photographer", phA.client],
      ] as const) {
        const listRes = await client.rpc("admin_list_gigs", { p_search: runTag });
        assert.ok(listRes.error, `${label} must not call admin_list_gigs`);

        const countsRes = await client.rpc("admin_gig_status_counts");
        assert.ok(countsRes.error, `${label} must not call admin_gig_status_counts`);

        const closeRes = await client.rpc("admin_close_gig", {
          p_gig_id: openGig!.id,
          p_reason: "Unauthorized close attempt",
        });
        assert.ok(closeRes.error, `${label} must not call admin_close_gig`);
      }
    });

    await test("Photographer bid privacy is strictly preserved while admin reads all bids", async () => {
      // Admin sees both bids on openGig
      const adminBids = await adminUser.client
        .from("bids")
        .select("id, photographer_id")
        .eq("gig_id", openGig!.id);
      assert.equal(adminBids.error, null);
      assert.equal(adminBids.data?.length, 2);

      // Photographer A sees ONLY their own bid (never Photographer B's)
      const phABids = await phA.client
        .from("bids")
        .select("id, photographer_id")
        .eq("gig_id", openGig!.id);
      assert.equal(phABids.error, null);
      assert.equal(phABids.data?.length, 1);
      assert.equal(phABids.data?.[0]?.id, bidA!.id);

      // Photographer B sees ONLY their own bid (never Photographer A's)
      const phBBids = await phB.client
        .from("bids")
        .select("id, photographer_id")
        .eq("gig_id", openGig!.id);
      assert.equal(phBBids.error, null);
      assert.equal(phBBids.data?.length, 1);
      assert.equal(phBBids.data?.[0]?.id, bidB!.id);
    });

    await test("Overdue open gig shows & counts as expired, search/filters/pagination work, and admin signs private references", async () => {
      // Counts sum cleanly
      const countsRes = await adminUser.client.rpc("admin_gig_status_counts");
      assert.equal(countsRes.error, null, countsRes.error?.message);
      const c = countsRes.data?.[0];
      assert.ok(c);
      assert.equal(
        Number(c.all_count),
        Number(c.open_count) +
          Number(c.closed_count) +
          Number(c.awarded_count) +
          Number(c.expired_count)
      );

      // Overdue open gig MUST show under expired, NOT under open
      const expiredList = await adminUser.client.rpc("admin_list_gigs", {
        p_search: runTag,
        p_status: "expired",
      });
      assert.equal(expiredList.error, null);
      assert.equal(expiredList.data?.length, 1);
      assert.equal(expiredList.data?.[0]?.id, overdueGig!.id);
      assert.equal(expiredList.data?.[0]?.status, "expired");

      const openList = await adminUser.client.rpc("admin_list_gigs", {
        p_search: runTag,
        p_status: "open",
      });
      assert.equal(openList.error, null);
      assert.equal(openList.data?.length, 1);
      assert.equal(openList.data?.[0]?.id, openGig!.id);
      assert.equal(openList.data?.[0]?.bid_count, 2);

      // Search by poster agency business name
      const byAgency = await adminUser.client.rpc("admin_list_gigs", {
        p_search: `Noor ${runTag} Events`,
      });
      assert.equal(byAgency.error, null);
      assert.equal(byAgency.data?.length, 1);
      assert.equal(byAgency.data?.[0]?.id, overdueGig!.id);

      // Filter by city & eventType
      const byCityEvent = await adminUser.client.rpc("admin_list_gigs", {
        p_search: runTag,
        p_city: "Karachi",
        p_event_type: "Mehndi",
      });
      assert.equal(byCityEvent.error, null);
      assert.equal(byCityEvent.data?.length, 1);
      assert.equal(byCityEvent.data?.[0]?.id, openGig!.id);

      // Pagination (page size 2 across 3 runTag gigs)
      const p1 = await adminUser.client.rpc("admin_list_gigs", {
        p_search: runTag,
        p_page: 1,
        p_page_size: 2,
      });
      const p2 = await adminUser.client.rpc("admin_list_gigs", {
        p_search: runTag,
        p_page: 2,
        p_page_size: 2,
      });
      assert.equal(p1.data?.length, 2);
      assert.equal(p2.data?.length, 1);
      assert.equal(Number(p1.data?.[0]?.total_count), 3);

      // Admin can generate short-lived signed URL for private gig-references
      const signed = await adminUser.client.storage
        .from("gig-references")
        .createSignedUrl(refPath, 120);
      assert.equal(signed.error, null, signed.error?.message);
      assert.ok(signed.data?.signedUrl.startsWith("http"));
    });

    await test("Single-transaction admin_close_gig closes open gig, rejects pending bids, notifies owner & bidders, and blocks awarded/expired", async () => {
      // Awarded gig cannot be closed
      const closeAwarded = await adminUser.client.rpc("admin_close_gig", {
        p_gig_id: awardedGig!.id,
        p_reason: "Should fail on awarded gig",
      });
      assert.ok(closeAwarded.error, "Awarded gig must not be closable");

      // Expired overdue gig cannot be closed
      const closeExpired = await adminUser.client.rpc("admin_close_gig", {
        p_gig_id: overdueGig!.id,
        p_reason: "Should fail on expired gig",
      });
      assert.ok(closeExpired.error, "Expired gig must not be closable");

      // Close openGig with a reason
      const closeReason = "Abusive test brief closed by admin moderation";
      const closedRes = await adminUser.client.rpc("admin_close_gig", {
        p_gig_id: openGig!.id,
        p_reason: closeReason,
      });
      assert.equal(closedRes.error, null, closedRes.error?.message);
      const closedRow = closedRes.data?.[0];
      assert.ok(closedRow);
      assert.equal(closedRow.rejected_bid_count, 2);
      assert.equal(closedRow.reason, closeReason);

      // Gig still exists (never hard-deleted) with status = 'closed'
      const { data: persistedGig } = await admin
        .from("gigs")
        .select("id, status")
        .eq("id", openGig!.id)
        .single();
      assert.equal(persistedGig?.id, openGig!.id);
      assert.equal(persistedGig?.status, "closed");

      // Both pending bids (`submitted` and `shortlisted`) are now `rejected`
      const { data: updatedBids } = await admin
        .from("bids")
        .select("id, status")
        .eq("gig_id", openGig!.id);
      assert.equal(updatedBids?.length, 2);
      for (const b of updatedBids ?? []) {
        assert.equal(b.status, "rejected");
      }

      // Owner and both bidders received `gig_closed_by_admin` notifications with `reason` in payload
      const [ownerNotif, phANotif, phBNotif] = await Promise.all([
        admin
          .from("notifications")
          .select("id, type, payload")
          .eq("user_id", clientUser.id)
          .eq("type", "gig_closed_by_admin")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from("notifications")
          .select("id, type, payload")
          .eq("user_id", phA.id)
          .eq("type", "gig_closed_by_admin")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from("notifications")
          .select("id, type, payload")
          .eq("user_id", phB.id)
          .eq("type", "gig_closed_by_admin")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      for (const [label, res] of [
        ["owner", ownerNotif],
        ["bidder A", phANotif],
        ["bidder B", phBNotif],
      ] as const) {
        assert.ok(res.data?.id, `${label} must receive gig_closed_by_admin notification`);
        const payload = res.data?.payload as Record<string, unknown>;
        assert.equal(payload?.reason, closeReason, `${label} payload must include closure reason`);
        assert.equal(payload?.gig_id, openGig!.id);
      }
    });

    console.log(`\nAll ${passed} admin gigs verification checks passed.`);
  } finally {
    await cleanupQaData(tracker);
  }
}

run().catch((err) => {
  console.error("\nAdmin gigs test FAILED:", err);
  process.exit(1);
});
