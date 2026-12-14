/**
 * Phase 9 integration & RLS verification test suite.
 *
 * Runs against the configured Supabase instance using real anon/authenticated
 * JWTs (never bypassing RLS for user assertions) and cleans up all temporary
 * users and records on exit.
 *
 * Usage:
 *   node --test --env-file-if-exists=.env.local scripts/test-gigs-rls.ts
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY."
  );
}

const admin = createClient<Database>(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function createUserClient(): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL!, ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

interface TestUser {
  id: string;
  email: string;
  password: string;
  client: SupabaseClient<Database>;
}

async function createAndSignInUser(opts: {
  label: string;
  role: "client" | "agency" | "photographer";
  fullName: string;
  city: string;
  verified?: boolean;
}): Promise<TestUser> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `phase9-${opts.label}-${suffix}@momnt-test.local`;
  const password = `MomntTest!${suffix}`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { role: opts.role, full_name: opts.fullName },
  });
  if (createErr || !created.user) {
    throw new Error(`Failed creating test user ${opts.label}: ${createErr?.message}`);
  }

  const userId = created.user.id;
  await admin
    .from("profiles")
    .update({ full_name: opts.fullName, city: opts.city })
    .eq("id", userId);

  if (opts.role === "photographer") {
    const { error: phErr } = await admin.from("photographer_profiles").upsert(
      {
        profile_id: userId,
        bio: `Test photographer ${opts.fullName}`,
        specializations: ["Mehndi", "Brand shoot"],
        styles: ["Documentary"],
        verification_status: opts.verified ? "verified" : "pending",
      },
      { onConflict: "profile_id" }
    );
    if (phErr) {
      throw new Error(`Failed creating photographer_profiles: ${phErr.message}`);
    }
  }

  const client = createUserClient();
  const { error: signInErr } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr) {
    throw new Error(`Failed signing in ${opts.label}: ${signInErr.message}`);
  }

  return { id: userId, email, password, client };
}

test("Phase 9 end-to-end: posting, bid privacy RLS, compare/shortlist, atomic award, and expiry", async () => {
  const createdUserIds: string[] = [];
  const createdGigIds: string[] = [];
  const createdBookingIds: string[] = [];

  try {
    // 1. Provision isolated test users
    const clientUser = await createAndSignInUser({
      label: "client",
      role: "client",
      fullName: "Phase9 Test Client",
      city: "Lahore",
    });
    createdUserIds.push(clientUser.id);

    const phA = await createAndSignInUser({
      label: "ph-a",
      role: "photographer",
      fullName: "Phase9 Photographer A",
      city: "Lahore",
      verified: true,
    });
    createdUserIds.push(phA.id);

    const phB = await createAndSignInUser({
      label: "ph-b",
      role: "photographer",
      fullName: "Phase9 Photographer B",
      city: "Lahore",
      verified: true,
    });
    createdUserIds.push(phB.id);

    const phUnverified = await createAndSignInUser({
      label: "ph-unverified",
      role: "photographer",
      fullName: "Phase9 Pending Photographer",
      city: "Lahore",
      verified: false,
    });
    createdUserIds.push(phUnverified.id);

    // Give Photographer A one package and one portfolio image to attach to their bid
    const { data: pkgA, error: pkgErr } = await phA.client
      .from("packages")
      .insert({
        photographer_id: phA.id,
        name: "Half-day brand coverage",
        price: 110000,
        hours: 4,
        num_photographers: 1,
        edited_photos: 120,
        delivery_days: 7,
      })
      .select("id")
      .single();
    assert.ifError(pkgErr);
    assert.ok(pkgA?.id);

    const { data: portA, error: portErr } = await phA.client
      .from("portfolio_images")
      .insert({
        photographer_id: phA.id,
        storage_path: `${phA.id}/sample-1.jpg`,
        caption: "Natural window light portrait",
        sort_order: 0,
      })
      .select("id")
      .single();
    assert.ifError(portErr);
    assert.ok(portA?.id);

    const futureEventDate = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const futureDeadline = new Date(
      Date.now() + 10 * 24 * 60 * 60 * 1000
    ).toISOString();

    // 2. Photographer cannot post a gig (RLS)
    const { error: phPostErr } = await phA.client.from("gigs").insert({
      client_id: phA.id,
      title: "Unauthorized photographer gig",
      event_type: "Brand shoot",
      event_date: futureEventDate,
      city: "Lahore",
      hours: 4,
      budget_min: 75000,
      budget_max: 150000,
      bid_deadline: futureDeadline,
      status: "open",
    });
    assert.ok(phPostErr, "Photographer must not be able to insert a gig");

    // 3. Client posts a gig
    const { data: gig, error: gigErr } = await clientUser.client
      .from("gigs")
      .insert({
        client_id: clientUser.id,
        title: "Phase 9 Cafe Launch Shoot",
        event_type: "Brand shoot",
        event_date: futureEventDate,
        city: "Lahore",
        hours: 4,
        budget_min: 75000,
        budget_max: 160000,
        description: "Warm morning natural light editorial shoot.",
        bid_deadline: futureDeadline,
        status: "open",
      })
      .select("id, status")
      .single();
    assert.ifError(gigErr);
    assert.ok(gig?.id);
    assert.equal(gig.status, "open");
    createdGigIds.push(gig.id);

    // 4. Unverified photographer cannot read the open gig or bid on it
    const { data: unverifiedRead } = await phUnverified.client
      .from("gigs")
      .select("id")
      .eq("id", gig.id);
    assert.equal(
      unverifiedRead?.length ?? 0,
      0,
      "Unverified photographer must not see open gigs"
    );

    const { error: unverifiedBidErr } = await phUnverified.client
      .from("bids")
      .insert({
        gig_id: gig.id,
        photographer_id: phUnverified.id,
        price: 90000,
        message: "Should be rejected by RLS.",
      });
    assert.ok(unverifiedBidErr, "Unverified photographer must not be able to bid");

    // 5. Verified photographers A and B each place a bid
    const { data: bidA, error: bidAErr } = await phA.client
      .from("bids")
      .insert({
        gig_id: gig.id,
        photographer_id: phA.id,
        price: 95000,
        message: "Available with natural light lenses and 7-day delivery.",
        package_id: pkgA.id,
        portfolio_image_ids: [portA.id],
      })
      .select("id, price, status, portfolio_image_ids")
      .single();
    assert.ifError(bidAErr);
    assert.ok(bidA?.id);
    assert.deepEqual(bidA.portfolio_image_ids, [portA.id]);

    // Duplicate bid by A must fail
    const { error: dupBidErr } = await phA.client.from("bids").insert({
      gig_id: gig.id,
      photographer_id: phA.id,
      price: 92000,
      message: "Second bid on same gig must fail.",
    });
    assert.ok(dupBidErr, "Duplicate bid by same photographer must fail");

    const { data: bidB, error: bidBErr } = await phB.client
      .from("bids")
      .insert({
        gig_id: gig.id,
        photographer_id: phB.id,
        price: 120000,
        message: "Documentary cafe coverage with lighting assistant.",
      })
      .select("id, price, status")
      .single();
    assert.ifError(bidBErr);
    assert.ok(bidB?.id);

    // 6. KEY PRIVACY TEST: neither photographer sees the other's bid
    const { data: aVisibleBids, error: aReadErr } = await phA.client
      .from("bids")
      .select("id, photographer_id, price")
      .eq("gig_id", gig.id);
    assert.ifError(aReadErr);
    assert.equal(aVisibleBids?.length, 1, "Photographer A must see only 1 bid");
    assert.equal(aVisibleBids?.[0]?.id, bidA.id);

    const { data: bVisibleBids, error: bReadErr } = await phB.client
      .from("bids")
      .select("id, photographer_id, price")
      .eq("gig_id", gig.id);
    assert.ifError(bReadErr);
    assert.equal(bVisibleBids?.length, 1, "Photographer B must see only 1 bid");
    assert.equal(bVisibleBids?.[0]?.id, bidB.id);

    // Direct lookup by other photographer's bid ID must return 0 rows
    const { data: aLookupB } = await phA.client
      .from("bids")
      .select("id")
      .eq("id", bidB.id);
    assert.equal(
      aLookupB?.length ?? 0,
      0,
      "Photographer A must not be able to fetch B's bid by ID"
    );

    // Client (gig owner) sees BOTH bids
    const { data: ownerBids, error: ownerReadErr } = await clientUser.client
      .from("bids")
      .select("id, photographer_id, price, status")
      .eq("gig_id", gig.id);
    assert.ifError(ownerReadErr);
    assert.equal(ownerBids?.length, 2, "Gig owner must see both bids");

    // 7. Shortlist & guardrails
    const { data: shortlistedA, error: shortlistErr } = await clientUser.client
      .from("bids")
      .update({ status: "shortlisted" })
      .eq("id", bidA.id)
      .select("status")
      .single();
    assert.ifError(shortlistErr);
    assert.equal(shortlistedA?.status, "shortlisted");

    const { error: directAwardErr } = await clientUser.client
      .from("bids")
      .update({ status: "awarded" })
      .eq("id", bidA.id);
    assert.ok(
      directAwardErr,
      "Direct API update to awarded must be blocked by enforce_bid_update"
    );

    // 8. Award Photographer A in one database transaction
    const { data: awardRows, error: awardErr } = await admin.rpc(
      "award_gig_bid",
      {
        p_gig_id: gig.id,
        p_bid_id: bidA.id,
        p_actor_id: clientUser.id,
      }
    );
    assert.ifError(awardErr);
    assert.equal(awardRows?.length, 1);
    const outcome = awardRows![0];
    createdBookingIds.push(outcome.booking_id);
    assert.equal(outcome.winning_photographer_id, phA.id);
    assert.deepEqual(outcome.rejected_photographer_ids, [phB.id]);
    assert.equal(outcome.price, 95000);
    assert.equal(outcome.deposit_amount, 24000); // round(95000*0.25/1000)*1000

    // Check bookings row
    const { data: bookingRow } = await admin
      .from("bookings")
      .select("id, client_id, photographer_id, source_gig_id, status, price, deposit_amount, event_date")
      .eq("id", outcome.booking_id)
      .single();
    assert.ok(bookingRow);
    assert.equal(bookingRow.source_gig_id, gig.id);
    assert.equal(bookingRow.client_id, clientUser.id);
    assert.equal(bookingRow.photographer_id, phA.id);
    assert.equal(bookingRow.status, "accepted");
    assert.equal(bookingRow.price, 95000);
    assert.equal(bookingRow.deposit_amount, 24000);

    // Check availability marked booked for Photographer A
    const { data: availRow } = await admin
      .from("availability")
      .select("status")
      .eq("photographer_id", phA.id)
      .eq("date", futureEventDate)
      .single();
    assert.equal(availRow?.status, "booked");

    // Check gig and bid statuses
    const { data: updatedGig } = await admin
      .from("gigs")
      .select("status")
      .eq("id", gig.id)
      .single();
    assert.equal(updatedGig?.status, "awarded");

    const { data: finalBids } = await admin
      .from("bids")
      .select("id, status")
      .eq("gig_id", gig.id);
    const statusById = new Map((finalBids ?? []).map((b) => [b.id, b.status]));
    assert.equal(statusById.get(bidA.id), "awarded");
    assert.equal(statusById.get(bidB.id), "rejected");

    // Check notifications inserted for BOTH photographers
    const { data: notifA } = await phA.client
      .from("notifications")
      .select("id, type")
      .eq("user_id", phA.id)
      .eq("type", "gig_bid_awarded");
    assert.ok((notifA?.length ?? 0) >= 1, "Winner must have gig_bid_awarded notification");

    const { data: notifB } = await phB.client
      .from("notifications")
      .select("id, type")
      .eq("user_id", phB.id)
      .eq("type", "gig_bid_rejected");
    assert.ok((notifB?.length ?? 0) >= 1, "Other bidder must have gig_bid_rejected notification");

    // Second award attempt on same gig must fail
    const { error: doubleAwardErr } = await admin.rpc("award_gig_bid", {
      p_gig_id: gig.id,
      p_bid_id: bidB.id,
      p_actor_id: clientUser.id,
    });
    assert.ok(doubleAwardErr, "Awarding an already awarded gig must fail");

    // 8b. Awarding a bid with NO attached package (package_id = null) must succeed
    const noPkgEventDate = new Date(Date.now() + 28 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const { data: noPkgGig, error: noPkgGigErr } = await clientUser.client
      .from("gigs")
      .insert({
        client_id: clientUser.id,
        title: "Phase 9 Custom Quote Gig (No Package)",
        event_type: "Brand shoot",
        event_date: noPkgEventDate,
        city: "Karachi",
        hours: 4,
        budget_min: 45000,
        budget_max: 150000,
        bid_deadline: futureDeadline,
        status: "open",
      })
      .select("id")
      .single();
    assert.ifError(noPkgGigErr);
    assert.ok(noPkgGig?.id);
    createdGigIds.push(noPkgGig.id);

    const { data: noPkgBid, error: noPkgBidErr } = await phB.client
      .from("bids")
      .insert({
        gig_id: noPkgGig.id,
        photographer_id: phB.id,
        price: 75000,
        message: "Custom quote without selecting a preset package.",
        package_id: null,
      })
      .select("id")
      .single();
    assert.ifError(noPkgBidErr);
    assert.ok(noPkgBid?.id);

    const { data: noPkgAwardRows, error: noPkgAwardErr } = await admin.rpc(
      "award_gig_bid",
      {
        p_gig_id: noPkgGig.id,
        p_bid_id: noPkgBid.id,
        p_actor_id: clientUser.id,
      }
    );
    assert.ifError(noPkgAwardErr);
    assert.equal(noPkgAwardRows?.length, 1);
    createdBookingIds.push(noPkgAwardRows![0].booking_id);
    assert.equal(noPkgAwardRows![0].price, 75000);
    assert.equal(noPkgAwardRows![0].deposit_amount, 19000);

    // 9. EXPIRY TEST: change a gig's bid_deadline to yesterday, confirm expiry & bid refusal
    const { data: expiringGig, error: expGigErr } = await clientUser.client
      .from("gigs")
      .insert({
        client_id: clientUser.id,
        title: "Phase 9 Expiring Gig",
        event_type: "Portrait session",
        event_date: futureEventDate,
        city: "Lahore",
        hours: 2,
        budget_min: 35000,
        budget_max: 60000,
        bid_deadline: futureDeadline,
        status: "open",
      })
      .select("id")
      .single();
    assert.ifError(expGigErr);
    assert.ok(expiringGig?.id);
    createdGigIds.push(expiringGig.id);

    const yesterdayIso = new Date(
      Date.now() - 24 * 60 * 60 * 1000
    ).toISOString();
    await admin
      .from("gigs")
      .update({ bid_deadline: yesterdayIso })
      .eq("id", expiringGig.id);

    const { error: expiredBidErr } = await phB.client.from("bids").insert({
      gig_id: expiringGig.id,
      photographer_id: phB.id,
      price: 45000,
      message: "Bid after deadline must be refused.",
    });
    assert.ok(expiredBidErr, "Bidding on a gig past bid_deadline must be refused");

    const { data: sweptCount, error: sweepErr } = await phB.client.rpc(
      "expire_overdue_gigs"
    );
    assert.ifError(sweepErr);
    assert.ok((sweptCount ?? 0) >= 1);

    const { data: expiredGigRow } = await admin
      .from("gigs")
      .select("status")
      .eq("id", expiringGig.id)
      .single();
    assert.equal(expiredGigRow?.status, "expired");
  } finally {
    // Cleanup bookings first (so account_deletion_blockers never blocks deleting test users)
    for (const bookingId of createdBookingIds) {
      await admin.from("bookings").delete().eq("id", bookingId);
    }
    for (const gigId of createdGigIds) {
      await admin.from("gigs").delete().eq("id", gigId);
    }
    for (const userId of createdUserIds) {
      await admin.auth.admin.deleteUser(userId);
    }
  }
});
