"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, useEffect, type CSSProperties } from "react";
import { OrderableFoodCard } from "@/components/cart/OrderableFoodCard";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { EmptyState } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { BagIcon, CartIcon, ClockIcon, CloseIcon, InfoIcon, PlusIcon, SearchIcon, StarIcon, UtensilsIcon } from "@/components/ui/icons";
import { useRestaurant } from "@/hooks/useSiteData";
import { useCartCount, useHydrated } from "@/lib/cart";
import { cn } from "@/lib/cn";
import { isMrp, toPaise } from "@/lib/menu";
import type { MenuCategory, MenuItemSummary, RestaurantInfo } from "@/lib/types";

type DietFilter = "all" | "veg" | "nonveg";
type SortKey = "recommended" | "price-low" | "price-high" | "name";

const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: "recommended", label: "Sort: Recommended" },
  { value: "price-low", label: "Price: low to high" },
  { value: "price-high", label: "Price: high to low" },
  { value: "name", label: "Name: A–Z" },
];

/**
 * The pickup notice, from the ordering settings the restaurant has published. It never claims a mode that
 * is switched off; delivery is not offered, so it is always "coming soon". Before the settings have loaded
 * (or if they cannot be read) it only says what is true in every configuration.
 */
export function orderingNotice(ordering: RestaurantInfo["ordering"] | undefined): string {
  if (!ordering) return "Pickup orders only. Delivery coming soon.";
  const modes = [ordering.selfPickup ? "Self Pickup" : null, ordering.driveIn ? "Drive-in Pickup" : null].filter(Boolean);
  if (!ordering.acceptingOrders || modes.length === 0) return "Online ordering is not open right now. You can still browse the menu.";
  return `${modes.join(" & ")}. Delivery coming soon.`;
}

/** Small veg / non-veg mark for the filter chips (decorative: the chip text says which it is). */
function DietDot({ veg }: { veg: boolean }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex size-3.5 items-center justify-center rounded-[3px] border-[1.5px] bg-white", veg ? "border-veg" : "border-nonveg")}>
      <span className={cn("size-1.5 rounded-full", veg ? "bg-veg" : "bg-nonveg")} />
    </span>
  );
}

const stagger = (n: number) => ({ "--stagger": Math.min(n, 5) }) as CSSProperties;

/**
 * Menu browser (Menu – Desktop / Menu – Mobile). Categories are links (/menu/[slug]); search,
 * diet chips, "Available now" and sorting filter the loaded items instantly in the browser and
 * combine with each other and with the category.
 */
export function MenuBrowser({ categories, items, activeCategory }: {
  categories: MenuCategory[];
  items: MenuItemSummary[];
  activeCategory: MenuCategory | null;
}) {
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [diet, setDiet] = useState<DietFilter>("all");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [bestsellersOnly, setBestsellersOnly] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [newOnly, setNewOnly] = useState(false);
  // Each of these chips is shown only when the menu actually marks such dishes.
  const has = useMemo(() => ({
    bestsellers: items.some((i) => i.bestseller), featured: items.some((i) => i.featured), fresh: items.some((i) => i.newArrival),
  }), [items]);
  const [sort, setSort] = useState<SortKey>("recommended");
  const searchRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLElement>(null);
  const restaurant = useRestaurant();

  useEffect(() => {
    if (params.get("search") === "1") searchRef.current?.focus();
  }, [params]);

  // Many categories: bring the current one into view in the sideways chip row (never scrolls the page itself).
  const activeSlug = activeCategory?.slug;
  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  }, [activeSlug]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter(
      (i) =>
        (!q || i.name.toLowerCase().includes(q) || (i.description ?? "").toLowerCase().includes(q)) &&
        (diet === "all" || (diet === "veg" ? i.dietType === "VEG" : i.dietType !== "VEG")) &&
        (!availableOnly || i.available) &&
        (!bestsellersOnly || !!i.bestseller) &&
        (!featuredOnly || i.featured) &&
        (!newOnly || !!i.newArrival),
    );
    if (sort === "recommended") return list; // API order: category order, featured first
    // Items sold at MRP have no amount to compare, so they come last in both price orders.
    return [...list].sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : isMrp(a.price) !== isMrp(b.price) ? (isMrp(a.price) ? 1 : -1) : sort === "price-low" ? toPaise(a.price) - toPaise(b.price) : toPaise(b.price) - toPaise(a.price),
    );
  }, [items, query, diet, availableOnly, bestsellersOnly, featuredOnly, newOnly, sort]);

  const flagged = bestsellersOnly || featuredOnly || newOnly;
  const filtersActive = query.trim() !== "" || diet !== "all" || availableOnly || flagged;
  const clearChips = () => { setDiet("all"); setAvailableOnly(false); setBestsellersOnly(false); setFeaturedOnly(false); setNewOnly(false); };
  const clear = () => { setQuery(""); clearChips(); };
  const descriptionOf = (slug: string) => categories.find((c) => c.slug === slug)?.description ?? null;

  // Group by category when showing the whole menu in recommended order.
  const groups = useMemo(() => {
    if (activeCategory || sort !== "recommended") return [{ key: "all", title: activeCategory?.name ?? "All dishes", items: filtered }];
    const map = new Map<string, { key: string; title: string; items: MenuItemSummary[] }>();
    for (const i of filtered) {
      if (!map.has(i.categorySlug)) map.set(i.categorySlug, { key: i.categorySlug, title: i.categoryName, items: [] });
      map.get(i.categorySlug)!.items.push(i);
    }
    return [...map.values()];
  }, [filtered, activeCategory, sort]);

  if (items.length === 0) {
    return (
      <EmptyState
        className="my-6"
        icon={<UtensilsIcon />}
        title={activeCategory ? `No dishes in ${activeCategory.name} yet` : "Our menu is being prepared"}
        description="Dishes and prices will appear here soon. Please check back later."
        action={activeCategory ? <Link href="/menu" className="font-semibold text-brand-green hover:underline">See the full menu</Link> : undefined}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-8">
      {/* Toolbar */}
      {/* One row from 1280px (as designed for 1440). At 1024–1279 the row does not fit, so search + sort
          share the first row and the filter chips wrap to a full-width second row. On phones the chips wrap
          onto a second line instead of scrolling sideways, so every filter is visible. */}
      <div className="animate-rise-in flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-3 xl:flex-nowrap">
        <div className="relative lg:min-w-0 lg:flex-1 xl:w-[360px] xl:flex-none">
          <label htmlFor="menu-search" className="sr-only">Search dishes</label>
          <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-soft" />
          <input
            ref={searchRef}
            id="menu-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes..."
            autoComplete="off"
            enterKeyHint="search"
            className="h-12 w-full rounded-full border border-line bg-white pr-12 pl-11 text-body text-ink shadow-sm transition-[border-color,box-shadow] duration-200 outline-none placeholder:text-muted focus:border-brand-green focus:shadow-md focus:ring-1 focus:ring-inset focus:ring-brand-green [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); searchRef.current?.focus(); }}
              className="animate-pop-in absolute top-1/2 right-1 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-ink-soft transition-colors hover:text-ink active:bg-cream">
              <CloseIcon size={18} />
            </button>
          ) : null}
        </div>
        <div role="group" aria-label="Filters" className="flex flex-wrap gap-x-2 gap-y-3 py-1.5 lg:order-last lg:w-full lg:gap-3 lg:py-0 xl:order-none xl:w-auto">
          <Chip selected={diet === "all" && !availableOnly && !flagged} onClick={clearChips}>Any diet</Chip>
          <Chip selected={diet === "veg"} onClick={() => setDiet(diet === "veg" ? "all" : "veg")}><DietDot veg />Veg only</Chip>
          <Chip selected={diet === "nonveg"} onClick={() => setDiet(diet === "nonveg" ? "all" : "nonveg")}><DietDot veg={false} />Non-veg</Chip>
          <Chip selected={availableOnly} onClick={() => setAvailableOnly(!availableOnly)}><ClockIcon size={14} />Available now</Chip>
          {has.featured ? <Chip selected={featuredOnly} onClick={() => setFeaturedOnly(!featuredOnly)}><StarIcon size={14} />Featured</Chip> : null}
          {has.fresh ? <Chip selected={newOnly} onClick={() => setNewOnly(!newOnly)}><PlusIcon size={14} />New</Chip> : null}
          {has.bestsellers ? <Chip selected={bestsellersOnly} onClick={() => setBestsellersOnly(!bestsellersOnly)}><StarIcon size={14} />Bestsellers</Chip> : null}
        </div>
        <div className="lg:ml-auto lg:w-[220px] lg:shrink-0">
          <Select id="menu-sort" label="Sort dishes" hideLabel variant="pill" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} options={SORTS} />
        </div>
      </div>
      {/* Mobile / tablet: category chips (the names configured by the restaurant) + pickup notice */}
      <nav ref={chipsRef} aria-label="Menu categories" className="-mx-(--gutter) flex snap-x scroll-px-(--gutter) gap-2 overflow-x-auto scroll-smooth px-(--gutter) py-1.5 [scrollbar-width:none] lg:hidden">
        <CategoryChip href="/menu" active={!activeCategory}>All</CategoryChip>
        {categories.map((c) => <CategoryChip key={c.id} href={`/menu/${c.slug}`} active={activeCategory?.id === c.id}>{c.name}</CategoryChip>)}
      </nav>
      <p className="flex items-center gap-2.5 rounded-lg border border-brand-green/15 bg-brand-green-soft px-3.5 py-2.5 text-body-sm text-ink md:hidden">
        <BagIcon size={18} className="shrink-0 text-brand-green" />
        {orderingNotice(restaurant?.ordering)}
      </p>
      <div className="flex gap-8">
        {/* Desktop category side nav (3.22) */}
        <nav aria-label="Menu categories" className="hidden max-h-[calc(100dvh-8rem)] w-60 shrink-0 self-start overflow-y-auto rounded-xl border border-line bg-white px-3 py-4 shadow-sm lg:sticky lg:top-28 lg:block">
          <p className="eyebrow px-3 pb-2 text-muted">Categories</p>
          <ul className="flex flex-col gap-1">
            <li><SideLink href="/menu" active={!activeCategory}>All dishes</SideLink></li>
            {categories.map((c) => (
              <li key={c.id}><SideLink href={`/menu/${c.slug}`} active={activeCategory?.id === c.id}>{c.name}</SideLink></li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-8">
          {/* Screen readers hear the number of results, not every card, as filters change. */}
          <p className="sr-only" role="status">{filtered.length === 1 ? "1 dish" : `${filtered.length} dishes`}</p>
          {filtered.length === 0 ? (
            // "Available now" alone with nothing on: say that, not "no match". Otherwise the general no-match state.
            availableOnly && !flagged && !query.trim() && diet === "all" ? (
              <EmptyState
                icon={<ClockIcon />}
                title="No dishes are available right now"
                description="Everything here is currently unavailable. You can still browse the full list."
                action={<Button variant="outline" onClick={clear}>Show all dishes</Button>}
              />
            ) : (
              <EmptyState
                icon={<SearchIcon />}
                title="No dishes match your filters"
                description={query.trim() ? `Nothing matches “${query.trim()}”. Try another word or clear the filters.` : "Try another search or clear the filters."}
                action={filtersActive ? <Button variant="outline" onClick={clear}>Clear filters</Button> : undefined}
              />
            )
          ) : (
            groups.map((g) => (
              <section key={g.key} aria-labelledby={`cat-${g.key}`} className="flex flex-col gap-4 md:gap-6">
                <h2 id={`cat-${g.key}`} className="flex items-baseline gap-2 font-display text-h3 font-bold text-ink">
                  {g.title}
                  <span aria-hidden="true" className="font-sans text-caption font-normal text-muted">{g.items.length}</span>
                  <span className="sr-only">({g.items.length} dishes)</span>
                </h2>
                {descriptionOf(g.key === "all" ? activeCategory?.slug ?? "" : g.key) ? (
                  <p className="-mt-2 text-body-sm text-ink-soft md:-mt-4">{descriptionOf(g.key === "all" ? activeCategory?.slug ?? "" : g.key)}</p>
                ) : null}
                {/* Grid on tablet/desktop, compact rows on mobile (as designed) */}
                <div className="hidden gap-6 md:grid md:grid-cols-2 xl:grid-cols-3">
                  {g.items.map((i, n) => <div key={i.id} className="animate-rise-in stagger flex" style={stagger(n)}><OrderableFoodCard item={i} className="w-full" /></div>)}
                </div>
                <div className="flex flex-col gap-3 md:hidden">
                  {g.items.map((i, n) => <div key={i.id} className="animate-rise-in stagger" style={stagger(n)}><OrderableFoodCard layout="row" item={i} /></div>)}
                </div>
              </section>
            ))
          )}
          {/* Printed on the restaurant's menu. */}
          <p className="flex items-start gap-2 text-body-sm text-ink-soft"><InfoIcon size={16} className="mt-0.5 shrink-0 text-brand-green" />Selected items may require additional preparation time.</p>
        </div>
      </div>
      <MenuCartBar />
    </div>
  );
}

/**
 * Cart bar for phones and tablets, shown only while the cart has items (the desktop header already has the
 * cart). It is sticky, not fixed: it rides at the bottom of the screen while the menu scrolls and rests after
 * the last dish, so it never covers the footer. It shows the real item count only; prices are quoted by the
 * server on the cart page, so no total is shown here.
 */
function MenuCartBar() {
  const hydrated = useHydrated();
  const count = useCartCount();
  if (!hydrated || count === 0) return null;
  return (
    <div data-sticky-actions="lg"
      className="animate-rise-in sticky bottom-0 z-(--z-sticky) -mx-(--gutter) flex items-center gap-3 border-t border-line bg-white px-(--gutter) pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgb(0_0_0/0.08)] lg:hidden [@media(max-height:520px)]:static">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-green-soft text-brand-green"><CartIcon size={22} /></span>
      <p className="flex min-w-0 flex-1 flex-col" role="status">
        <span className="truncate text-label font-semibold text-ink">{count} {count === 1 ? "item" : "items"}</span>{" "}
        <span className="truncate text-caption text-ink-soft">in your cart</span>
      </p>
      <ButtonLink href="/cart" arrow className="shrink-0 px-5 active:scale-[0.98]">View Cart</ButtonLink>
    </div>
  );
}

function CategoryChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        // 33px chip as designed; an invisible ::before makes the tap area 44px.
        "relative inline-flex h-chip shrink-0 snap-start items-center rounded-full border px-4 text-label font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow] duration-200 before:absolute before:inset-x-0 before:-inset-y-[5.5px] before:content-['']",
        active ? "border-brand-green bg-brand-green text-white shadow-sm" : "border-line bg-white text-ink hover:border-brand-green hover:bg-brand-green-soft active:bg-brand-green-soft-hover",
      )}
    >
      {children}
    </Link>
  );
}

function SideLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn("block rounded-md px-3 py-2.5 text-body", active ? "bg-brand-green-soft text-brand-green" : "text-ink hover:bg-cream active:bg-line")}
    >
      {children}
    </Link>
  );
}
