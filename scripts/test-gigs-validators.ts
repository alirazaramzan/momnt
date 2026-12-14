import test from "node:test";
import assert from "node:assert/strict";
import {
  createGigSchema,
  formatDeadlineCountdown,
  formatPkrRange,
  formatResponseTimeHours,
  parseBidDeadlineToIso,
  resolveGigBudgetBounds,
  submitBidSchema,
} from "../lib/validators/gigs.ts";

function futureIsoDate(daysAhead: number): string {
  const dt = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

test("createGigSchema accepts a valid gig payload", () => {
  const result = createGigSchema.safeParse({
    title: "Evening Mehndi in Clifton",
    eventType: "Mehndi",
    city: "Karachi",
    eventDate: futureIsoDate(20),
    hours: 6,
    budgetMin: 100000,
    budgetMax: 180000,
    description: "Documentary style coverage for 200 guests.",
    bidDeadline: futureIsoDate(10),
  });
  assert.equal(result.success, true);
});

test("createGigSchema rejects inverted budget range and deadline after event date", () => {
  const badBudget = createGigSchema.safeParse({
    title: "Cafe brand shoot",
    eventType: "Brand shoot",
    city: "Lahore",
    eventDate: futureIsoDate(20),
    hours: 4,
    budgetMin: 200000,
    budgetMax: 100000,
    bidDeadline: futureIsoDate(10),
  });
  assert.equal(badBudget.success, false);

  const badDeadline = createGigSchema.safeParse({
    title: "Cafe brand shoot",
    eventType: "Brand shoot",
    city: "Lahore",
    eventDate: futureIsoDate(10),
    hours: 4,
    budgetMin: 80000,
    budgetMax: 140000,
    bidDeadline: futureIsoDate(12),
  });
  assert.equal(badDeadline.success, false);
});

test("submitBidSchema validates price, message, optional package, and deduplicates samples", () => {
  const imgA = "11111111-1111-4111-8111-111111111111";
  const imgB = "22222222-2222-4222-8222-222222222222";
  const parsed = submitBidSchema.safeParse({
    gigId: "33333333-3333-4333-8333-333333333333",
    price: 125000,
    message: "Available with a second shooter and 10-day gallery delivery.",
    packageId: "",
    portfolioImageIds: [imgA, imgB, imgA],
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.packageId, null);
    assert.deepEqual(parsed.data.portfolioImageIds, [imgA, imgB]);
  }
});

test("resolveGigBudgetBounds maps preset bands accurately", () => {
  assert.deepEqual(resolveGigBudgetBounds({ budget: "under_75k" }), {
    minBudget: null,
    maxBudget: 75000,
  });
  assert.deepEqual(resolveGigBudgetBounds({ budget: "75k_150k" }), {
    minBudget: 75000,
    maxBudget: 150000,
  });
  assert.deepEqual(resolveGigBudgetBounds({ budget: "above_150k" }), {
    minBudget: 150000,
    maxBudget: null,
  });
});

test("formatting helpers produce clean human strings", () => {
  assert.equal(formatPkrRange(75000, 160000), "PKR 75,000 – 160,000");
  assert.equal(formatResponseTimeHours(null), "New");
  assert.equal(formatResponseTimeHours(0.4), "Under 1 hour");
  assert.equal(formatResponseTimeHours(3.2), "3 hours");
  assert.equal(formatResponseTimeHours(30), "1 day");

  const now = new Date("2026-12-15T10:00:00Z");
  assert.equal(
    formatDeadlineCountdown("2026-12-14T10:00:00Z", now),
    "Deadline passed"
  );
  assert.equal(
    formatDeadlineCountdown("2026-12-15T15:00:00Z", now),
    "Closes in 5 hours"
  );
  assert.ok(parseBidDeadlineToIso("2026-12-20")?.endsWith("Z"));
});
