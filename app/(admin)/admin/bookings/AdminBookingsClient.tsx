"use client";

import React, { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  EmptyState,
  SearchSuggestInput,
  type SearchSuggestionItem,
} from "@/components/patterns";
import {
  Button,
  Card,
  Chip,
  Input,
  Label,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import {
  bookingStatusChipVariant,
  formatBookingStatusLabel,
} from "@/lib/booking/transitions";
import {
  BOOKING_STATUS_TABS,
  adminBookingTabLabel,
  buildAdminBookingsQueryString,
  type AdminBookingsFilters,
  type AdminBookingsListData,
  type BookingStatusTab,
} from "@/lib/validators/admin-bookings";
import { formatIsoDateHuman } from "@/lib/validators/booking";

function formatDateTime(iso: string | null): string {
  if (!iso) return "Not recorded";
  try {
    return new Intl.DateTimeFormat("en-PK", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatPkr(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return "Not set";
  return `PKR ${new Intl.NumberFormat("en-PK").format(amount)}`;
}

export function AdminBookingsClient({
  initial,
}: {
  initial: AdminBookingsListData;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isNavigating, startTransition] = useTransition();

  const { filters, items, counts, totalCount, page, pageSize, totalPages } =
    initial;

  const [searchInput, setSearchInput] = useState(filters.q);

  const navigateWithFilters = (overrides: Partial<AdminBookingsFilters>) => {
    const next: AdminBookingsFilters = {
      q: overrides.q !== undefined ? overrides.q : filters.q,
      status: overrides.status ?? filters.status,
      from: overrides.from !== undefined ? overrides.from : filters.from,
      to: overrides.to !== undefined ? overrides.to : filters.to,
      page: overrides.page ?? 1,
    };
    const qs = buildAdminBookingsQueryString(next);
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  };

  const fetchBookingSuggestions = useCallback(
    async (query: string, signal: AbortSignal): Promise<SearchSuggestionItem[]> => {
      const res = await fetch(
        `/api/admin/suggestions?scope=bookings&q=${encodeURIComponent(query)}`,
        { signal }
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: SearchSuggestionItem[] };
      return data.items ?? [];
    },
    []
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateWithFilters({ q: searchInput.trim(), page: 1 });
  };

  const handleResetFilters = () => {
    setSearchInput("");
    startTransition(() => {
      router.push(pathname);
    });
  };

  const hasActiveFilters =
    filters.q.length > 0 ||
    filters.status !== "all" ||
    filters.from.length > 0 ||
    filters.to.length > 0;

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, totalCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans text-lg font-semibold text-midnight tabular-nums">
          All bookings ({counts.all})
        </h2>
        <span className="font-sans text-xs text-slate tabular-nums">
          {totalCount === 0
            ? "0 matching bookings"
            : items.length === 0
            ? `${totalCount} matching ${totalCount === 1 ? "booking" : "bookings"}`
            : `Showing ${rangeStart}–${rangeEnd} of ${totalCount}`}
        </span>
      </div>

      {/* Status filter tabs covering all 8 booking_status values + All */}
      <Tabs
        value={filters.status}
        onValueChange={(value) =>
          navigateWithFilters({ status: value as BookingStatusTab, page: 1 })
        }
      >
        <TabsList>
          {BOOKING_STATUS_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {adminBookingTabLabel(tab)} ({counts[tab]})
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="pt-4 space-y-4">
          {/* Search & event date range filters */}
          <Card className="p-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <form
                onSubmit={handleSearchSubmit}
                className="lg:col-span-6 flex flex-col sm:flex-row gap-2 sm:items-end"
              >
                <div className="flex-1 space-y-1">
                  <Label htmlFor="admin-bookings-search">Search</Label>
                  <SearchSuggestInput
                    id="admin-bookings-search"
                    value={searchInput}
                    onChange={setSearchInput}
                    fetchSuggestions={fetchBookingSuggestions}
                    onSelectSuggestion={(suggestion) => {
                      if (suggestion.href) {
                        router.push(suggestion.href);
                      } else {
                        navigateWithFilters({
                          q: suggestion.value ?? suggestion.label,
                          page: 1,
                        });
                      }
                    }}
                    placeholder="Client or photographer name"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={isNavigating}
                  className="min-h-[40px]"
                >
                  Search
                </Button>
              </form>

              <div className="lg:col-span-3 space-y-1">
                <Label htmlFor="admin-bookings-from">Event date from</Label>
                <Input
                  id="admin-bookings-from"
                  type="date"
                  value={filters.from}
                  disabled={isNavigating}
                  onChange={(e) =>
                    navigateWithFilters({ from: e.target.value, page: 1 })
                  }
                />
              </div>

              <div className="lg:col-span-3 space-y-1">
                <Label htmlFor="admin-bookings-to">Event date to</Label>
                <Input
                  id="admin-bookings-to"
                  type="date"
                  value={filters.to}
                  disabled={isNavigating}
                  onChange={(e) =>
                    navigateWithFilters({ to: e.target.value, page: 1 })
                  }
                />
              </div>
            </div>

            {hasActiveFilters && (
              <div className="pt-3 mt-3 border-t border-[#CFCFCB] flex flex-wrap items-center justify-between gap-2 text-xs font-sans text-slate tabular-nums">
                <span>
                  Active filters applied
                  {filters.q ? ` · Search: "${filters.q}"` : ""}
                  {filters.from ? ` · From ${filters.from}` : ""}
                  {filters.to ? ` · To ${filters.to}` : ""}
                </span>
                <Button
                  type="button"
                  variant="quiet"
                  size="sm"
                  onClick={handleResetFilters}
                  disabled={isNavigating}
                >
                  Clear filters
                </Button>
              </div>
            )}
          </Card>

          {/* List state */}
          {items.length === 0 ? (
            page > 1 && totalCount > 0 ? (
              <EmptyState
                message={`No bookings on page ${page}.`}
                actionLabel="Return to page 1"
                onAction={() => navigateWithFilters({ page: 1 })}
              />
            ) : (
              <EmptyState
                message={
                  hasActiveFilters
                    ? "No bookings match the current search or filters."
                    : "No bookings have been created yet."
                }
                actionLabel={hasActiveFilters ? "Clear filters" : undefined}
                onAction={hasActiveFilters ? handleResetFilters : undefined}
              />
            )
          ) : (
            <div
              className={`space-y-4 transition-opacity duration-200 ${
                isNavigating ? "opacity-60" : "opacity-100"
              }`}
              aria-busy={isNavigating}
            >
              {items.map((item) => {
                const statusVariant = bookingStatusChipVariant(item.status);
                const statusLabel = formatBookingStatusLabel(item.status);

                return (
                  <Card key={item.id} className="p-6 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-display text-[24px] leading-tight text-midnight break-words">
                            {item.eventType}
                          </h3>
                          <Chip variant={statusVariant} dot>
                            {statusLabel}
                          </Chip>
                          {item.sourceGigId && (
                            <Chip variant="neutral" size="sm">
                              From gig
                            </Chip>
                          )}
                        </div>

                        <p className="font-sans text-xs text-slate tabular-nums">
                          Client: {item.clientName}
                          {item.clientBusinessName &&
                          item.clientBusinessName !== item.clientName
                            ? ` (${item.clientBusinessName})`
                            : ""}{" "}
                          · Photographer: {item.photographerName} ·{" "}
                          {item.location}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <Link href={`/admin/bookings/${item.id}`} tabIndex={-1}>
                          <Button variant="secondary" size="md">
                            View details
                          </Button>
                        </Link>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#CFCFCB] flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 text-xs font-sans text-slate tabular-nums">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                        <span>
                          Event date:{" "}
                          {formatIsoDateHuman(item.eventDate, "short")}
                        </span>
                        {item.amountKind === "package" ? (
                          <span>
                            Package: {item.packageName ?? "Linked package"} ·{" "}
                            <strong className="text-midnight font-medium">
                              {formatPkr(item.displayAmountPkr)}
                            </strong>
                          </span>
                        ) : item.amountKind === "budget" ? (
                          <span>
                            Budget:{" "}
                            <strong className="text-midnight font-medium">
                              {formatPkr(item.displayAmountPkr)}
                            </strong>
                          </span>
                        ) : (
                          <span>Budget: Not set</span>
                        )}
                      </div>

                      <span>Created: {formatDateTime(item.createdAt)}</span>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <nav
              aria-label="Bookings pagination"
              className="pt-4 border-t border-[#CFCFCB] flex flex-wrap items-center justify-between gap-3"
            >
              <span className="font-sans text-xs text-slate tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1 || isNavigating}
                  onClick={() => navigateWithFilters({ page: page - 1 })}
                  className="min-h-[44px] sm:min-h-[32px]"
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages || isNavigating}
                  onClick={() => navigateWithFilters({ page: page + 1 })}
                  className="min-h-[44px] sm:min-h-[32px]"
                >
                  Next
                </Button>
              </div>
            </nav>
          )}
        </div>
      </Tabs>
    </div>
  );
}
