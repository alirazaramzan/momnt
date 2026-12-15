"use server";

import { z } from "zod";
import {
  loadPhotographersForComparison,
  MAX_COMPARE_PHOTOGRAPHERS,
  type SearchPhotographerItem,
} from "@/lib/search/photographers";

const compareInputSchema = z.object({
  ids: z
    .array(z.string().uuid("Invalid photographer ID"))
    .min(1)
    .max(MAX_COMPARE_PHOTOGRAPHERS),
  eventDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid ISO date")
    .optional(),
});

/**
 * Server action to load up to 3 photographers by UUID for the comparison view,
 * including derived response time and optional event-date availability.
 */
export async function fetchComparePhotographersAction(
  input: unknown
): Promise<SearchPhotographerItem[]> {
  const parsed = compareInputSchema.safeParse(input);
  if (!parsed.success) return [];
  return loadPhotographersForComparison(parsed.data.ids, parsed.data.eventDate);
}
