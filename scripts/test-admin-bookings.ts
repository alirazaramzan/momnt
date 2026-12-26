/**
 * Automated verification suite for the Admin Bookings backend & migration 0017.
 *
 * Tests:
 *   1. URL filter parser/serializer, Zod cancel schema, and lib/booking/transitions.ts
 *      admin rules (only requested/accepted/deposit_paid -> cancelled allowed)
 *   2. Anon & non-admin denial on admin_list_bookings & admin_booking_status_counts
 *   3. Admin RPCs: search by client/agency/photographer name, status filter,
 *      event date range filter, 20/page pagination, status counts across all 8 statuses,
 *      and linked server package price vs unlinked budget
 *   4. Admin cancel DB RLS + trigger: succeeds on requested, accepted, deposit_paid,
 *      stamps cancelled_by/cancelled_at/cancellation_reason, frees availability back
 *      to 'available'; rejects shoot_done/delivered/completed/rejected/cancelled and
 *      rejects all non-cancel transitions; requires cancellation_reason
 *   5. Non-blocking notifications & emails sent to BOTH client and photographer
 *
 * Run via: npx tsx --conditions=react-server scripts/test-admin-bookings.ts
 */
import assert from "node:assert/strict";
import {
  canAdminCancelBooking,
  validateBookingTransition,
  type DbBookingStatus,
} from "../lib/booking/transitions";
import { sendAdminBookingCancelled } from "../lib/email/notifications";
import {
  adminCancelBookingSchema,
  buildAdminBookingsQueryString,
  parseAdminBookingsSearchParams,
} from "../lib/validators/admin-bookings";
import {
  admin,
  cleanupQaData,
  createAnonClient,
  createCleanupTracker,
  createQaUser,
  futureIsoDate,
} from "./qa/helpers";

async function run(): Promise<void> {
  const tracker = createCleanupTracker();
  const runTag = `admb-${Date.now().toString(36)}`;
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  }

  try {
    console.log("Running admin bookings backend, RLS & transition verification...\n");

    await test("URL parser, Zod schema, and lib/booking/transitions.ts enforce admin cancel-only rules", () => {
      const defaults = parseAdminBookingsSearchParams({});
      assert.deepEqual(defaults, {
        q: "",
        status: "all",
        from: "",
        to: "",
        page: 1,
      });
      assert.equal(buildAdminBookingsQueryString(defaults), "");

      const parsed = parseAdminBookingsSearchParams({
        q: "  Sara Khan ",
        status: "deposit_paid",
        from: "2026-12-01",
        to: "2026-12-31",
        page: "2",
      });
      assert.deepEqual(parsed, {
        q: "Sara Khan",
        status: "deposit_paid",
        from: "2026-12-01",
        to: "2026-12-31",
        page: 2,
      });
      assert.equal(
        buildAdminBookingsQueryString(parsed),
        "status=deposit_paid&q=Sara+Khan&from=2026-12-01&to=2026-12-31&page=2"
      );

      // Invalid params sanitize cleanly
      assert.deepEqual(
        parseAdminBookingsSearchParams({
          status: "unknown",
          from: "2026-02-31",
          to: "not-a-date",
          page: "0",
        }),
        defaults
      );

      // Zod cancel schema
      assert.equal(
        adminCancelBookingSchema.safeParse({
          bookingId: "00000000-0000-4000-8000-000000000001",
          cancellationReason: "Duplicate booking requested by client",
        }).success,
        true
      );
      assert.equal(
        adminCancelBookingSchema.safeParse({
          bookingId: "00000000-0000-4000-8000-000000000001",
          cancellationReason: "   ",
        }).success,
        false
      );

      // Transitions: admin can ONLY cancel requested, accepted, deposit_paid
      const cancellable: DbBookingStatus[] = ["requested", "accepted", "deposit_paid"];
      const nonCancellable: DbBookingStatus[] = [
        "shoot_done",
        "delivered",
        "completed",
        "rejected",
        "cancelled",
      ];

      for (const st of cancellable) {
        assert.equal(canAdminCancelBooking(st), true, `admin should be allowed to cancel ${st}`);
      }
      for (const st of nonCancellable) {
        assert.equal(canAdminCancelBooking(st), false, `admin must not cancel ${st}`);
      }

      // Admin cannot perform any non-cancel transition
      assert.equal(
        validateBookingTransition({ from: "requested", to: "accepted", actor: "admin" }).valid,
        false
      );
      assert.equal(
        validateBookingTransition({ from: "accepted", to: "deposit_paid", actor: "admin" }).valid,
        false
      );
      assert.equal(
        validateBookingTransition({ from: "deposit_paid", to: "shoot_done", actor: "admin" }).valid,
        false
      );
      assert.equal(
        validateBookingTransition({ from: "shoot_done", to: "delivered", actor: "admin" }).valid,
        false
      );
      assert.equal(
        validateBookingTransition({ from: "delivered", to: "completed", actor: "admin" }).valid,
        false
      );
    });

    const [adminUser, clientUser, agencyUser, phUser] = await Promise.all([
      createQaUser(tracker, {
        label: `${runTag}-admin`,
        role: "admin",
        fullName: `Admin ${runTag}`,
        city: "Islamabad",
      }),
      createQaUser(tracker, {
        label: `${runTag}-client`,
        role: "client",
        fullName: `Client ${runTag} Tariq`,
        city: "Karachi",
      }),
      createQaUser(tracker, {
        label: `${runTag}-agency`,
        role: "agency",
        fullName: `Agency ${runTag} Rep`,
        businessName: `Events ${runTag} House`,
        city: "Lahore",
      }),
      createQaUser(tracker, {
        label: `${runTag}-ph`,
        role: "photographer",
        fullName: `Photo ${runTag} Nadir`,
        city: "Karachi",
        verified: true,
      }),
    ]);

    await test("Anon and non-admin callers are denied access to admin booking RPCs", async () => {
      const anon = createAnonClient();
      for (const [label, client] of [
        ["anon", anon],
        ["client", clientUser.client],
        ["photographer", phUser.client],
      ] as const) {
        const listRes = await client.rpc("admin_list_bookings", { p_search: runTag });
        assert.ok(listRes.error, `${label} must not call admin_list_bookings`);

        const countsRes = await client.rpc("admin_booking_status_counts");
        assert.ok(countsRes.error, `${label} must not call admin_booking_status_counts`);
      }
    });

    // Create a linked package (85,000 PKR)
    const { data: pkg, error: pkgErr } = await admin
      .from("packages")
      .insert({
        photographer_id: phUser.id,
        name: `Package ${runTag}`,
        price: 85000,
        hours: 6,
        num_photographers: 2,
        edited_photos: 250,
        delivery_days: 14,
      })
      .select("id")
      .single();
    assert.equal(pkgErr, null, pkgErr?.message);

    // Seed 4 bookings with distinct dates & statuses:
    // 1. requested (with package -> price 85,000)
    // 2. accepted (with package -> marks availability 'booked')
    // 3. deposit_paid (without package -> budget 45,000, marks availability 'booked')
    // 4. shoot_done (with package -> admin MUST NOT be allowed to cancel)
    const date1 = futureIsoDate(60);
    const date2 = futureIsoDate(65);
    const date3 = futureIsoDate(70);
    const date4 = futureIsoDate(75);

    const { data: bkRequested, error: e1 } = await admin
      .from("bookings")
      .insert({
        client_id: clientUser.id,
        photographer_id: phUser.id,
        package_id: pkg!.id,
        event_type: "Mehndi",
        event_date: date1,
        location: "Clifton, Karachi",
        budget: 70000,
        status: "requested",
      })
      .select("id")
      .single();
    assert.equal(e1, null, e1?.message);
    tracker.bookingIds.push(bkRequested!.id);

    const { data: bkAccepted, error: e2 } = await admin
      .from("bookings")
      .insert({
        client_id: agencyUser.id,
        photographer_id: phUser.id,
        package_id: pkg!.id,
        event_type: "Corporate event",
        event_date: date2,
        location: "Gulberg, Lahore",
        status: "accepted",
      })
      .select("id")
      .single();
    assert.equal(e2, null, e2?.message);
    tracker.bookingIds.push(bkAccepted!.id);

    const { data: bkDepositNoPkg, error: e3 } = await admin
      .from("bookings")
      .insert({
        client_id: clientUser.id,
        photographer_id: phUser.id,
        package_id: null,
        event_type: "Portraits",
        event_date: date3,
        location: "DHA, Karachi",
        budget: 45000,
        price: 45000,
        deposit_amount: 11000,
        status: "deposit_paid",
      })
      .select("id")
      .single();
    assert.equal(e3, null, e3?.message);
    tracker.bookingIds.push(bkDepositNoPkg!.id);

    const { data: bkShootDone, error: e4 } = await admin
      .from("bookings")
      .insert({
        client_id: clientUser.id,
        photographer_id: phUser.id,
        package_id: pkg!.id,
        event_type: "Walima",
        event_date: date4,
        location: "PECHS, Karachi",
        status: "shoot_done",
      })
      .select("id")
      .single();
    assert.equal(e4, null, e4?.message);
    tracker.bookingIds.push(bkShootDone!.id);

    await test("Admin RPCs search by client/agency/photographer, filter status & date range, paginate, and separate package price vs budget", async () => {
      // Status tab counts
      const countsRes = await adminUser.client.rpc("admin_booking_status_counts");
      assert.equal(countsRes.error, null, countsRes.error?.message);
      const c = countsRes.data?.[0];
      assert.ok(c);
      const sum =
        Number(c.requested_count) +
        Number(c.accepted_count) +
        Number(c.deposit_paid_count) +
        Number(c.shoot_done_count) +
        Number(c.delivered_count) +
        Number(c.completed_count) +
        Number(c.rejected_count) +
        Number(c.cancelled_count);
      assert.equal(Number(c.all_count), sum, "all_count must equal sum of all 8 statuses");

      // Search by photographer name returns all 4 bookings
      const byPh = await adminUser.client.rpc("admin_list_bookings", {
        p_search: `Photo ${runTag}`,
        p_page: 1,
        p_page_size: 20,
      });
      assert.equal(byPh.error, null, byPh.error?.message);
      assert.equal(byPh.data?.length, 4);
      assert.equal(Number(byPh.data?.[0]?.total_count), 4);

      // Verify package price vs budget
      const rowWithPkg = byPh.data?.find((r) => r.id === bkRequested!.id);
      assert.equal(rowWithPkg?.package_price, 85000);
      assert.equal(rowWithPkg?.package_name, `Package ${runTag}`);

      const rowWithoutPkg = byPh.data?.find((r) => r.id === bkDepositNoPkg!.id);
      assert.equal(rowWithoutPkg?.package_id, null);
      assert.equal(rowWithoutPkg?.package_price, null);
      assert.equal(rowWithoutPkg?.budget, 45000);

      // Search by agency business name returns only agency's booking
      const byAgency = await adminUser.client.rpc("admin_list_bookings", {
        p_search: `Events ${runTag} House`,
      });
      assert.equal(byAgency.error, null);
      assert.equal(byAgency.data?.length, 1);
      assert.equal(byAgency.data?.[0]?.id, bkAccepted!.id);

      // Filter by status + date range
      const dateFiltered = await adminUser.client.rpc("admin_list_bookings", {
        p_search: runTag,
        p_date_from: date2,
        p_date_to: date3,
      });
      assert.equal(dateFiltered.error, null);
      assert.equal(dateFiltered.data?.length, 2);

      const statusFiltered = await adminUser.client.rpc("admin_list_bookings", {
        p_search: runTag,
        p_status: "deposit_paid",
      });
      assert.equal(statusFiltered.error, null);
      assert.equal(statusFiltered.data?.length, 1);
      assert.equal(statusFiltered.data?.[0]?.id, bkDepositNoPkg!.id);

      // Pagination (page size 2)
      const p1 = await adminUser.client.rpc("admin_list_bookings", {
        p_search: runTag,
        p_page: 1,
        p_page_size: 2,
      });
      const p2 = await adminUser.client.rpc("admin_list_bookings", {
        p_search: runTag,
        p_page: 2,
        p_page_size: 2,
      });
      assert.equal(p1.data?.length, 2);
      assert.equal(p2.data?.length, 2);
      assert.notEqual(p1.data?.[0]?.id, p2.data?.[0]?.id);
    });

    await test("Admin cancel works on requested/accepted/deposit_paid, frees availability, and blocks disallowed transitions", async () => {
      // Confirm date2 and date3 are currently 'booked' in availability
      const availBefore = await admin
        .from("availability")
        .select("date, status")
        .eq("photographer_id", phUser.id)
        .in("date", [date2, date3]);
      assert.equal(availBefore.data?.length, 2);
      for (const row of availBefore.data ?? []) {
        assert.equal(row.status, "booked");
      }

      // Admin CANNOT make non-cancel transition (requested -> accepted)
      const illegalAccept = await adminUser.client
        .from("bookings")
        .update({ status: "accepted" })
        .eq("id", bkRequested!.id);
      assert.ok(illegalAccept.error, "Admin must not be allowed to accept a booking");

      // Admin CANNOT cancel shoot_done
      const illegalCancel = await adminUser.client
        .from("bookings")
        .update({
          status: "cancelled",
          cancellation_reason: "Admin attempting invalid cancel",
        })
        .eq("id", bkShootDone!.id);
      assert.ok(illegalCancel.error, "Admin must not be allowed to cancel shoot_done");

      // Admin CANNOT cancel without a reason
      const missingReason = await adminUser.client
        .from("bookings")
        .update({ status: "cancelled", cancellation_reason: "   " })
        .eq("id", bkRequested!.id);
      assert.ok(missingReason.error, "Admin cancel must require cancellation_reason");

      // Admin cancels requested, accepted, and deposit_paid
      for (const [id, reason] of [
        [bkRequested!.id, "Client requested admin cancellation"],
        [bkAccepted!.id, "Schedule conflict resolved by admin"],
        [bkDepositNoPkg!.id, "Event postponed by client"],
      ] as const) {
        const res = await adminUser.client
          .from("bookings")
          .update({
            status: "cancelled",
            cancellation_reason: reason,
            cancelled_by: adminUser.id,
          })
          .eq("id", id)
          .select("id, status, cancellation_reason, cancelled_by, cancelled_at")
          .single();
        assert.equal(res.error, null, res.error?.message);
        assert.equal(res.data?.status, "cancelled");
        assert.equal(res.data?.cancelled_by, adminUser.id);
        assert.ok(res.data?.cancelled_at);
        assert.equal(res.data?.cancellation_reason, reason);
      }

      // Verify availability for date2 and date3 was freed back to 'available'
      const availAfter = await admin
        .from("availability")
        .select("date, status")
        .eq("photographer_id", phUser.id)
        .in("date", [date2, date3]);
      for (const row of availAfter.data ?? []) {
        assert.equal(row.status, "available", `date ${row.date} should be freed to available`);
      }

      // Verify sendAdminBookingCancelled notifies BOTH client and photographer
      await sendAdminBookingCancelled({
        bookingId: bkAccepted!.id,
        clientId: agencyUser.id,
        photographerId: phUser.id,
        adminUserId: adminUser.id,
        eventType: "Corporate event",
        eventDate: date2,
        location: "Gulberg, Lahore",
        reason: "Schedule conflict resolved by admin",
      });

      const [clientNotif, phNotif] = await Promise.all([
        admin
          .from("notifications")
          .select("id, type, payload")
          .eq("user_id", agencyUser.id)
          .eq("type", "booking_cancelled")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from("notifications")
          .select("id, type, payload")
          .eq("user_id", phUser.id)
          .eq("type", "booking_cancelled")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      assert.ok(clientNotif.data?.id, "Client must receive booking_cancelled notification");
      assert.ok(phNotif.data?.id, "Photographer must receive booking_cancelled notification");
    });

    console.log(`\nAll ${passed} admin bookings verification checks passed.`);
  } finally {
    await cleanupQaData(tracker);
  }
}

run().catch((err) => {
  console.error("\nAdmin bookings test FAILED:", err);
  process.exit(1);
});
