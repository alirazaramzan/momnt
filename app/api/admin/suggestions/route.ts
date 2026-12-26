import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { formatBookingStatusLabel } from "@/lib/booking/transitions";
import { partyName } from "@/lib/profiles/display";
import { adminGigStatusChip } from "@/lib/validators/admin-gigs";
import { roleLabel } from "@/lib/validators/admin-users";
import { formatIsoDateHuman } from "@/lib/validators/booking";
import { requireAdmin } from "@/lib/verification/admin-auth";

const querySchema = z.object({
  scope: z.enum(["users", "bookings", "gigs"]),
  q: z.string().trim().min(1).max(100),
});

export interface AdminSuggestionPayloadItem {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
  value: string;
  href: string;
}

/**
 * Admin-only instant search suggestions endpoint for `/admin/users`,
 * `/admin/bookings`, and `/admin/gigs`.
 *
 * Strictly gated by `requireAdmin()` and the admin-only Postgres RPCs.
 * Never accessible to anon or non-admin users.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.reason === "signed-out" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "signed-out" ? 401 : 403 }
    );
  }

  const parsed = querySchema.safeParse({
    scope: request.nextUrl.searchParams.get("scope") ?? "",
    q: request.nextUrl.searchParams.get("q") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json({ items: [] as AdminSuggestionPayloadItem[] });
  }

  const { scope, q } = parsed.data;
  const { supabase } = auth;

  if (scope === "users") {
    const { data, error } = await supabase.rpc("admin_list_users", {
      p_search: q,
      p_page: 1,
      p_page_size: 6,
    });
    if (error || !data) {
      return NextResponse.json({ items: [] });
    }
    const items: AdminSuggestionPayloadItem[] = data.map((row) => {
      const displayName =
        row.full_name?.trim() ||
        row.business_name?.trim() ||
        row.email?.trim() ||
        "Unnamed user";
      return {
        id: row.id,
        label: displayName,
        sublabel: [row.email, row.city].filter(Boolean).join(" · "),
        badge: roleLabel(row.role),
        value: displayName,
        href: `/admin/users/${row.id}`,
      };
    });
    return NextResponse.json({ items });
  }

  if (scope === "bookings") {
    const { data, error } = await supabase.rpc("admin_list_bookings", {
      p_search: q,
      p_page: 1,
      p_page_size: 6,
    });
    if (error || !data) {
      return NextResponse.json({ items: [] });
    }
    const items: AdminSuggestionPayloadItem[] = data.map((row) => {
      const client = partyName(row.client_id, row.client_name);
      const photographer = partyName(row.photographer_id, row.photographer_name);
      return {
        id: row.id,
        label: `${row.event_type} · ${client} & ${photographer}`,
        sublabel: `${formatIsoDateHuman(row.event_date, "short")} · ${row.location}`,
        badge: formatBookingStatusLabel(row.status),
        value: client,
        href: `/admin/bookings/${row.id}`,
      };
    });
    return NextResponse.json({ items });
  }

  // scope === "gigs"
  const { data, error } = await supabase.rpc("admin_list_gigs", {
    p_search: q,
    p_page: 1,
    p_page_size: 6,
  });
  if (error || !data) {
    return NextResponse.json({ items: [] });
  }
  const items: AdminSuggestionPayloadItem[] = data.map((row) => {
    const poster = partyName(row.client_id, row.poster_name);
    const chip = adminGigStatusChip(row.status);
    return {
      id: row.id,
      label: row.title,
      sublabel: `${poster} · ${row.city} · ${row.event_type}`,
      badge: chip.label,
      value: row.title,
      href: `/admin/gigs/${row.id}`,
    };
  });
  return NextResponse.json({ items });
}
