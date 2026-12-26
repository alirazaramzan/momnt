"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import type {
  AdminQueueData,
  AdminQueueItem,
  QueueStatusTab,
} from "@/lib/verification/admin-queries";

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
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

function categoryChip(category: AdminQueueItem["queueCategory"]): {
  label: string;
  variant: "verified" | "brass-outline" | "alert" | "neutral";
} {
  switch (category) {
    case "pending":
      return { label: "Pending", variant: "brass-outline" };
    case "under_review":
      return { label: "Under review", variant: "brass-outline" };
    case "more_info_requested":
      return { label: "More info requested", variant: "neutral" };
    case "verified":
      return { label: "Verified", variant: "verified" };
    case "rejected":
      return { label: "Rejected", variant: "alert" };
  }
}

function defaultTabForQueue(counts: AdminQueueData["counts"]): QueueStatusTab {
  if (counts.pending > 0) return "pending";
  if (counts.under_review > 0) return "under_review";
  return "all";
}

export function AdminQueueClient({ initial }: { initial: AdminQueueData }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<QueueStatusTab>(() =>
    defaultTabForQueue(initial.counts)
  );
  const [searchQuery, setSearchQuery] = useState("");

  const queueSuggestions = useMemo<SearchSuggestionItem[]>(() => {
    return initial.items.map((item) => {
      const chip = categoryChip(item.queueCategory);
      return {
        id: item.id,
        label: item.applicantName,
        sublabel: [
          item.city ?? "City not set",
          item.specializations.slice(0, 2).join(", "),
        ]
          .filter(Boolean)
          .join(" · "),
        badge: chip.label,
        value: item.applicantName,
        href: `/admin/verification/${item.id}`,
      };
    });
  }, [initial.items]);

  const filteredItems = useMemo(() => {
    const byTab =
      activeTab === "all"
        ? initial.items
        : initial.items.filter((item) => item.queueCategory === activeTab);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter((item) => {
      return (
        item.applicantName.toLowerCase().includes(q) ||
        (item.city ?? "").toLowerCase().includes(q) ||
        item.specializations.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [activeTab, initial.items, searchQuery]);

  const openCount = initial.counts.pending + initial.counts.under_review;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans text-lg font-semibold text-midnight tabular-nums">
          Open requests ({openCount})
        </h2>
        <span className="font-sans text-xs text-slate">
          Target SLA: 48 hours
        </span>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as QueueStatusTab)}
      >
        <TabsList>
          <TabsTrigger value="pending">
            Pending ({initial.counts.pending})
          </TabsTrigger>
          <TabsTrigger value="under_review">
            Under review ({initial.counts.under_review})
          </TabsTrigger>
          <TabsTrigger value="more_info_requested">
            More info ({initial.counts.more_info_requested})
          </TabsTrigger>
          <TabsTrigger value="verified">
            Verified ({initial.counts.verified})
          </TabsTrigger>
          <TabsTrigger value="rejected">
            Rejected ({initial.counts.rejected})
          </TabsTrigger>
          <TabsTrigger value="all">All ({initial.counts.all})</TabsTrigger>
        </TabsList>

        <div className="pt-4 space-y-4">
          <Card className="p-4">
            <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
              <div className="flex-1 space-y-1">
                <Label htmlFor="admin-queue-search">Search</Label>
                <SearchSuggestInput
                  id="admin-queue-search"
                  value={searchQuery}
                  onChange={setSearchQuery}
                  staticSuggestions={queueSuggestions}
                  onSelectSuggestion={(suggestion) => {
                    if (suggestion.href) {
                      router.push(suggestion.href);
                    }
                  }}
                  placeholder="Applicant name, city, or specialisation"
                />
              </div>
              {searchQuery.trim() && (
                <Button
                  type="button"
                  variant="quiet"
                  size="md"
                  onClick={() => setSearchQuery("")}
                >
                  Clear
                </Button>
              )}
            </div>
          </Card>

          {filteredItems.length === 0 ? (
            <EmptyState
              message={
                searchQuery.trim()
                  ? "No verification requests match that search."
                  : activeTab === "all"
                  ? "No verification requests have been submitted yet."
                  : `No verification requests in "${activeTab.replaceAll("_", " ")}".`
              }
              actionLabel={
                searchQuery.trim()
                  ? "Clear search"
                  : activeTab !== "all"
                  ? "View all requests"
                  : undefined
              }
              onAction={
                searchQuery.trim()
                  ? () => setSearchQuery("")
                  : activeTab !== "all"
                  ? () => setActiveTab("all")
                  : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              {filteredItems.map((item, index) => {
                const chip = categoryChip(item.queueCategory);
                const isActionable =
                  item.status === "pending" || item.status === "under_review";
                return (
                  <Card key={item.id} className="p-6 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-display text-[24px] leading-tight text-midnight">
                            {item.applicantName}
                          </h3>
                          <Chip variant={chip.variant} dot>
                            {chip.label}
                          </Chip>
                          <Chip variant="neutral" size="sm">
                            {item.roleRequested === "vendor"
                              ? "Vendor"
                              : "Photographer"}
                          </Chip>
                        </div>

                        <p className="font-sans text-xs text-slate tabular-nums">
                          {[
                            item.city ?? "City not set",
                            item.specializations.length > 0
                              ? `Specialisations: ${item.specializations.join(", ")}`
                              : null,
                            item.yearsExperience !== null
                              ? `${item.yearsExperience} yrs experience`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>

                        {item.bio && (
                          <p className="font-sans text-sm text-slate pt-1 max-w-xl line-clamp-2">
                            {item.bio}
                          </p>
                        )}

                        {item.adminNote && (
                          <p className="font-sans text-xs text-midnight pt-1">
                            Reviewer note: {item.adminNote}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <Link
                          href={`/admin/verification/${item.id}`}
                          tabIndex={-1}
                        >
                          <Button
                            variant={
                              isActionable && index === 0
                                ? "primary"
                                : "secondary"
                            }
                            size="md"
                          >
                            {isActionable ? "Open review" : "View record"}
                          </Button>
                        </Link>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#CFCFCB] flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-sans text-slate tabular-nums">
                      <span>
                        Submitted: {formatDateTime(item.createdAt)}
                      </span>
                      <span>
                        CNIC:{" "}
                        {item.hasCnicFront && item.hasCnicBack
                          ? "Front and back uploaded"
                          : "Incomplete"}
                      </span>
                      <span>
                        Portfolio: {item.portfolioCount}{" "}
                        {item.portfolioCount === 1 ? "photo" : "photos"}
                      </span>
                      {item.reviewedAt && (
                        <span>
                          Decided by {item.reviewerName ?? "Admin"} on{" "}
                          {formatDateTime(item.reviewedAt)}
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </Tabs>
    </div>
  );
}
