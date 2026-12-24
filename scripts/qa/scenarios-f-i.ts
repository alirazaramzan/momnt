import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { deleteAccountAndData } from "../../lib/account/delete-account";
import { BOOKING_RULES_CONFIG } from "../../lib/booking/config";
import { sendEmail, sendEmailAndRecordNotification } from "../../lib/email/send";
import { extractEmbeddedJpegFromRaw } from "../../lib/preview-lab/raw-extract";
import { PREVIEW_LAB_BUCKET } from "../../lib/preview-lab/types";
import { partyName } from "../../lib/profiles/display";
import {
  admin,
  createAnonClient,
  createQaUser,
  futureIsoDate,
  makeRawWithoutPreview,
  makeTestJpeg,
  makeTestPng,
  SUPABASE_URL,
  type QaCleanup,
  type QaRunner,
} from "./helpers";
import type { SharedQaContext } from "./scenarios-a-c";

export async function runScenariosFToI(
  runner: QaRunner,
  tracker: QaCleanup,
  ctx: SharedQaContext
): Promise<void> {
  // =========================================================================
  // SCENARIO (f): Gigs, Blind Bidding, gig-references RLS, Expiry, Atomic Award & Race
  // =========================================================================
  await runner.run("f", "Gigs: verified-only bidding, one bid per photographer, blind rival bids, gig-references RLS, deadline/expiry, atomic award & double-award rejection", async () => {
    // Create a 3rd verified photographer who does NOT bid on gig1 (to test gig-references RLS after close/award)
    const phObserver = await createQaUser(tracker, {
      label: "ph-observer",
      role: "photographer",
      fullName: "QA Observer Photographer",
      city: "Karachi",
      verified: true,
    });

    const eventDate = futureIsoDate(60);
    const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    // Client posts an open gig
    const { data: gig, error: gigErr } = await ctx.client.client
      .from("gigs")
      .insert({
        client_id: ctx.client.id,
        title: "QA Mehndi Brief",
        event_type: "Weddings",
        event_date: eventDate,
        city: "Karachi",
        hours: 6,
        budget_min: 80000,
        budget_max: 150000,
        description: "Documentary Mehndi coverage.",
        bid_deadline: futureDeadline,
        status: "open",
      })
      .select("id, status")
      .single();
    assert.ifError(gigErr);
    tracker.gigIds.push(gig!.id);

    // Client uploads a reference image into gig-references/{gig.id}/
    const refPath = `${gig!.id}/ref-moodboard.png`;
    tracker.storageObjects.push({ bucket: "gig-references", path: refPath });
    const { error: refUpErr } = await ctx.client.client.storage
      .from("gig-references")
      .upload(refPath, makeTestPng(), { contentType: "image/png" });
    assert.ifError(refUpErr);

    assert.ifError(
      (
        await ctx.client.client
          .from("gigs")
          .update({ reference_images: [refPath] })
          .eq("id", gig!.id)
      ).error
    );

    // gig-references RLS while OPEN:
    // - Owner can sign/read
    assert.ifError((await ctx.client.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error);
    // - Verified photographers (ph1 and phObserver) CAN read open gig reference
    assert.ifError((await ctx.ph1.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error);
    assert.ifError((await phObserver.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error);
    // - Unverified photographer, other client (agency), and anon CANNOT read
    assert.ok((await ctx.phUnverified.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error, "Unverified photographer must not read gig-references");
    assert.ok((await ctx.agency.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error, "Other client must not read gig-references");
    assert.ok((await createAnonClient().storage.from("gig-references").createSignedUrl(refPath, 60)).error, "Anon must not read gig-references");

    // Unverified photographer cannot bid
    const { error: unvBidErr } = await ctx.phUnverified.client.from("bids").insert({
      gig_id: gig!.id,
      photographer_id: ctx.phUnverified.id,
      price: 90000,
      message: "Unverified bid should fail.",
    });
    assert.ok(unvBidErr, "Unverified photographer must not bid");

    // Verified ph1 & ph2 place bids
    const { data: bid1, error: bid1Err } = await ctx.ph1.client
      .from("bids")
      .insert({
        gig_id: gig!.id,
        photographer_id: ctx.ph1.id,
        price: 100000,
        message: "QA Bid 1 from ph1.",
      })
      .select("id")
      .single();
    assert.ifError(bid1Err);

    // Second bid by ph1 on same gig blocked
    const { error: dupBidErr } = await ctx.ph1.client.from("bids").insert({
      gig_id: gig!.id,
      photographer_id: ctx.ph1.id,
      price: 95000,
      message: "Duplicate bid must fail.",
    });
    assert.ok(dupBidErr, "One bid per photographer per gig must be enforced");

    const { data: bid2, error: bid2Err } = await ctx.ph2.client
      .from("bids")
      .insert({
        gig_id: gig!.id,
        photographer_id: ctx.ph2.id,
        price: 115000,
        message: "QA Bid 2 from ph2.",
      })
      .select("id")
      .single();
    assert.ifError(bid2Err);

    // Blind bidding: rivals cannot see each other's bids
    const { data: ph1Bids } = await ctx.ph1.client.from("bids").select("id").eq("gig_id", gig!.id);
    assert.equal(ph1Bids?.length, 1);
    assert.equal(ph1Bids?.[0]?.id, bid1!.id);

    const { data: ph2Bids } = await ctx.ph2.client.from("bids").select("id").eq("gig_id", gig!.id);
    assert.equal(ph2Bids?.length, 1);
    assert.equal(ph2Bids?.[0]?.id, bid2!.id);

    const { data: ph1SpyBid2 } = await ctx.ph1.client.from("bids").select("id").eq("id", bid2!.id);
    assert.equal(ph1SpyBid2?.length ?? 0, 0, "Rival bid must be invisible by direct ID");

    // Owner sees both bids
    const { data: ownerBids } = await ctx.client.client.from("bids").select("id").eq("gig_id", gig!.id);
    assert.equal(ownerBids?.length, 2);

    // Award bid1 via atomic RPC
    const { data: awardOut, error: awardErr } = await admin.rpc("award_gig_bid", {
      p_gig_id: gig!.id,
      p_bid_id: bid1!.id,
      p_actor_id: ctx.client.id,
    });
    assert.ifError(awardErr);
    assert.equal(awardOut?.length, 1);
    const outcome = awardOut![0];
    tracker.bookingIds.push(outcome.booking_id);
    assert.equal(outcome.winning_photographer_id, ctx.ph1.id);
    assert.deepEqual(outcome.rejected_photographer_ids, [ctx.ph2.id]);
    assert.equal(outcome.price, 100000);
    assert.equal(outcome.deposit_amount, 25000);

    // Verify booking, gig, bids, notifications
    const { data: bk } = await admin
      .from("bookings")
      .select("source_gig_id, status, price, deposit_amount")
      .eq("id", outcome.booking_id)
      .single();
    assert.equal(bk?.source_gig_id, gig!.id);
    assert.equal(bk?.status, "accepted");
    assert.equal(bk?.price, 100000);

    const { data: finalGig } = await admin.from("gigs").select("status").eq("id", gig!.id).single();
    assert.equal(finalGig?.status, "awarded");

    const { data: finalBids } = await admin.from("bids").select("id, status").eq("gig_id", gig!.id);
    const statusMap = new Map((finalBids ?? []).map((b) => [b.id, b.status]));
    assert.equal(statusMap.get(bid1!.id), "awarded");
    assert.equal(statusMap.get(bid2!.id), "rejected");

    const { data: winNotif } = await ctx.ph1.client
      .from("notifications")
      .select("id, type")
      .eq("user_id", ctx.ph1.id)
      .eq("type", "gig_bid_awarded");
    assert.ok((winNotif?.length ?? 0) >= 1, "Winner notification must exist");

    const { data: rejNotif } = await ctx.ph2.client
      .from("notifications")
      .select("id, type")
      .eq("user_id", ctx.ph2.id)
      .eq("type", "gig_bid_rejected");
    assert.ok((rejNotif?.length ?? 0) >= 1, "Rejected bidder notification must exist");

    // Second award attempt fails cleanly
    const { error: secondAwardErr } = await admin.rpc("award_gig_bid", {
      p_gig_id: gig!.id,
      p_bid_id: bid2!.id,
      p_actor_id: ctx.client.id,
    });
    assert.ok(secondAwardErr, "Second award on already awarded gig must fail cleanly");

    // gig-references RLS AFTER AWARD:
    // - Owner can still read
    assert.ifError((await ctx.client.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error);
    // - Verified photographers who BID (ph1 and ph2) can still read
    assert.ifError((await ctx.ph1.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error);
    assert.ifError((await ctx.ph2.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error);
    // - Verified photographer who NEVER BID (phObserver) MUST BE BLOCKED now that gig is no longer open!
    assert.ok(
      (await phObserver.client.storage.from("gig-references").createSignedUrl(refPath, 60)).error,
      "Non-bidding verified photographer must NOT read gig-references of an awarded/closed gig"
    );

    // Expiry test: past-deadline gig refuses bids and expire_overdue_gigs marks it 'expired'
    const { data: expGig, error: expErr } = await ctx.client.client
      .from("gigs")
      .insert({
        client_id: ctx.client.id,
        title: "QA Expiring Gig",
        event_type: "Portraits",
        event_date: futureIsoDate(65),
        city: "Karachi",
        hours: 3,
        budget_min: 30000,
        budget_max: 60000,
        bid_deadline: futureDeadline,
        status: "open",
      })
      .select("id")
      .single();
    assert.ifError(expErr);
    tracker.gigIds.push(expGig!.id);

    await admin
      .from("gigs")
      .update({ bid_deadline: new Date(Date.now() - 3600 * 1000).toISOString() })
      .eq("id", expGig!.id);

    const { error: lateBidErr } = await ctx.ph2.client.from("bids").insert({
      gig_id: expGig!.id,
      photographer_id: ctx.ph2.id,
      price: 45000,
      message: "Late bid after deadline must fail.",
    });
    assert.ok(lateBidErr, "Bid after bid_deadline must be refused");

    const { data: expiredCount, error: sweepErr } = await ctx.ph2.client.rpc("expire_overdue_gigs");
    assert.ifError(sweepErr);
    assert.ok((expiredCount ?? 0) >= 1);

    const { data: expGigAfter } = await admin.from("gigs").select("status").eq("id", expGig!.id).single();
    assert.equal(expGigAfter?.status, "expired");
  });

  await runner.run("f", "Simultaneous award_gig_bid race across two gigs on same photographer & event date allows only one", async () => {
    const clashDate = futureIsoDate(70);
    const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const [gA, gB] = await Promise.all([
      ctx.client.client
        .from("gigs")
        .insert({
          client_id: ctx.client.id,
          title: "QA Race Gig A",
          event_type: "Weddings",
          event_date: clashDate,
          city: "Karachi",
          hours: 5,
          budget_min: 70000,
          budget_max: 120000,
          bid_deadline: futureDeadline,
          status: "open",
        })
        .select("id")
        .single(),
      ctx.agency.client
        .from("gigs")
        .insert({
          client_id: ctx.agency.id,
          title: "QA Race Gig B",
          event_type: "Corporate",
          event_date: clashDate,
          city: "Karachi",
          hours: 5,
          budget_min: 70000,
          budget_max: 120000,
          bid_deadline: futureDeadline,
          status: "open",
        })
        .select("id")
        .single(),
    ]);
    assert.ifError(gA.error);
    assert.ifError(gB.error);
    tracker.gigIds.push(gA.data!.id, gB.data!.id);

    const [bA, bB] = await Promise.all([
      ctx.ph2.client
        .from("bids")
        .insert({ gig_id: gA.data!.id, photographer_id: ctx.ph2.id, price: 85000, message: "Race bid A" })
        .select("id")
        .single(),
      ctx.ph2.client
        .from("bids")
        .insert({ gig_id: gB.data!.id, photographer_id: ctx.ph2.id, price: 90000, message: "Race bid B" })
        .select("id")
        .single(),
    ]);
    assert.ifError(bA.error);
    assert.ifError(bB.error);

    const [awA, awB] = await Promise.all([
      admin.rpc("award_gig_bid", { p_gig_id: gA.data!.id, p_bid_id: bA.data!.id, p_actor_id: ctx.client.id }),
      admin.rpc("award_gig_bid", { p_gig_id: gB.data!.id, p_bid_id: bB.data!.id, p_actor_id: ctx.agency.id }),
    ]);

    const okList = [awA, awB].filter((r) => !r.error && (r.data?.length ?? 0) === 1);
    const errList = [awA, awB].filter((r) => Boolean(r.error));
    assert.equal(okList.length, 1, "Exactly one simultaneous gig award on same photographer & date must succeed");
    assert.equal(errList.length, 1, "Second simultaneous gig award on same photographer & date must fail cleanly");
    tracker.bookingIds.push(okList[0].data![0].booking_id);
  });

  // =========================================================================
  // SCENARIO (g): Notifications & Email
  // =========================================================================
  await runner.run("g", "Notifications: rows created, only read_at updatable, email failure never breaks action, dev console fallback works without RESEND_API_KEY", async () => {
    const prevKey = process.env.RESEND_API_KEY;
    try {
      // 1. Dev-mode fallback with no RESEND_API_KEY
      delete process.env.RESEND_API_KEY;
      const devRes = await sendEmailAndRecordNotification({
        userId: ctx.client.id,
        to: ctx.client.email,
        type: "qa_test_notification",
        subject: "QA Dev Mode Test",
        html: "<p>QA test email body</p>",
        text: "QA test email body",
        payload: { title: "QA Test", message: "Checking read_at immutability" },
      });
      assert.equal(devRes.notification.ok, true, "Notification row must be created");
      assert.equal(devRes.email.ok, true, "Dev-mode email must succeed without RESEND_API_KEY");
      if (devRes.email.ok) {
        assert.equal(devRes.email.mode, "dev");
      }

      const notifId = devRes.notification.ok ? devRes.notification.id : "";
      assert.ok(notifId);

      // Owner can read; other user cannot read
      const { data: ownRead } = await ctx.client.client
        .from("notifications")
        .select("id, read_at")
        .eq("id", notifId);
      assert.equal(ownRead?.length, 1);

      const { data: otherRead } = await ctx.ph1.client
        .from("notifications")
        .select("id")
        .eq("id", notifId);
      assert.equal(otherRead?.length ?? 0, 0, "Other user must not read client's notification");

      // Owner CAN update read_at
      const { error: readAtErr } = await ctx.client.client
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", notifId);
      assert.ifError(readAtErr);

      // Owner CANNOT update type or payload (column-level grant restricts to read_at only)
      const { error: tamperTypeErr } = await ctx.client.client
        .from("notifications")
        .update({ type: "tampered_type" })
        .eq("id", notifId);
      assert.ok(tamperTypeErr, "Authenticated user must NOT be able to update notifications.type");

      const { error: tamperPayloadErr } = await ctx.client.client
        .from("notifications")
        .update({ payload: { hacked: true } })
        .eq("id", notifId);
      assert.ok(tamperPayloadErr, "Authenticated user must NOT be able to update notifications.payload");

      // 2. Email failure (invalid recipient / failing provider) returns { ok: false } and NEVER throws
      const noRecipient = await sendEmail({
        to: "   ",
        subject: "Should fail gracefully",
        html: "<p>noop</p>",
      });
      assert.equal(noRecipient.ok, false, "Empty recipient must fail gracefully without throwing");

      // Simulate broken API key: notification row STILL created even if Resend rejects key
      process.env.RESEND_API_KEY = "re_invalid_qa_key_for_failure_test";
      const failRes = await sendEmailAndRecordNotification({
        userId: ctx.client.id,
        to: ctx.client.email,
        type: "qa_email_fail_isolation",
        subject: "QA Fail Isolation",
        html: "<p>Should not throw</p>",
        payload: { title: "Isolation check" },
      });
      assert.equal(failRes.notification.ok, true, "Notification insert must succeed even when email fails");
      assert.equal(failRes.email.ok, false, "Invalid Resend key must return { ok: false } without throwing");
    } finally {
      if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
      else delete process.env.RESEND_API_KEY;
    }
  });

  // =========================================================================
  // SCENARIO (h): Account Deletion
  // =========================================================================
  await runner.run("h", "Account deletion is blocked with active bookings, succeeds once finished, and preserves counterparty history as 'Deleted user'", async () => {
    const leavingClient = await createQaUser(tracker, {
      label: "leaving-client",
      role: "client",
      fullName: "Leaving Client",
      city: "Karachi",
    });

    const { data: pkg } = await ctx.ph1.client
      .from("packages")
      .select("id")
      .eq("photographer_id", ctx.ph1.id)
      .limit(1)
      .single();
    assert.ok(pkg?.id);

    const delDate = futureIsoDate(75);
    const { data: bk, error: bkErr } = await leavingClient.client
      .from("bookings")
      .insert({
        client_id: leavingClient.id,
        photographer_id: ctx.ph1.id,
        package_id: pkg!.id,
        event_type: "Portraits",
        event_date: delDate,
        location: "Karachi",
        status: "requested",
      })
      .select("id")
      .single();
    assert.ifError(bkErr);
    tracker.bookingIds.push(bk!.id);

    // 1. Blocked while booking is active ('requested')
    const blocked = await deleteAccountAndData(admin, leavingClient.id);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.reason, "blocked");
    }

    // 2. Finish booking (cancel it) -> deletion now succeeds
    assert.ifError(
      (
        await leavingClient.client
          .from("bookings")
          .update({
            status: "cancelled",
            cancellation_reason: "Change of plans",
          })
          .eq("id", bk!.id)
      ).error
    );

    const deleted = await deleteAccountAndData(admin, leavingClient.id);
    assert.equal(deleted.ok, true, `Expected deletion to succeed, got ${JSON.stringify(deleted)}`);

    // 3. Counterparty (ph1) still sees the finished booking with client_id = null ("Deleted user")
    const { data: phHistory, error: histErr } = await ctx.ph1.client
      .from("bookings")
      .select("id, client_id, status")
      .eq("id", bk!.id)
      .single();
    assert.ifError(histErr);
    assert.equal(phHistory!.id, bk!.id);
    assert.equal(phHistory!.client_id, null);
    assert.equal(partyName(phHistory!.client_id, null), "Deleted user");
  });

  // =========================================================================
  // SCENARIO (i): Preview Lab
  // =========================================================================
  await runner.run("i", "Preview-lab: JPEG-only upload to own folder succeeds, other folder/non-JPEG/client fail, RAW without embedded preview falls back gracefully", async () => {
    const jpeg = makeTestJpeg(2048);
    const ownPath = `${ctx.ph1.id}/qa-preview-${Date.now()}.jpg`;
    tracker.storageObjects.push({ bucket: PREVIEW_LAB_BUCKET, path: ownPath });

    // 1. Photographer uploads JPEG to own folder via signed upload URL -> succeeds
    const { data: signed, error: signErr } = await ctx.ph1.client.storage
      .from(PREVIEW_LAB_BUCKET)
      .createSignedUploadUrl(ownPath, { upsert: true });
    assert.ifError(signErr);
    assert.ok(signed?.signedUrl);

    const fd = new FormData();
    fd.append("cacheControl", "3600");
    fd.append("", new Blob([jpeg], { type: "image/jpeg" }), "preview.jpg");
    const putRes = await fetch(signed!.signedUrl, {
      method: "PUT",
      headers: { "x-upsert": "true" },
      body: fd,
    });
    assert.equal(putRes.ok, true, `Signed JPEG PUT failed with status ${putRes.status}`);

    // Private bucket: unauthenticated public URL fails
    const pubRes = await fetch(
      `${SUPABASE_URL}/storage/v1/object/public/${PREVIEW_LAB_BUCKET}/${ownPath}`
    );
    assert.equal(pubRes.ok, false, "preview-lab bucket must remain private");

    // 2. Other photographer's folder fails
    const { error: otherFolderErr } = await ctx.ph1.client.storage
      .from(PREVIEW_LAB_BUCKET)
      .createSignedUploadUrl(`${ctx.ph2.id}/intrude.jpg`, { upsert: true });
    assert.ok(otherFolderErr, "Upload to another photographer's preview-lab folder must fail");

    // 3. Non-JPEG MIME (PNG and text) fails
    const { error: pngErr } = await ctx.ph1.client.storage
      .from(PREVIEW_LAB_BUCKET)
      .upload(`${ctx.ph1.id}/not-jpeg.png`, makeTestPng(), { contentType: "image/png" });
    assert.ok(pngErr, "PNG upload to JPEG-only preview-lab bucket must fail");

    const { error: txtErr } = await ctx.ph1.client.storage
      .from(PREVIEW_LAB_BUCKET)
      .upload(`${ctx.ph1.id}/notes.txt`, new TextEncoder().encode("hello"), { contentType: "text/plain" });
    assert.ok(txtErr, "text/plain upload to preview-lab bucket must fail");

    // 4. Client role cannot upload to preview-lab even in own folder
    const { error: clientErr } = await ctx.client.client.storage
      .from(PREVIEW_LAB_BUCKET)
      .createSignedUploadUrl(`${ctx.client.id}/client.jpg`, { upsert: true });
    assert.ok(clientErr, "Client role must not upload to preview-lab");

    // 5. RAW without embedded preview falls back gracefully (returns null without throwing)
    const rawNoPreview = makeRawWithoutPreview();
    const extracted = await extractEmbeddedJpegFromRaw(rawNoPreview);
    assert.equal(
      extracted,
      null,
      "RAW without embedded JPEG preview must return null gracefully without throwing"
    );
  });

  // =========================================================================
  // STEP 5 SECURITY & CONFIG INVARIANTS
  // =========================================================================
  await runner.run("sec", "No client bundle imports service-role admin client; all server action files validate with zod; booking rules come from single config", async () => {
    assert.ok(BOOKING_RULES_CONFIG.rules.length >= 4);
    assert.ok(BOOKING_RULES_CONFIG.shortSummary.length > 20);

    const adminFile = fs.readFileSync(path.join(process.cwd(), "lib", "supabase", "admin.ts"), "utf8");
    assert.ok(
      adminFile.includes('import "server-only"'),
      "lib/supabase/admin.ts must import server-only"
    );

    const walk = (dir: string, out: string[] = []): string[] => {
      if (!fs.existsSync(dir)) return out;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    const allSourceFiles = [
      ...walk(path.join(process.cwd(), "app")),
      ...walk(path.join(process.cwd(), "components")),
      ...walk(path.join(process.cwd(), "lib")),
    ];

    for (const file of allSourceFiles) {
      const content = fs.readFileSync(file, "utf8");
      const trimmed = content.trimStart();
      if (trimmed.startsWith('"use client"') || trimmed.startsWith("'use client'")) {
        assert.equal(
          content.includes("supabase/admin"),
          false,
          `Client component ${file} must never import supabase/admin`
        );
      }
      if (trimmed.startsWith('"use server"') || trimmed.startsWith("'use server'")) {
        const hasZodOrValidator =
          content.includes('from "zod"') ||
          content.includes("from '@/lib/validators/") ||
          content.includes('from "@/lib/validators/');
        assert.equal(
          hasZodOrValidator,
          true,
          `Server action file ${file} must validate inputs with Zod`
        );
      }
    }
  });
}
