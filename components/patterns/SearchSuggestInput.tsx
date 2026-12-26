"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface SearchSuggestionItem {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
  /** Value placed in the input when selected (defaults to `label`). */
  value?: string;
  /** Optional direct href if the parent wants click-through navigation. */
  href?: string;
}

export interface SearchSuggestInputProps {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectSuggestion?: (item: SearchSuggestionItem) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Synchronous suggestions filtered instantaneously as the user types. */
  staticSuggestions?: readonly SearchSuggestionItem[];
  /** Async fetcher for server-backed suggestions (debounced, abort-safe). */
  fetchSuggestions?: (
    query: string,
    signal: AbortSignal
  ) => Promise<SearchSuggestionItem[]>;
  /** Minimum trimmed characters required before async suggestions run. */
  minChars?: number;
  /** Show matching static suggestions on focus even when input is empty. */
  showOnEmptyFocus?: boolean;
  /** Renders a bare `<input>` (used to preserve custom hero search bar layout). */
  bare?: boolean;
  type?: "search" | "text";
  inputClassName?: string;
  containerClassName?: string;
  dropdownClassName?: string;
  maxResults?: number;
}

export function SearchSuggestInput({
  id,
  name,
  value,
  onChange,
  onSelectSuggestion,
  placeholder,
  disabled = false,
  staticSuggestions,
  fetchSuggestions,
  minChars = 1,
  showOnEmptyFocus = false,
  bare = false,
  type = "search",
  inputClassName,
  containerClassName,
  dropdownClassName,
  maxResults = 6,
}: SearchSuggestInputProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const fetchRef = useRef(fetchSuggestions);

  useEffect(() => {
    fetchRef.current = fetchSuggestions;
  }, [fetchSuggestions]);

  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [asyncState, setAsyncState] = useState<{
    query: string;
    items: SearchSuggestionItem[];
  }>({ query: "", items: [] });

  const trimmed = value.trim();

  // Instant client-side filtering for static suggestions
  const filteredStatic = useMemo(() => {
    if (!staticSuggestions || staticSuggestions.length === 0) return [];
    if (!trimmed) {
      return showOnEmptyFocus ? staticSuggestions.slice(0, maxResults) : [];
    }
    const q = trimmed.toLowerCase();
    const startsWith: SearchSuggestionItem[] = [];
    const contains: SearchSuggestionItem[] = [];
    for (const item of staticSuggestions) {
      const hayLabel = item.label.toLowerCase();
      const haySub = (item.sublabel ?? "").toLowerCase();
      if (hayLabel.startsWith(q)) {
        startsWith.push(item);
      } else if (hayLabel.includes(q) || haySub.includes(q)) {
        contains.push(item);
      }
    }
    return [...startsWith, ...contains].slice(0, maxResults);
  }, [staticSuggestions, trimmed, showOnEmptyFocus, maxResults]);

  // Debounced server-backed suggestions (updates state only inside async callback)
  useEffect(() => {
    if (!fetchRef.current || !focused || trimmed.length < minChars) {
      return;
    }

    const controller = new AbortController();
    const currentQuery = trimmed;

    const timer = window.setTimeout(async () => {
      try {
        const results = await fetchRef.current?.(currentQuery, controller.signal);
        if (!controller.signal.aborted) {
          setAsyncState({
            query: currentQuery,
            items: (results ?? []).slice(0, maxResults),
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setAsyncState({ query: currentQuery, items: [] });
        }
      }
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, focused, minChars, maxResults]);

  const asyncActive = Boolean(fetchSuggestions) && focused && trimmed.length >= minChars;
  const isLoading = asyncActive && asyncState.query !== trimmed;
  const asyncItems =
    asyncActive && asyncState.query === trimmed ? asyncState.items : [];

  const items = fetchSuggestions ? asyncItems : filteredStatic;
  const shouldOpen =
    focused &&
    !dismissed &&
    !disabled &&
    (items.length > 0 || isLoading);

  // Close on outside click
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setFocused(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const chooseItem = (item: SearchSuggestionItem) => {
    const nextVal = item.value ?? item.label;
    onChange(nextVal);
    setDismissed(true);
    setFocused(false);
    setActiveIndex(-1);
    onSelectSuggestion?.(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!shouldOpen || items.length === 0) {
      if (e.key === "Escape") {
        setDismissed(true);
        setActiveIndex(-1);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && items[activeIndex]) {
      e.preventDefault();
      chooseItem(items[activeIndex]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setDismissed(true);
      setActiveIndex(-1);
    }
  };

  const sharedInputProps = {
    id,
    name,
    type,
    value,
    disabled,
    placeholder,
    autoComplete: "off",
    role: "combobox" as const,
    "aria-autocomplete": "list" as const,
    "aria-expanded": shouldOpen,
    "aria-controls": listboxId,
    "aria-activedescendant":
      shouldOpen && activeIndex >= 0 && items[activeIndex]
        ? `${listboxId}-opt-${activeIndex}`
        : undefined,
    onFocus: () => {
      setFocused(true);
      setDismissed(false);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange(e.target.value);
      setFocused(true);
      setDismissed(false);
      setActiveIndex(-1);
    },
    onKeyDown: handleKeyDown,
  };

  return (
    <div ref={containerRef} className={cn("relative w-full", containerClassName)}>
      {bare ? (
        <input {...sharedInputProps} className={inputClassName} />
      ) : (
        <Input {...sharedInputProps} className={inputClassName} />
      )}

      {shouldOpen && (
        <div
          id={listboxId}
          role="listbox"
          className={cn(
            "absolute left-0 right-0 top-full z-50 mt-1 rounded-[4px] border border-border bg-card text-foreground shadow-menu overflow-hidden",
            dropdownClassName
          )}
        >
          {isLoading && items.length === 0 ? (
            <div className="px-3 py-2.5 font-sans text-xs text-slate">
              Finding suggestions...
            </div>
          ) : (
            <ul className="divide-y divide-border/60 max-h-72 overflow-y-auto">
              {items.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={item.id}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isActive}
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        // Prevent input blur before selection fires
                        e.preventDefault();
                        chooseItem(item);
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={cn(
                        "w-full text-left px-3 py-2.5 min-h-[40px] flex items-center justify-between gap-2 transition-colors cursor-pointer",
                        isActive ? "bg-blush/80" : "hover:bg-blush/50"
                      )}
                    >
                      <div className="min-w-0">
                        <p className="font-sans text-sm font-medium text-midnight truncate">
                          {item.label}
                        </p>
                        {item.sublabel && (
                          <p className="font-sans text-xs text-slate truncate tabular-nums">
                            {item.sublabel}
                          </p>
                        )}
                      </div>
                      {item.badge && (
                        <span className="shrink-0 rounded-full border border-border px-2 py-0.5 font-sans text-[11px] font-medium text-slate">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
