"use client";

import React, { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  EmptyState,
  SearchSuggestInput,
  type SearchSuggestionItem,
} from "@/components/patterns";
import {
  Avatar,
  Button,
  Card,
  Chip,
  Label,
  Select,
  Tabs,
  TabsList,
  TabsTrigger,
  Toast,
} from "@/components/ui";
import { initials } from "@/lib/profiles/display";
import {
  buildAdminUsersQueryString,
  roleLabel,
  verificationChipMeta,
  type AdminUsersFilters,
  type AdminUsersListData,
  type UserRoleTab,
  type UserSortOption,
  type UserVerificationFilter,
} from "@/lib/validators/admin-users";

function formatDate(iso: string | null): string {
  if (!iso) return "Not recorded";
  try {
    return new Intl.DateTimeFormat("en-PK", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminUsersClient({
  initial,
  deletedNotice = false,
}: {
  initial: AdminUsersListData;
  deletedNotice?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isNavigating, startTransition] = useTransition();

  const { filters, items, counts, totalCount, page, pageSize, totalPages } =
    initial;

  const [searchInput, setSearchInput] = useState(filters.q);
  const [showDeletedToast, setShowDeletedToast] = useState(deletedNotice);

  useEffect(() => {
    if (!showDeletedToast) return;
    const timer = window.setTimeout(() => setShowDeletedToast(false), 5000);
    return () => window.clearTimeout(timer);
  }, [showDeletedToast]);

  const navigateWithFilters = (overrides: Partial<AdminUsersFilters>) => {
    const next: AdminUsersFilters = {
      q: overrides.q !== undefined ? overrides.q : filters.q,
      role: overrides.role ?? filters.role,
      verification: overrides.verification ?? filters.verification,
      sort: overrides.sort ?? filters.sort,
      page: overrides.page ?? 1,
    };
    const qs = buildAdminUsersQueryString(next);
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  };

  const fetchUserSuggestions = useCallback(
    async (query: string, signal: AbortSignal): Promise<SearchSuggestionItem[]> => {
      const res = await fetch(
        `/api/admin/suggestions?scope=users&q=${encodeURIComponent(query)}`,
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
    filters.role !== "all" ||
    filters.verification !== "all" ||
    filters.sort !== "newest";

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, totalCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans text-lg font-semibold text-midnight tabular-nums">
          Accounts ({counts.all})
        </h2>
        <span className="font-sans text-xs text-slate tabular-nums">
          {totalCount === 0
            ? "0 matching accounts"
            : items.length === 0
            ? `${totalCount} matching ${totalCount === 1 ? "account" : "accounts"}`
            : `Showing ${rangeStart}–${rangeEnd} of ${totalCount}`}
        </span>
      </div>

      {/* Role filter tabs matching Verification queue */}
      <Tabs
        value={filters.role}
        onValueChange={(value) =>
          navigateWithFilters({ role: value as UserRoleTab, page: 1 })
        }
      >
        <TabsList>
          <TabsTrigger value="all">All ({counts.all})</TabsTrigger>
          <TabsTrigger value="client">Client ({counts.client})</TabsTrigger>
          <TabsTrigger value="agency">Agency ({counts.agency})</TabsTrigger>
          <TabsTrigger value="photographer">
            Photographer ({counts.photographer})
          </TabsTrigger>
          <TabsTrigger value="vendor">Vendor ({counts.vendor})</TabsTrigger>
          <TabsTrigger value="admin">Admin ({counts.admin})</TabsTrigger>
        </TabsList>

        <div className="pt-4 space-y-4">
          {/* Search, verification filter & sort controls */}
          <Card className="p-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <form
                onSubmit={handleSearchSubmit}
                className="lg:col-span-6 flex flex-col sm:flex-row gap-2 sm:items-end"
              >
                <div className="flex-1 space-y-1">
                  <Label htmlFor="admin-users-search">Search</Label>
                  <SearchSuggestInput
                    id="admin-users-search"
                    value={searchInput}
                    onChange={setSearchInput}
                    fetchSuggestions={fetchUserSuggestions}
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
                    placeholder="Name, business name, or email"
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
                <Label htmlFor="admin-users-verification">
                  Verification status
                </Label>
                <Select
                  id="admin-users-verification"
                  value={filters.verification}
                  disabled={isNavigating}
                  onChange={(e) =>
                    navigateWithFilters({
                      verification: e.target.value as UserVerificationFilter,
                      page: 1,
                    })
                  }
                >
                  <option value="all">All statuses</option>
                  <option value="verified">Verified</option>
                  <option value="pending">Pending</option>
                  <option value="under_review">Under review</option>
                  <option value="rejected">Rejected</option>
                  <option value="none">Not submitted / N/A</option>
                </Select>
              </div>

              <div className="lg:col-span-3 space-y-1">
                <Label htmlFor="admin-users-sort">Sort by</Label>
                <Select
                  id="admin-users-sort"
                  value={filters.sort}
                  disabled={isNavigating}
                  onChange={(e) =>
                    navigateWithFilters({
                      sort: e.target.value as UserSortOption,
                      page: 1,
                    })
                  }
                >
                  <option value="newest">Newest joined</option>
                  <option value="name">Name (A to Z)</option>
                </Select>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="pt-3 mt-3 border-t border-[#CFCFCB] flex flex-wrap items-center justify-between gap-2 text-xs font-sans text-slate">
                <span>
                  Active filters applied
                  {filters.q ? ` · Search: "${filters.q}"` : ""}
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
                message={`No users on page ${page}.`}
                actionLabel="Return to page 1"
                onAction={() => navigateWithFilters({ page: 1 })}
              />
            ) : (
              <EmptyState
                message={
                  hasActiveFilters
                    ? "No user accounts match the current search or filters."
                    : "No user accounts have been registered yet."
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
                const verificationChip = verificationChipMeta(
                  item.verificationStatus,
                  item.verificationDecision
                );
                const isSelf = item.id === initial.currentAdminId;
                const secondaryMeta = [
                  item.email ?? "No email on record",
                  item.role === "agency" &&
                  item.businessName &&
                  item.businessName !== item.displayName
                    ? `Agency: ${item.businessName}`
                    : null,
                  item.city ?? "City not set",
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <Card key={item.id} className="p-6 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <Avatar
                          size="md"
                          src={item.avatarUrl ?? undefined}
                          alt={`Avatar for ${item.displayName}`}
                          fallback={initials(item.displayName)}
                        />
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h3 className="font-display text-[24px] leading-tight text-midnight break-words">
                              {item.displayName}
                            </h3>
                            <Chip variant="neutral" size="sm">
                              {roleLabel(item.role)}
                            </Chip>
                            {verificationChip && (
                              <Chip variant={verificationChip.variant} dot>
                                {verificationChip.label}
                              </Chip>
                            )}
                            {isSelf && (
                              <Chip variant="neutral" size="sm">
                                Your account
                              </Chip>
                            )}
                          </div>

                          <p className="font-sans text-xs text-slate tabular-nums break-all sm:break-normal">
                            {secondaryMeta}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <Link href={`/admin/users/${item.id}`} tabIndex={-1}>
                          <Button variant="secondary" size="md">
                            View details
                          </Button>
                        </Link>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#CFCFCB] flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 text-xs font-sans text-slate tabular-nums">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                        <span>Joined: {formatDate(item.createdAt)}</span>
                        <span>
                          Verification:{" "}
                          {verificationChip
                            ? verificationChip.label
                            : item.role === "photographer" ||
                              item.role === "vendor"
                            ? "Not submitted"
                            : "Not applicable"}
                        </span>
                      </div>

                      {item.latestVerificationRequestId && (
                        <Link
                          href={`/admin/verification/${item.latestVerificationRequestId}`}
                          className="text-midnight hover:underline underline-offset-4"
                        >
                          Open verification request
                        </Link>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <nav
              aria-label="Users pagination"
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

      <div
        className="fixed bottom-20 md:bottom-6 right-6 left-6 sm:left-auto z-50 flex justify-end"
        aria-live="polite"
      >
        {showDeletedToast && (
          <Toast
            variant="verified"
            title="Account deleted"
            description="The user account and its associated private files have been removed."
            onClose={() => setShowDeletedToast(false)}
          />
        )}
      </div>
    </div>
  );
}
