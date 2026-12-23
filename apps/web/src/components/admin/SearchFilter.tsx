"use client";

import { useEffect, useState } from "react";
import { Chip } from "@/components/ui/Choice";
import { SearchIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

export type FilterOption = { value: string; label: string; count?: number };

/**
 * Search field (3.20) plus filter chips (2.11) for admin lists, e.g. All ([n]) / Self pickup /
 * Drive-in / Scheduled. Typing is debounced (300 ms) before `onSearch` fires.
 */
export function SearchFilter({ searchLabel = "Search", placeholder, onSearch, filters, activeFilter, onFilter, className, debounceMs = 300 }: {
  searchLabel?: string;
  placeholder?: string;
  onSearch?: (query: string) => void;
  filters?: FilterOption[];
  activeFilter?: string;
  onFilter?: (value: string) => void;
  className?: string;
  debounceMs?: number;
}) {
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!onSearch) return;
    const id = window.setTimeout(() => onSearch(query.trim()), debounceMs);
    return () => window.clearTimeout(id);
  }, [query, onSearch, debounceMs]);

  return (
    <div className={cn("flex flex-col gap-3 md:flex-row md:items-center md:justify-between", className)}>
      {filters && onFilter ? (
        <div role="group" aria-label="Filters" className="-mx-1 flex gap-2 overflow-x-auto px-1 pt-1.5 pb-1.5">
          {filters.map((f) => (
            <Chip key={f.value} selected={activeFilter === f.value} onClick={() => onFilter(f.value)} count={f.count}>
              {f.label}
            </Chip>
          ))}
        </div>
      ) : null}
      {onSearch ? (
        <div className="relative md:w-[280px]">
          <label className="sr-only" htmlFor="admin-search">{searchLabel}</label>
          <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-grey" />
          <input
            id="admin-search"
            type="search"
            value={query}
            placeholder={placeholder}
            onChange={(e) => setQuery(e.target.value)}
            className="h-12 w-full rounded-md border border-line bg-white pr-4 pl-10 text-body text-ink outline-none placeholder:text-muted focus:border-2 focus:border-brand-green"
          />
        </div>
      ) : null}
    </div>
  );
}
