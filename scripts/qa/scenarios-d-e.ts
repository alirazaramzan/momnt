import assert from "node:assert/strict";
import { calculateDepositAmount } from "../../lib/booking/config";
import {
  admin,
  createAnonClient,
  createQaUser,
  futureIsoDate,
  makeTestPng,
  SUPABASE_URL,
  type QaCleanup,
  type QaRunner,
} from "./helpers";
import type { SharedQaContext } from "./scenarios-a-c";

export async function runScenariosDToE(
  runner: QaRunner,
  tracker: QaCleanup,
  ctx: SharedQaContext
): Promise<void> {
  // =========================================================================
  // SCENARIO (d): Booking Lifecycle, Server Pricing, Concurrency & Counter-Proposal
  // =========================================================================
  const { data: pkgStandard, error: pkgStdErr } = await ctx.ph1.client
    .from("packages")
    .insert({
      photographer_id: ctx.ph1.id,
      name: "QA Booking Package A",
      price: 120000,
      hours: 6,
      num_photographers: 2,
      edited_photos: 250,
      delivery_days: 14,
    })
    .select("id, price, hours")
    .single();
  assert.ifError(pkgStdErr);

  const { data: pkgPremium, error: pkgPremErr } = await ctx.ph1.client
    .from("packages")
    .insert({
      photographer_id: ctx.ph1.id,
      name: "QA Booking Package B",
      price: 200000,
      hours: 10,
      num_photographers: 3,
      edited_photos: 450,
      delivery_days: 21,
    })
    .select("id, price, hours")
    .single();
  assert.ifError(pkgPremErr);

  const { data: unvPkg, error: unvPkgErr } = await ctx.phUnverified.client
    .from("packages")
    .insert({
      photographer_id: ctx.phUnverified.id,
      name: "Unverified Booking Pkg",
      price: 50000,
      hours: 4,
      num_photographers: 1,
      edited_photos: 80,
      delivery_days: 7,
    })
    .select("id")
    .single();
  assert.ifError(unvPkgErr);

  await runner.run("d", "Price and 25% deposit are derived on the server (tampered client values ignored)", async () => {
    const eventDate = futureIsoDate(40);
    const { data: bk, error } = await ctx.client.client
      .from("bookings")
      .insert({
        client_id: ctx.client.id,
        photographer_id: ctx.ph1.id,
        package_id: pkgStandard!.id,
        event_type: "Mehndi",
        event_date: eventDate,
        start_time: "18:00:00",
        location: "Clifton, Karachi",
        guests: 200,
        price: 1, // tampered client value
        deposit_amount: 1, // tampered client value
        status: "requested",
      })
      .select("id, price, deposit_amount, duration_hours, status")
      .single();
    assert.ifError(error);
    tracker.bookingIds.push(bk!.id);

    assert.equal(bk!.price, 120000, "Server must overwrite tampered price with package price");
    assert.equal(
      bk!.deposit_amount,
      calculateDepositAmount(120000),
      "Server must compute 25% rounded deposit"
    );
    assert.equal(bk!.duration_hours, 6, "Server must fill default duration_hours from package");

    // Cancelling without a reason must fail at DB level
    const { error: missingReasonErr } = await ctx.client.client
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", bk!.id);
    assert.ok(
      missingReasonErr,
      "Cancelling without cancellation_reason must be rejected by DB trigger"
    );

    // Clean up by cancelling as client with a valid reason
    const { error: cancelErr } = await ctx.client.client
      .from("bookings")
      .update({
        status: "cancelled",
        cancellation_reason: "Change of plans",
      })
      .eq("id", bk!.id);
    assert.ifError(cancelErr);

    // Verify stamped audit fields & strict post-cancellation immutability
    const { data: cancelledRow } = await ctx.client.client
      .from("bookings")
      .select("cancellation_reason, cancelled_by, cancelled_at")
      .eq("id", bk!.id)
      .single();
    assert.equal(cancelledRow?.cancellation_reason, "Change of plans");
    assert.equal(cancelledRow?.cancelled_by, ctx.client.id);
    assert.ok(cancelledRow?.cancelled_at, "cancelled_at must be stamped");

    const { error: mutateReasonErr } = await ctx.client.client
      .from("bookings")
      .update({ cancellation_reason: "Tampered reason" })
      .eq("id", bk!.id);
    assert.ok(
      mutateReasonErr,
      "cancellation_reason must be immutable after cancellation"
    );
  });

  await runner.run("d", "Unverified photographer and unavailable calendar dates are rejected", async () => {
    const openDate = futureIsoDate(42);
    const { error: unvErr } = await ctx.client.client.from("bookings").insert({
      client_id: ctx.client.id,
      photographer_id: ctx.phUnverified.id,
      package_id: unvPkg!.id,
      event_type: "Portraits",
      event_date: openDate,
      location: "Karachi",
      status: "requested",
    });
    assert.ok(unvErr, "Booking with unverified photographer must be rejected");

    // Mark date unavailable on ph1's calendar
    const blockedDate = futureIsoDate(43);
    const { error: availErr } = await ctx.ph1.client.from("availability").upsert(
      { photographer_id: ctx.ph1.id, date: blockedDate, status: "unavailable" },
      { onConflict: "photographer_id,date" }
    );
    assert.ifError(availErr);

    const { error: blockedErr } = await ctx.client.client.from("bookings").insert({
      client_id: ctx.client.id,
      photographer_id: ctx.ph1.id,
      package_id: pkgStandard!.id,
      event_type: "Barat",
      event_date: blockedDate,
      location: "Karachi",
      status: "requested",
    });
    assert.ok(blockedErr, "Booking on unavailable date must be rejected");
  });

  await runner.run("d", "Double-booking blocked + simultaneous accept race resolves cleanly + calendar sync", async () => {
    const raceDate = futureIsoDate(45);

    // Two clients request the same photographer on the same date
    const [req1, req2] = await Promise.all([
      ctx.client.client
        .from("bookings")
        .insert({
          client_id: ctx.client.id,
          photographer_id: ctx.ph1.id,
          package_id: pkgStandard!.id,
          event_type: "Mehndi",
          event_date: raceDate,
          location: "Clifton, Karachi",
          status: "requested",
        })
        .select("id")
        .single(),
      ctx.agency.client
        .from("bookings")
        .insert({
          client_id: ctx.agency.id,
          photographer_id: ctx.ph1.id,
          package_id: pkgStandard!.id,
          event_type: "Corporate",
          event_date: raceDate,
          location: "DHA, Karachi",
          status: "requested",
        })
        .select("id")
        .single(),
    ]);
    assert.ifError(req1.error);
    assert.ifError(req2.error);
    tracker.bookingIds.push(req1.data!.id, req2.data!.id);

    // Simultaneous accept race on the exact same (photographer_id, event_date)
    const [acc1, acc2] = await Promise.all([
      ctx.ph1.client
        .from("bookings")
        .update({ status: "accepted" })
        .eq("id", req1.data!.id)
        .select("id, status"),
      ctx.ph1.client
        .from("bookings")
        .update({ status: "accepted" })
        .eq("id", req2.data!.id)
        .select("id, status"),
    ]);

    const successes = [acc1, acc2].filter((r) => !r.error);
    const failures = [acc1, acc2].filter((r) => Boolean(r.error));
    assert.equal(successes.length, 1, "Exactly one simultaneous accept must succeed");
    assert.equal(failures.length, 1, "Exactly one simultaneous accept must fail");

    const winnerId = successes[0].data![0].id;
    const loserId = winnerId === req1.data!.id ? req2.data!.id : req1.data!.id;

    // Calendar flipped to 'booked'
    const { data: availBooked } = await ctx.ph1.client
      .from("availability")
      .select("status")
      .eq("photographer_id", ctx.ph1.id)
      .eq("date", raceDate)
      .single();
    assert.equal(availBooked?.status, "booked", "Accept must flip calendar date to booked");

    // Photographer cannot manually overwrite a booked date while active booking exists
    const { error: overwriteErr } = await ctx.ph1.client
      .from("availability")
      .update({ status: "available" })
      .eq("photographer_id", ctx.ph1.id)
      .eq("date", raceDate);
    assert.ok(overwriteErr, "Booked calendar day must be protected while booking is active");

    // Subsequent accept of loser is still blocked
    const { error: secondAcceptErr } = await ctx.ph1.client
      .from("bookings")
      .update({ status: "accepted" })
      .eq("id", loserId);
    assert.ok(secondAcceptErr, "Second accept on booked date must fail");

    // Cancel winner -> calendar flips back to 'available'
    const { error: cancelWinnerErr } = await ctx.ph1.client
      .from("bookings")
      .update({
        status: "cancelled",
        cancellation_reason: "Date or location changed",
      })
      .eq("id", winnerId);
    assert.ifError(cancelWinnerErr);

    const { data: availFreed } = await ctx.ph1.client
      .from("availability")
      .select("status")
      .eq("photographer_id", ctx.ph1.id)
      .eq("date", raceDate)
      .single();
    assert.equal(availFreed?.status, "available", "Cancel must release calendar date back to available");
  });

  await runner.run("d", "Every valid status transition passes and every invalid skip or wrong actor is refused", async () => {
    const flowDate = futureIsoDate(48);
    const { data: bk, error: createErr } = await ctx.client.client
      .from("bookings")
      .insert({
        client_id: ctx.client.id,
        photographer_id: ctx.ph1.id,
        package_id: pkgStandard!.id,
        event_type: "Walima",
        event_date: flowDate,
        location: "Karachi",
        status: "requested",
      })
      .select("id")
      .single();
    assert.ifError(createErr);
    tracker.bookingIds.push(bk!.id);

    // Invalid skips & wrong actors from 'requested'
    assert.ok((await ctx.client.client.from("bookings").update({ status: "accepted" }).eq("id", bk!.id)).error, "Client cannot accept");
    assert.ok((await ctx.client.client.from("bookings").update({ status: "deposit_paid" }).eq("id", bk!.id)).error, "Cannot skip requested->deposit_paid");
    assert.ok((await ctx.ph1.client.from("bookings").update({ status: "completed" }).eq("id", bk!.id)).error, "Cannot skip requested->completed");
    assert.ok((await ctx.ph1.client.from("bookings").update({ status: "cancelled" }).eq("id", bk!.id)).error, "Photographer cannot cancel requested (must reject)");

    // Valid: requested -> accepted (photographer)
    assert.ifError((await ctx.ph1.client.from("bookings").update({ status: "accepted" }).eq("id", bk!.id)).error);

    // Invalid from 'accepted'
    assert.ok((await ctx.ph1.client.from("bookings").update({ status: "deposit_paid" }).eq("id", bk!.id)).error, "Photographer cannot mark deposit_paid");
    assert.ok((await ctx.ph1.client.from("bookings").update({ status: "shoot_done" }).eq("id", bk!.id)).error, "Cannot skip accepted->shoot_done");

    // Valid: accepted -> deposit_paid (client)
    assert.ifError((await ctx.client.client.from("bookings").update({ status: "deposit_paid" }).eq("id", bk!.id)).error);

    // Invalid from 'deposit_paid'
    assert.ok((await ctx.client.client.from("bookings").update({ status: "shoot_done" }).eq("id", bk!.id)).error, "Client cannot mark shoot_done");
    assert.ok((await ctx.ph1.client.from("bookings").update({ status: "delivered" }).eq("id", bk!.id)).error, "Cannot skip deposit_paid->delivered");

    // Valid: deposit_paid -> shoot_done (photographer)
    assert.ifError((await ctx.ph1.client.from("bookings").update({ status: "shoot_done" }).eq("id", bk!.id)).error);

    // Invalid from 'shoot_done'
    assert.ok((await ctx.client.client.from("bookings").update({ status: "delivered" }).eq("id", bk!.id)).error, "Client cannot mark delivered");
    assert.ok((await ctx.client.client.from("bookings").update({ status: "cancelled" }).eq("id", bk!.id)).error, "Cannot cancel after shoot_done");

    // Valid: shoot_done -> delivered (photographer)
    assert.ifError((await ctx.ph1.client.from("bookings").update({ status: "delivered" }).eq("id", bk!.id)).error);

    // Invalid from 'delivered'
    assert.ok((await ctx.ph1.client.from("bookings").update({ status: "completed" }).eq("id", bk!.id)).error, "Photographer cannot mark completed");

    // Valid: delivered -> completed (client)
    assert.ifError((await ctx.client.client.from("bookings").update({ status: "completed" }).eq("id", bk!.id)).error);

    // Terminal state 'completed' refuses further transitions
    assert.ok((await ctx.client.client.from("bookings").update({ status: "cancelled" }).eq("id", bk!.id)).error, "Cannot transition out of completed");

    // Branch: requested -> rejected (photographer) + terminal check
    const rejDate = futureIsoDate(49);
    const { data: rejBk, error: rejCreateErr } = await ctx.client.client
      .from("bookings")
      .insert({
        client_id: ctx.client.id,
        photographer_id: ctx.ph1.id,
        package_id: pkgStandard!.id,
        event_type: "Nikah",
        event_date: rejDate,
        location: "Karachi",
        status: "requested",
      })
      .select("id")
      .single();
    assert.ifError(rejCreateErr);
    tracker.bookingIds.push(rejBk!.id);

    assert.ifError((await ctx.ph1.client.from("bookings").update({ status: "rejected" }).eq("id", rejBk!.id)).error);
    assert.ok((await ctx.ph1.client.from("bookings").update({ status: "accepted" }).eq("id", rejBk!.id)).error, "Cannot reopen rejected booking");

    // Branch: deposit_paid -> cancelled (client) releases calendar
    const depCancelDate = futureIsoDate(50);
    const { data: dcBk, error: dcErr } = await ctx.client.client
      .from("bookings")
      .insert({
        client_id: ctx.client.id,
        photographer_id: ctx.ph1.id,
        package_id: pkgStandard!.id,
        event_type: "Portraits",
        event_date: depCancelDate,
        location: "Karachi",
        status: "requested",
      })
      .select("id")
      .single();
    assert.ifError(dcErr);
    tracker.bookingIds.push(dcBk!.id);
    assert.ifError((await ctx.ph1.client.from("bookings").update({ status: "accepted" }).eq("id", dcBk!.id)).error);
    assert.ifError((await ctx.client.client.from("bookings").update({ status: "deposit_paid" }).eq("id", dcBk!.id)).error);
    assert.ifError(
      (
        await ctx.client.client
          .from("bookings")
          .update({
            status: "cancelled",
            cancellation_reason: "Budget issue",
          })
          .eq("id", dcBk!.id)
      ).error
    );

    const { data: freedAfterDepCancel } = await ctx.ph1.client
      .from("availability")
      .select("status")
      .eq("photographer_id", ctx.ph1.id)
      .eq("date", depCancelDate)
      .single();
    assert.equal(freedAfterDepCancel?.status, "available");
  });

  await runner.run("d", "Counter-proposal flow recalculates server price/deposit and blocks client tampering on price, client_id, photographer_id", async () => {
    const initialDate = futureIsoDate(52);
    const proposedDate = futureIsoDate(54);

    const { data: bk, error: createErr } = await ctx.client.client
      .from("bookings")
      .insert({
        client_id: ctx.client.id,
        photographer_id: ctx.ph1.id,
        package_id: pkgStandard!.id,
        event_type: "Barat",
        event_date: initialDate,
        location: "Karachi",
        status: "requested",
      })
      .select("id, price, deposit_amount")
      .single();
    assert.ifError(createErr);
    tracker.bookingIds.push(bk!.id);
    assert.equal(bk!.price, 120000);

    // Client cannot tamper with price, client_id, or photographer_id
    assert.ok(
      (await ctx.client.client.from("bookings").update({ price: 1000 }).eq("id", bk!.id)).error,
      "Client must not edit price"
    );
    assert.ok(
      (await ctx.client.client.from("bookings").update({ client_id: ctx.agency.id }).eq("id", bk!.id)).error,
      "Client must not edit client_id"
    );
    assert.ok(
      (await ctx.client.client.from("bookings").update({ photographer_id: ctx.ph2.id }).eq("id", bk!.id)).error,
      "Client must not edit photographer_id"
    );

    // Photographer sends counter-proposal (new date + premium package)
    const { error: propErr } = await ctx.ph1.client
      .from("bookings")
      .update({
        proposed_date: proposedDate,
        proposed_package_id: pkgPremium!.id,
        proposal_note: "Available two days later with full team.",
      })
      .eq("id", bk!.id);
    assert.ifError(propErr);

    // Client attempting to tamper with price EVEN during counter-proposal acceptance must fail
    const { error: tamperPropErr } = await ctx.client.client
      .from("bookings")
      .update({
        event_date: proposedDate,
        package_id: pkgPremium!.id,
        price: 5000,
      })
      .eq("id", bk!.id);
    assert.ok(tamperPropErr, "Client tampering with price during counter-proposal accept must fail");

    // Client accepts counter-proposal cleanly
    const { data: acceptedProp, error: accPropErr } = await ctx.client.client
      .from("bookings")
      .update({
        event_date: proposedDate,
        package_id: pkgPremium!.id,
        proposed_date: null,
        proposed_package_id: null,
        proposal_note: null,
      })
      .eq("id", bk!.id)
      .select("event_date, package_id, price, deposit_amount, duration_hours, proposed_date, proposed_package_id")
      .single();
    assert.ifError(accPropErr);
    assert.equal(acceptedProp!.event_date, proposedDate);
    assert.equal(acceptedProp!.package_id, pkgPremium!.id);
    assert.equal(acceptedProp!.price, 200000);
    assert.equal(acceptedProp!.deposit_amount, calculateDepositAmount(200000));
    assert.equal(acceptedProp!.duration_hours, 10);
    assert.equal(acceptedProp!.proposed_date, null);
    assert.equal(acceptedProp!.proposed_package_id, null);

    // Cancel to keep calendar clean
    await ctx.client.client
      .from("bookings")
      .update({
        status: "cancelled",
        cancellation_reason: "Change of plans",
      })
      .eq("id", bk!.id);
  });

  // =========================================================================
  // SCENARIO (e): Verification & Admin Review
  // =========================================================================
  await runner.run("e", "Verification: duplicate open request blocked, CNIC private, non-admin blocked, applicant fields immutable, admin decisions sync status & stamp reviewer", async () => {
    const applicant = await createQaUser(tracker, {
      label: "verif-applicant",
      role: "photographer",
      fullName: "QA Applicant",
      city: "Lahore",
      verified: false,
    });

    const cnicPng = makeTestPng();
    const frontPath = `${applicant.id}/cnic-front-${Date.now()}.png`;
    const backPath = `${applicant.id}/cnic-back-${Date.now()}.png`;
    tracker.storageObjects.push(
      { bucket: "verification-docs", path: frontPath },
      { bucket: "verification-docs", path: backPath }
    );

    // Applicant uploads CNIC front & back to own folder
    assert.ifError(
      (
        await applicant.client.storage
          .from("verification-docs")
          .upload(frontPath, cnicPng, { contentType: "image/png" })
      ).error
    );
    assert.ifError(
      (
        await applicant.client.storage
          .from("verification-docs")
          .upload(backPath, cnicPng, { contentType: "image/png" })
      ).error
    );

    // CNIC privacy checks:
    // 1) Public URL fails (bucket is private)
    const pubRes = await fetch(
      `${SUPABASE_URL}/storage/v1/object/public/verification-docs/${frontPath}`
    );
    assert.equal(pubRes.ok, false, "CNIC must not be publicly readable via anon URL");

    // 2) Anonymous client cannot create signed URL or download
    const anon = createAnonClient();
    const { error: anonSignErr } = await anon.storage
      .from("verification-docs")
      .createSignedUrl(frontPath, 60);
    assert.ok(anonSignErr, "Anonymous user must not sign CNIC URL");

    // 3) Other users (client & ph1) cannot read or sign CNIC
    const { error: clientSignErr } = await ctx.client.client.storage
      .from("verification-docs")
      .createSignedUrl(frontPath, 60);
    assert.ok(clientSignErr, "Other client must not read applicant CNIC");

    const { error: otherPhSignErr } = await ctx.ph1.client.storage
      .from("verification-docs")
      .createSignedUrl(frontPath, 60);
    assert.ok(otherPhSignErr, "Other photographer must not read applicant CNIC");

    // 4) Owner and Admin CAN generate signed URL and fetch it
    const { data: adminSigned, error: adminSignErr } = await ctx.adminUser.client.storage
      .from("verification-docs")
      .createSignedUrl(frontPath, 120);
    assert.ifError(adminSignErr);
    assert.ok(adminSigned?.signedUrl);
    const adminFetch = await fetch(adminSigned!.signedUrl);
    assert.equal(adminFetch.ok, true, "Admin signed CNIC URL must be fetchable");

    // Applicant submits verification_requests row
    const { data: req1, error: req1Err } = await applicant.client
      .from("verification_requests")
      .insert({
        user_id: applicant.id,
        role_requested: "photographer",
        cnic_front_path: frontPath,
        cnic_back_path: backPath,
        status: "pending",
        submitted_details: { phone: "0300 5551234", years_experience: 4 },
      })
      .select("id, status")
      .single();
    assert.ifError(req1Err);
    assert.equal(req1!.status, "pending");

    // Duplicate open request blocked
    const { error: dupReqErr } = await applicant.client
      .from("verification_requests")
      .insert({
        user_id: applicant.id,
        role_requested: "photographer",
        cnic_front_path: frontPath,
        cnic_back_path: backPath,
        status: "pending",
      });
    assert.ok(dupReqErr, "Duplicate open verification request must be blocked");

    // Non-admins (applicant & client) cannot decide/update verification_requests
    const { data: selfDecide } = await applicant.client
      .from("verification_requests")
      .update({ status: "verified", decision: "approved" })
      .eq("id", req1!.id)
      .select("id");
    assert.equal(selfDecide?.length ?? 0, 0, "Applicant must not approve own verification");

    const { data: clientDecide } = await ctx.client.client
      .from("verification_requests")
      .update({ status: "verified", decision: "approved" })
      .eq("id", req1!.id)
      .select("id");
    assert.equal(clientDecide?.length ?? 0, 0, "Client must not decide verification");

    // Applicant fields are immutable even for admin during review
    const { error: tamperApplicantFieldErr } = await ctx.adminUser.client
      .from("verification_requests")
      .update({ cnic_front_path: `${applicant.id}/tampered.png` })
      .eq("id", req1!.id);
    assert.ok(tamperApplicantFieldErr, "cnic_front_path must be immutable during admin review");

    const { error: tamperDetailsErr } = await ctx.adminUser.client
      .from("verification_requests")
      .update({ submitted_details: { phone: "0000" } })
      .eq("id", req1!.id);
    assert.ok(tamperDetailsErr, "submitted_details must be immutable during admin review");

    // Admin requests more info (status -> rejected, decision -> more_info_requested)
    const { data: moreInfoRow, error: moreInfoErr } = await ctx.adminUser.client
      .from("verification_requests")
      .update({
        status: "rejected",
        decision: "more_info_requested",
        admin_note: "Please upload a clearer CNIC back scan.",
      })
      .eq("id", req1!.id)
      .select("status, decision, reviewed_by, reviewed_at")
      .single();
    assert.ifError(moreInfoErr);
    assert.equal(moreInfoRow!.status, "rejected");
    assert.equal(moreInfoRow!.decision, "more_info_requested");
    assert.equal(moreInfoRow!.reviewed_by, ctx.adminUser.id);
    assert.ok(moreInfoRow!.reviewed_at);

    // photographer_profiles synced to 'rejected'
    const { data: phAfterMoreInfo } = await admin
      .from("photographer_profiles")
      .select("verification_status")
      .eq("profile_id", applicant.id)
      .single();
    assert.equal(phAfterMoreInfo?.verification_status, "rejected");

    // Applicant can now resubmit (syncs profile back to 'pending')
    const { data: req2, error: req2Err } = await applicant.client
      .from("verification_requests")
      .insert({
        user_id: applicant.id,
        role_requested: "photographer",
        cnic_front_path: frontPath,
        cnic_back_path: backPath,
        status: "pending",
        submitted_details: { phone: "0300 5551234", years_experience: 4 },
      })
      .select("id")
      .single();
    assert.ifError(req2Err);

    const { data: phAfterResub } = await admin
      .from("photographer_profiles")
      .select("verification_status")
      .eq("profile_id", applicant.id)
      .single();
    assert.equal(phAfterResub?.verification_status, "pending");

    // Admin approves -> status verified, reviewer stamped, photographer_profiles synced to 'verified'
    const { data: approvedRow, error: approveErr } = await ctx.adminUser.client
      .from("verification_requests")
      .update({
        status: "verified",
        decision: "approved",
        admin_note: "Verified in QA test.",
      })
      .eq("id", req2!.id)
      .select("status, decision, reviewed_by, reviewed_at")
      .single();
    assert.ifError(approveErr);
    assert.equal(approvedRow!.status, "verified");
    assert.equal(approvedRow!.decision, "approved");
    assert.equal(approvedRow!.reviewed_by, ctx.adminUser.id);
    assert.ok(approvedRow!.reviewed_at);

    const { data: phAfterApprove } = await admin
      .from("photographer_profiles")
      .select("verification_status")
      .eq("profile_id", applicant.id)
      .single();
    assert.equal(phAfterApprove?.verification_status, "verified");
  });
}
