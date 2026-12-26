/**
 * Automated verification suite for the Admin Users backend & migration 0015.
 *
 * Tests:
 *   1. URL filter parsing, serialization, and Zod delete schema
 *   2. RLS & RPC security: anon and non-admin callers blocked from auth.users emails
 *   3. Admin RPCs: search (name, business name, email), role & verification filters,
 *      sort (newest vs name), pagination, and role tab counts
 *   4. Missing notifications admin SELECT policy (0015) while preserving user isolation
 *   5. Account deletion reuse: active-booking guard blocks deletion; after cancel,
 *      deletion succeeds and preserves finished booking with client_id = NULL
 *
 * Run via: npx tsx --conditions=react-server scripts/test-admin-users.ts
 */
import assert from "node:assert/strict";
import { deleteAccountAndData } from "../lib/account/delete-account";
import {
  adminDeleteUserSchema,
  buildAdminUsersQueryString,
  parseAdminUsersSearchParams,
} from "../lib/validators/admin-users";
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
  const runTag = `admu-${Date.now().toString(36)}`;
  let passed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  }

  try {
    console.log("Running admin users backend & RLS verification...\n");

    await test("URL filter parser & serializer handle defaults, invalid inputs, and sync", () => {
      const defaults = parseAdminUsersSearchParams({});
      assert.deepEqual(defaults, {
        q: "",
        role: "all",
        verification: "all",
        sort: "newest",
        page: 1,
      });
      assert.equal(buildAdminUsersQueryString(defaults), "");

      const parsed = parseAdminUsersSearchParams({
        q: "  sara@example.com  ",
        role: "photographer",
        verification: "verified",
        sort: "name",
        page: "3",
      });
      assert.deepEqual(parsed, {
        q: "sara@example.com",
        role: "photographer",
        verification: "verified",
        sort: "name",
        page: 3,
      });
      assert.equal(
        buildAdminUsersQueryString(parsed),
        "role=photographer&verification=verified&q=sara%40example.com&sort=name&page=3"
      );

      const sanitized = parseAdminUsersSearchParams({
        role: "superuser",
        verification: "banned",
        sort: "hacked",
        page: "-4",
      });
      assert.deepEqual(sanitized, defaults);

      assert.equal(
        adminDeleteUserSchema.safeParse({
          userId: "00000000-0000-4000-8000-000000000001",
          confirmation: "DELETE",
        }).success,
        true
      );
      assert.equal(
        adminDeleteUserSchema.safeParse({
          userId: "00000000-0000-4000-8000-000000000001",
          confirmation: "delete",
        }).success,
        false
      );
      assert.equal(
        adminDeleteUserSchema.safeParse({
          userId: "not-a-uuid",
          confirmation: "DELETE",
        }).success,
        false
      );
    });

    // Provision temporary QA accounts across roles
    const [adminUser, otherAdmin, clientUser, agencyUser, phVerified, phPending] =
      await Promise.all([
        createQaUser(tracker, {
          label: `${runTag}-admin1`,
          role: "admin",
          fullName: `AAA ${runTag} Admin One`,
          city: "Islamabad",
        }),
        createQaUser(tracker, {
          label: `${runTag}-admin2`,
          role: "admin",
          fullName: `ZZZ ${runTag} Admin Two`,
          city: "Karachi",
        }),
        createQaUser(tracker, {
          label: `${runTag}-client`,
          role: "client",
          fullName: `Client ${runTag} Alpha`,
          city: "Lahore",
        }),
        createQaUser(tracker, {
          label: `${runTag}-agency`,
          role: "agency",
          fullName: `Agency ${runTag} Contact`,
          businessName: `Studio ${runTag} Collective`,
          city: "Karachi",
        }),
        createQaUser(tracker, {
          label: `${runTag}-ph-ver`,
          role: "photographer",
          fullName: `Photographer ${runTag} Verified`,
          city: "Karachi",
          verified: true,
        }),
        createQaUser(tracker, {
          label: `${runTag}-ph-pen`,
          role: "photographer",
          fullName: `Photographer ${runTag} Pending`,
          city: "Lahore",
          verified: false,
        }),
      ]);

    await test("Anon and non-admin callers are denied access to admin_list_users, counts, and emails", async () => {
      const anon = createAnonClient();
      for (const [label, client] of [
        ["anon", anon],
        ["client", clientUser.client],
        ["photographer", phVerified.client],
      ] as const) {
        const listRes = await client.rpc("admin_list_users", {
          p_search: runTag,
        });
        assert.ok(listRes.error, `${label} must not be able to call admin_list_users`);

        const countsRes = await client.rpc("admin_user_role_counts");
        assert.ok(countsRes.error, `${label} must not be able to call admin_user_role_counts`);

        const emailRes = await client.rpc("admin_get_user_email", {
          p_user_id: clientUser.id,
        });
        assert.ok(emailRes.error, `${label} must not be able to call admin_get_user_email`);
      }
    });

    await test("Admin RPCs return emails, search (name, business name, email), filters, sort, pagination, and counts", async () => {
      // Role tab counts
      const countsRes = await adminUser.client.rpc("admin_user_role_counts");
      assert.equal(countsRes.error, null, countsRes.error?.message);
      const countRow = countsRes.data?.[0];
      assert.ok(countRow, "Expected role counts row");
      const sum =
        Number(countRow.client_count) +
        Number(countRow.agency_count) +
        Number(countRow.photographer_count) +
        Number(countRow.vendor_count) +
        Number(countRow.admin_count);
      assert.equal(Number(countRow.all_count), sum, "all_count must equal sum of role counts");
      assert.ok(Number(countRow.admin_count) >= 2);
      assert.ok(Number(countRow.agency_count) >= 1);
      assert.ok(Number(countRow.photographer_count) >= 2);

      // Search by runTag returns all 6 QA users with emails
      const allRunRes = await adminUser.client.rpc("admin_list_users", {
        p_search: runTag,
        p_page: 1,
        p_page_size: 20,
      });
      assert.equal(allRunRes.error, null, allRunRes.error?.message);
      assert.equal(allRunRes.data?.length, 6);
      assert.equal(Number(allRunRes.data?.[0]?.total_count), 6);
      const foundClient = allRunRes.data?.find((u) => u.id === clientUser.id);
      assert.equal(foundClient?.email, clientUser.email);

      // Search by exact email
      const byEmailRes = await adminUser.client.rpc("admin_list_users", {
        p_search: agencyUser.email,
      });
      assert.equal(byEmailRes.error, null);
      assert.equal(byEmailRes.data?.length, 1);
      assert.equal(byEmailRes.data?.[0]?.id, agencyUser.id);
      assert.equal(byEmailRes.data?.[0]?.business_name, `Studio ${runTag} Collective`);

      // Search by business name
      const byBizRes = await adminUser.client.rpc("admin_list_users", {
        p_search: `Studio ${runTag} Collective`,
      });
      assert.equal(byBizRes.error, null);
      assert.equal(byBizRes.data?.length, 1);
      assert.equal(byBizRes.data?.[0]?.id, agencyUser.id);

      // Filter by role + verification_status
      const verifiedPhRes = await adminUser.client.rpc("admin_list_users", {
        p_search: runTag,
        p_role: "photographer",
        p_verification_status: "verified",
      });
      assert.equal(verifiedPhRes.error, null);
      assert.equal(verifiedPhRes.data?.length, 1);
      assert.equal(verifiedPhRes.data?.[0]?.id, phVerified.id);

      const pendingPhRes = await adminUser.client.rpc("admin_list_users", {
        p_search: runTag,
        p_role: "photographer",
        p_verification_status: "pending",
      });
      assert.equal(pendingPhRes.error, null);
      assert.equal(pendingPhRes.data?.length, 1);
      assert.equal(pendingPhRes.data?.[0]?.id, phPending.id);

      // Filter by verification = none (clients, agencies, admins)
      const noneVerRes = await adminUser.client.rpc("admin_list_users", {
        p_search: runTag,
        p_verification_status: "none",
      });
      assert.equal(noneVerRes.error, null);
      assert.equal(noneVerRes.data?.length, 4);

      // Sort by name ascending + pagination (page size 2)
      const page1 = await adminUser.client.rpc("admin_list_users", {
        p_search: runTag,
        p_sort: "name",
        p_page: 1,
        p_page_size: 2,
      });
      const page2 = await adminUser.client.rpc("admin_list_users", {
        p_search: runTag,
        p_sort: "name",
        p_page: 2,
        p_page_size: 2,
      });
      assert.equal(page1.error, null);
      assert.equal(page2.error, null);
      assert.equal(page1.data?.length, 2);
      assert.equal(page2.data?.length, 2);
      assert.equal(page1.data?.[0]?.id, adminUser.id, "AAA Admin One should sort first by name");
      assert.notEqual(page1.data?.[0]?.id, page2.data?.[0]?.id);

      // Single-user email lookup
      const singleEmail = await adminUser.client.rpc("admin_get_user_email", {
        p_user_id: otherAdmin.id,
      });
      assert.equal(singleEmail.error, null);
      assert.equal(singleEmail.data, otherAdmin.email);
    });

    await test("Admin can read notifications via 0015 RLS policy while non-admins remain isolated", async () => {
      const { data: notif, error: insertErr } = await admin
        .from("notifications")
        .insert({
          user_id: clientUser.id,
          type: "qa_admin_audit_check",
          payload: { runTag },
        })
        .select("id")
        .single();
      assert.equal(insertErr, null, insertErr?.message);
      assert.ok(notif?.id);

      // Admin reads client's notification via authenticated admin JWT
      const adminRead = await adminUser.client
        .from("notifications")
        .select("id, user_id")
        .eq("id", notif.id)
        .maybeSingle();
      assert.equal(adminRead.error, null);
      assert.equal(adminRead.data?.id, notif.id);

      // Photographer cannot read client's notification
      const otherRead = await phVerified.client
        .from("notifications")
        .select("id")
        .eq("id", notif.id)
        .maybeSingle();
      assert.equal(otherRead.error, null);
      assert.equal(otherRead.data, null);
    });

    await test("Account deletion guard blocks active bookings and succeeds after cancellation preserving history", async () => {
      // Create a package for phVerified
      const { data: pkg, error: pkgErr } = await admin
        .from("packages")
        .insert({
          photographer_id: phVerified.id,
          name: "QA Standard",
          price: 50000,
          hours: 4,
          num_photographers: 1,
          edited_photos: 100,
          delivery_days: 7,
        })
        .select("id")
        .single();
      assert.equal(pkgErr, null, pkgErr?.message);

      // Create an active (requested) booking for clientUser
      const { data: booking, error: bkErr } = await admin
        .from("bookings")
        .insert({
          client_id: clientUser.id,
          photographer_id: phVerified.id,
          package_id: pkg!.id,
          event_type: "Portraits",
          event_date: futureIsoDate(45),
          location: "Karachi",
          status: "requested",
        })
        .select("id")
        .single();
      assert.equal(bkErr, null, bkErr?.message);
      tracker.bookingIds.push(booking!.id);

      // Deletion must be blocked while booking is active
      const blockedOutcome = await deleteAccountAndData(admin, clientUser.id);
      assert.equal(blockedOutcome.ok, false);
      if (!blockedOutcome.ok) {
        assert.equal(blockedOutcome.reason, "blocked");
      }

      // Cancel booking (with required reason per migration 0014)
      const { error: cancelErr } = await clientUser.client
        .from("bookings")
        .update({
          status: "cancelled",
          cancellation_reason: "Change of plans",
        })
        .eq("id", booking!.id);
      assert.equal(cancelErr, null, cancelErr?.message);

      // Now deletion must succeed and preserve booking with client_id = NULL
      const deletedOutcome = await deleteAccountAndData(admin, clientUser.id);
      assert.equal(deletedOutcome.ok, true);

      const { data: preservedBooking } = await admin
        .from("bookings")
        .select("id, client_id, status")
        .eq("id", booking!.id)
        .single();
      assert.equal(preservedBooking?.id, booking!.id);
      assert.equal(preservedBooking?.client_id, null);
      assert.equal(preservedBooking?.status, "cancelled");

      // Remove already-deleted user from tracker so cleanup doesn't re-attempt
      tracker.userIds = tracker.userIds.filter((id) => id !== clientUser.id);
    });

    console.log(`\nAll ${passed} admin users verification checks passed.`);
  } finally {
    await cleanupQaData(tracker);
  }
}

run().catch((err) => {
  console.error("\nAdmin users test FAILED:", err);
  process.exit(1);
});
