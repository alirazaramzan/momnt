/**
 * Momnt FYP-I Automated QA Suite (scripts/qa/run-all.ts)
 *
 * Provisions isolated temporary users via Supabase admin client, runs
 * scenarios (a) through (i) + concurrency/security checks as REAL signed-in
 * RLS-scoped users, and removes all test data on exit.
 *
 * Usage:
 *   npx tsx --conditions=react-server scripts/qa/run-all.ts
 */

import {
  cleanupQaData,
  createCleanupTracker,
  createQaUser,
  QaRunner,
} from "./helpers";
import { runScenariosAToC, type SharedQaContext } from "./scenarios-a-c";
import { runScenariosDToE } from "./scenarios-d-e";
import { runScenariosFToI } from "./scenarios-f-i";

async function main() {
  const only = process.argv[2]?.toLowerCase() ?? "all";
  const tracker = createCleanupTracker();
  const runner = new QaRunner();

  console.log(`\n=== Momnt FYP-I Automated QA Suite (scope: ${only}) ===\n`);

  try {
    console.log("Provisioning temporary QA users (client, agency, 2 verified photographers, 1 unverified photographer, admin)...");
    const [client, agency, ph1, ph2, phUnverified, adminUser] = await Promise.all([
      createQaUser(tracker, {
        label: "client",
        role: "client",
        fullName: "QA Client User",
        city: "Karachi",
      }),
      createQaUser(tracker, {
        label: "agency",
        role: "agency",
        fullName: "QA Agency Contact",
        businessName: "QA Events Agency",
        city: "Karachi",
      }),
      createQaUser(tracker, {
        label: "ph1",
        role: "photographer",
        fullName: "QA Photographer One",
        city: "Karachi",
        verified: true,
        specializations: ["Weddings", "Portraits"],
        styles: ["Documentary", "Natural light"],
      }),
      createQaUser(tracker, {
        label: "ph2",
        role: "photographer",
        fullName: "QA Photographer Two",
        city: "Islamabad",
        verified: true,
        specializations: ["Portraits", "Editorial"],
        styles: ["Fine art"],
      }),
      createQaUser(tracker, {
        label: "ph-unv",
        role: "photographer",
        fullName: "QA Unverified Photographer",
        city: "Lahore",
        verified: false,
      }),
      createQaUser(tracker, {
        label: "admin",
        role: "admin",
        fullName: "QA Admin Reviewer",
        city: "Karachi",
      }),
    ]);

    const ctx: SharedQaContext = {
      client,
      agency,
      ph1,
      ph2,
      phUnverified,
      adminUser,
    };

    if (only === "all" || only === "a-c") {
      await runScenariosAToC(runner, tracker, ctx);
    }
    if (only === "all" || only === "d-e") {
      await runScenariosDToE(runner, tracker, ctx);
    }
    if (only === "all" || only === "f-i") {
      await runScenariosFToI(runner, tracker, ctx);
    }
  } finally {
    console.log("\nCleaning up all temporary QA users, records, and storage files...");
    await cleanupQaData(tracker);
    console.log("Cleanup complete.\n");
  }

  const passed = runner.results.filter((r) => r.passed).length;
  const failed = runner.results.filter((r) => !r.passed).length;
  const total = runner.results.length;

  console.log(`=== QA Summary: ${passed}/${total} passed, ${failed} failed ===`);
  if (failed > 0) {
    for (const f of runner.results.filter((r) => !r.passed)) {
      console.error(`  FAILED (${f.scenario}) ${f.name}: ${f.error}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal QA runner error:", err);
  process.exit(1);
});
