import "server-only";

import { searchPhotographers, type SearchPhotographerItem } from "@/lib/search/photographers";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatIsoDateHuman } from "@/lib/validators/booking";

export interface HomePublicGigCard {
  id: string;
  title: string;
  eventType: string;
  city: string;
  eventDateLabel: string;
  budgetMin: number | null;
  budgetMax: number | null;
}

export interface HomeShowcaseData {
  featuredPhotographers: SearchPhotographerItem[];
  openGigs: HomePublicGigCard[];
}

/**
 * Loads live public showcase data for the homepage:
 * - Up to 4 verified featured photographers via the public `search_photographers` RPC.
 * - Up to 3 open gig summaries (strictly non-PII public fields: title, event type,
 *   city, event date, and budget range — never client identities or private bids).
 */
export async function loadHomeShowcaseData(): Promise<HomeShowcaseData> {
  const [featuredResult, openGigs] = await Promise.all([
    searchPhotographers({
      verified: "true",
      sort: "rating",
      page: "1",
    }).catch(() => null),
    loadPublicOpenGigSummaries(),
  ]);

  return {
    featuredPhotographers: (featuredResult?.items ?? []).slice(0, 4),
    openGigs,
  };
}

async function loadPublicOpenGigSummaries(): Promise<HomePublicGigCard[]> {
  try {
    const admin = createAdminClient();
    await admin.rpc("expire_overdue_gigs").then(
      () => undefined,
      () => undefined
    );

    const { data, error } = await admin
      .from("gigs")
      .select("id, title, event_type, city, event_date, budget_min, budget_max")
      .eq("status", "open")
      .gt("bid_deadline", new Date().toISOString())
      .order("bid_deadline", { ascending: true })
      .limit(3);

    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      title: row.title,
      eventType: row.event_type,
      city: row.city,
      eventDateLabel: formatIsoDateHuman(row.event_date, "short"),
      budgetMin: row.budget_min,
      budgetMax: row.budget_max,
    }));
  } catch {
    return [];
  }
}
