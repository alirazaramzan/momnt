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
  Label,
  Select,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import {
  GIG_STATUS_TABS,
  adminGigStatusChip,
  adminGigTabLabel,
  buildAdminGigsQueryString,
  type AdminGigsFilters,
  type AdminGigsListData,
  type GigStatusTab,
} from "@/lib/validators/admin-gigs";
import { formatIsoDateHuman } from "@/lib/validators/booking";
import {
  GIG_CITIES,
  GIG_EVENT_TYPES,
  formatPkrRange,
} from "@/lib/validators/gigs";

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

export function AdminGigsClient({ initial }: { initial: AdminGigsListData }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isNavigating, startTransition] = useTransition();

  const { filters, items, counts, totalCount, page, pageSize, totalPages } =
    initial;

  const [searchInput, setSearchInput] = useState(filters.q);

  const navigateWithFilters = (overrides: Partial<AdminGigsFilters>) => {
    const next: AdminGigsFilters = {
      q: overrides.q !== undefined ? overrides.q : filters.q,
      status: overrides.status ?? filters.status,
      city: overrides.city ?? filters.city,
      eventType: overrides.eventType ?? filters.eventType,
      page: overrides.page ?? 1,
    };
    const qs = buildAdminGigsQueryString(next);
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  };

  const fetchGigSuggestions = useCallback(
    async (query: string, signal: AbortSignal): Promise<SearchSuggestionItem[]> => {
      const res = await fetch(
        `/api/admin/suggestions?scope=gigs&q=${encodeURIComponent(query)}`,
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
    filters.city !== "all" ||
    filters.eventType !== "all";

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, totalCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans text-lg font-semibold text-midnight tabular-nums">
          All gigs ({counts.all})
        </h2>
        <span className="font-sans text-xs text-slate tabular-nums">
          {totalCount === 0
            ? "0 matching gigs"
            : items.length === 0
            ? `${totalCount} matching ${totalCount === 1 ? "gig" : "gigs"}`
            : `Showing ${rangeStart}–${rangeEnd} of ${totalCount}`}
        </span>
      </div>

      {/* Status filter tabs */}
      <Tabs
        value={filters.status}
        onValueChange={(value) =>
          navigateWithFilters({ status: value as GigStatusTab, page: 1 })
        }
      >
        <TabsList>
          {GIG_STATUS_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {adminGigTabLabel(tab)} ({counts[tab]})
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="pt-4 space-y-4">
          {/* Search, city, and event type filters */}
          <Card className="p-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <form
                onSubmit={handleSearchSubmit}
                className="lg:col-span-6 flex flex-col sm:flex-row gap-2 sm:items-end"
              >
                <div className="flex-1 space-y-1">
                  <Label htmlFor="admin-gigs-search">Search</Label>
                  <SearchSuggestInput
                    id="admin-gigs-search"
                    value={searchInput}
                    onChange={setSearchInput}
                    fetchSuggestions={fetchGigSuggestions}
                    onSelectSuggestion={(suggestion) => {
                      if (suggestion.href) {
                        router.push(suggestion.href);
                      } else {
                        navigateWithFilters({ q: suggestion.value ?? suggestion.label, page: 1 });
                      }
                    }}
                    placeholder="Gig title or poster name"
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
                <Label htmlFor="admin-gigs-city">City</Label>
                <Select
                  id="admin-gigs-city"
                  value={filters.city}
                  disabled={isNavigating}
                  onChange={(e) =>
                    navigateWithFilters({ city: e.target.value, page: 1 })
                  }
                >
                  <option value="all">All cities</option>
                  {GIG_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="lg:col-span-3 space-y-1">
                <Label htmlFor="admin-gigs-event-type">Event type</Label>
                <Select
                  id="admin-gigs-event-type"
                  value={filters.eventType}
                  disabled={isNavigating}
                  onChange={(e) =>
                    navigateWithFilters({ eventType: e.target.value, page: 1 })
                  }
                >
                  <option value="all">All event types</option>
                  {GIG_EVENT_TYPES.map((eventType) => (
                    <option key={eventType} value={eventType}>
                      {eventType}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="pt-3 mt-3 border-t border-[#CFCFCB] flex flex-wrap items-center justify-between gap-2 text-xs font-sans text-slate">
                <span>
                  Active filters applied
                  {filters.q ? ` · Search: "${filters.q}"` : ""}
                  {filters.city !== "all" ? ` · City: ${filters.city}` : ""}
                  {filters.eventType !== "all"
                    ? ` · Event: ${filters.eventType}`
                    : ""}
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
                message={`No gigs on page ${page}.`}
                actionLabel="Return to page 1"
                onAction={() => navigateWithFilters({ page: 1 })}
              />
            ) : (
              <EmptyState
                message={
                  hasActiveFilters
                    ? "No gigs match the current search or filters."
                    : "No gigs have been posted yet."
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
                const chip = adminGigStatusChip(item.status);

                return (
                  <Card key={item.id} className="p-6 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-display text-[24px] leading-tight text-midnight break-words">
                            {item.title}
                          </h3>
                          <Chip variant={chip.variant} dot>
                            {chip.label}
                          </Chip>
                        </div>

                        <p className="font-sans text-xs text-slate tabular-nums">
                          Poster: {item.posterName}
                          {item.posterBusinessName &&
                          item.posterBusinessName !== item.posterName
                            ? ` (${item.posterBusinessName})`
                            : ""}{" "}
                          · {item.eventType} · {item.city}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <Link href={`/admin/gigs/${item.id}`} tabIndex={-1}>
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
                        <span>
                          Budget:{" "}
                          <strong className="text-midnight font-medium">
                            {formatPkrRange(item.budgetMin, item.budgetMax)}
                          </strong>
                        </span>
                        <span>
                          Bids: {item.bidCount}{" "}
                          {item.bidCount === 1 ? "bid" : "bids"}
                        </span>
                      </div>

                      <span>Deadline: {formatDateTime(item.bidDeadline)}</span>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <nav
              aria-label="Gigs pagination"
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
