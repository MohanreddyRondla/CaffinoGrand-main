"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminPanel, StatCard } from "@/components/admin/AdminParts";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { SearchFilter } from "@/components/admin/SearchFilter";
import { DietMarker } from "@/components/food/DietMarker";
import { FoodImage } from "@/components/food/FoodImage";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Choice";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown, type DropdownItem } from "@/components/ui/Dropdown";
import { EmptyState } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { AlertIcon, CheckCircleIcon, PlusIcon, SearchIcon, SettingsIcon, StarIcon, TagIcon, UtensilsIcon } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import {
  adminMenuApi, DIET_LABEL,
  type AdminCategory, type AdminItem, type Availability, type ItemPage, type ItemSort, type MenuSummary,
} from "@/lib/admin-menu";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import { priceText } from "@/lib/menu";
import { hasPermission } from "@/lib/permissions";
import { CategoryDialog } from "./CategoryDialog";
import { ItemDrawer } from "./ItemDrawer";

const PAGE_SIZE = 25;

type View = Availability | "FEATURED" | "ARCHIVED";

const SORTS: { value: ItemSort; label: string }[] = [
  { value: "CATEGORY", label: "Menu order" },
  { value: "NAME", label: "Name (A to Z)" },
  { value: "PRICE_LOW", label: "Price: low to high" },
  { value: "PRICE_HIGH", label: "Price: high to low" },
  { value: "UPDATED", label: "Recently updated" },
];

type Confirm =
  | { kind: "archive"; item: AdminItem }
  | { kind: "delete-category"; category: AdminCategory }
  | null;

/**
 * Menu management (approved design "Admin – Menu"): figures from the database, the category list
 * (add, edit, reorder, switch on or off, delete when empty) and the dish table (search, filters,
 * sorting, paging on the server, the "Available" switch, add / edit drawer, archive and restore).
 *
 * Controls follow the staff member's permissions (menu.manage, menu.toggle_availability); the API
 * checks every request again. A failed request shows an error, never an empty or zero figure.
 */
export function MenuBoard({ staff }: { staff: StaffProfile }) {
  const toast = useToast();
  const canManage = hasPermission(staff.permissions, "menu.manage");
  const canToggle = hasPermission(staff.permissions, "menu.toggle_availability");

  const [summary, setSummary] = useState<MenuSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [categories, setCategories] = useState<AdminCategory[] | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryQuery, setCategoryQuery] = useState("");

  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [view, setView] = useState<View>("ALL");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ItemSort>("CATEGORY");
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<ItemPage | null>(null);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [itemsLoading, setItemsLoading] = useState(true);

  const [busy, setBusy] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ itemId: string | null } | null>(null);
  const [categoryDialog, setCategoryDialog] = useState<{ category: AdminCategory | null } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const loadMeta = useCallback(() => {
    adminMenuApi.summary().then((s) => { setSummary(s); setSummaryError(null); }, (e: ApiError) => setSummaryError(e.message));
    adminMenuApi.categories().then((c) => { setCategories(c); setCategoryError(null); }, (e: ApiError) => setCategoryError(e.message));
  }, []);

  // The newest request wins: an older, slower response never overwrites a newer one.
  const request = useRef(0);
  const loadItems = useCallback(() => {
    const id = ++request.current;
    setItemsLoading(true);
    adminMenuApi.items({
      q: search,
      category: categoryId,
      availability: view === "AVAILABLE" || view === "UNAVAILABLE" ? view : "ALL",
      featured: view === "FEATURED",
      archived: view === "ARCHIVED",
      sort,
      page,
      size: PAGE_SIZE,
    }).then(
      (p) => { if (id === request.current) { setItems(p); setItemsError(null); setItemsLoading(false); } },
      (e: ApiError) => { if (id === request.current) { setItemsError(e.message); setItemsLoading(false); } },
    );
  }, [search, categoryId, view, sort, page]);

  useEffect(() => { const t = window.setTimeout(loadMeta, 0); return () => window.clearTimeout(t); }, [loadMeta]);
  useEffect(() => { const t = window.setTimeout(loadItems, 0); return () => window.clearTimeout(t); }, [loadItems]);

  const reload = useCallback(() => { loadMeta(); loadItems(); }, [loadMeta, loadItems]);

  const onSearch = useCallback((q: string) => { setSearch(q); setPage(0); }, []);
  const chooseCategory = (id: string | null) => { setCategoryId(id); setPage(0); };
  const chooseView = (v: string) => { setView(v as View); setPage(0); };

  const shownCategories = useMemo(() => {
    const q = categoryQuery.trim().toLowerCase();
    return (categories ?? []).filter((c) => !q || c.name.toLowerCase().includes(q) || (c.description ?? "").toLowerCase().includes(q));
  }, [categories, categoryQuery]);
  const selectedCategory = categories?.find((c) => c.id === categoryId) ?? null;

  async function run(key: string, action: () => Promise<unknown>, done: string): Promise<boolean> {
    if (busy) return false;
    setBusy(key);
    try {
      await action();
      toast.show(done, "success");
      return true;
    } catch (e) {
      toast.show((e as ApiError).message, "error");
      return false;
    } finally {
      setBusy(null);
      reload();
    }
  }

  const toggleAvailability = (item: AdminItem, available: boolean) =>
    void run(`availability-${item.id}`, () => adminMenuApi.setAvailability(item.id, available),
      available ? `${item.name} is available again.` : `${item.name} marked unavailable. Customers cannot order it.`);

  const moveCategory = (category: AdminCategory, delta: number) => {
    if (!categories) return;
    const ids = categories.map((c) => c.id);
    const from = ids.indexOf(category.id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    void run(`order-${category.id}`, () => adminMenuApi.reorderCategories(ids), `${category.name} moved ${delta < 0 ? "up" : "down"}.`);
  };

  // Dishes are ordered within one category, so the arrows appear only when a whole category is shown in menu order.
  const canReorder = canManage && categoryId !== null && view === "ALL" && !search && sort === "CATEGORY";
  const moveItem = (item: AdminItem, delta: number) =>
    void run(`move-${item.id}`, async () => {
      // The full category, not just this page: the server wants every dish exactly once.
      const ids: string[] = [];
      for (let p = 0, pages = 1; p < pages; p++) {
        const part = await adminMenuApi.items({ category: item.categoryId, sort: "CATEGORY", page: p, size: 100 });
        ids.push(...part.items.map((i) => i.id));
        pages = part.totalPages;
      }
      const from = ids.indexOf(item.id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= ids.length) return;
      [ids[from], ids[to]] = [ids[to], ids[from]];
      await adminMenuApi.reorderItems(item.categoryId, ids);
    }, `${item.name} moved ${delta < 0 ? "up" : "down"}.`);
  const positionOf = (item: AdminItem) => (items ? items.page * items.size + items.items.indexOf(item) : 0);

  const confirmAction = async () => {
    if (!confirm) return;
    const ok = confirm.kind === "archive"
      ? await run(`archive-${confirm.item.id}`, () => adminMenuApi.archive(confirm.item.id), `${confirm.item.name} removed from the menu.`)
      : await run(`delete-${confirm.category.id}`, () => adminMenuApi.deleteCategory(confirm.category.id), `Category ${confirm.category.name} deleted.`);
    if (ok) {
      if (confirm.kind === "delete-category" && categoryId === confirm.category.id) chooseCategory(null);
      setConfirm(null);
    }
  };

  const categoryMenu = (c: AdminCategory, index: number): DropdownItem[] => [
    { key: "edit", label: "Edit", onSelect: () => setCategoryDialog({ category: c }) },
    { key: "up", label: "Move up", disabled: index === 0, onSelect: () => moveCategory(c, -1) },
    { key: "down", label: "Move down", disabled: index === (categories?.length ?? 0) - 1, onSelect: () => moveCategory(c, 1) },
    {
      key: "toggle", label: c.active ? "Switch off" : "Switch on",
      onSelect: () => void run(`active-${c.id}`, () => adminMenuApi.updateCategory(c.id, { name: c.name, description: c.description, active: !c.active }),
        c.active ? `${c.name} switched off. Its dishes are hidden from customers.` : `${c.name} switched on.`),
    },
    ...(c.deletable ? [{ key: "delete", label: "Delete", tone: "danger" as const, onSelect: () => setConfirm({ kind: "delete-category", category: c }) }] : []),
  ];

  const archivedView = view === "ARCHIVED";
  const columns: Column<AdminItem>[] = [
    {
      key: "item", header: "Item", primary: true,
      cell: (i) => (
        <span className="flex items-start gap-3">
        <FoodImage src={i.imageUrl} alt="" placeholder="" sizes="44px" className="size-11 shrink-0 rounded-md border border-line" />
        <span className="flex min-w-44 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
            {i.name}
            {i.featured ? <Badge tone="gold" dot={false}>Featured</Badge> : null}
            {i.bestseller ? <Badge tone="gold" dot={false}>Bestseller</Badge> : null}
            {i.newArrival ? <Badge tone="green" dot={false}>New</Badge> : null}
          </span>
          {i.description ? <span className="line-clamp-1 max-w-md text-caption font-normal text-muted">{i.description}</span> : null}
          {i.portionCount + i.addOnCount > 0 ? (
            <span className="text-caption font-normal text-muted">
              {[i.portionCount ? `${i.portionCount} ${i.portionCount === 1 ? "portion" : "portions"}` : null,
                i.addOnCount ? `${i.addOnCount} ${i.addOnCount === 1 ? "add-on" : "add-ons"}` : null].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </span>
        </span>
      ),
    },
    // Every row has the same category while one is chosen, so the column makes room for the order arrows.
    ...(canReorder ? [] : [{
      key: "category", header: "Category", width: "170px",
      cell: (i) => (
        <span className="flex flex-col">
          <span>{i.categoryName}</span>
          {!i.categoryActive ? <span className="text-caption text-muted">Category switched off</span> : null}
        </span>
      ),
    } satisfies Column<AdminItem>]),
    { key: "price", header: "Price", width: "110px", align: "right", cell: (i) => <span className="font-semibold tabular-nums">{priceText(i.price)}</span> },
    {
      key: "type", header: "Type", width: "110px",
      cell: (i) => <span className="inline-flex items-center gap-2"><DietMarker type={i.dietType} />{DIET_LABEL[i.dietType]}</span>,
    },
    {
      key: "available", header: "Available", width: "120px",
      cell: (i) => archivedView ? <Badge tone="neutral">Archived</Badge>
        : canToggle ? (
          <Toggle hideLabel label={`${i.name} available`} checked={i.available} disabled={busy !== null}
            onChange={(v) => toggleAvailability(i, v)} />
        ) : <Badge tone={i.available ? "success" : "neutral"}>{i.available ? "Available" : "Unavailable"}</Badge>,
    },
  ];

  const rowActions = canManage ? (i: AdminItem) => archivedView ? (
    <Button size="sm" variant="outline" loading={busy === `restore-${i.id}`}
      onClick={() => void run(`restore-${i.id}`, () => adminMenuApi.restore(i.id), `${i.name} restored. It is switched off until you make it available.`)}>
      Restore
    </Button>
  ) : (
    <>
      {canReorder ? (
        <span className="inline-flex shrink-0">
          <Button size="sm" variant="ghost" className="px-2.5" aria-label={`Move ${i.name} up`} disabled={busy !== null || positionOf(i) === 0} onClick={() => moveItem(i, -1)}>↑</Button>
          <Button size="sm" variant="ghost" className="px-2.5" aria-label={`Move ${i.name} down`} disabled={busy !== null || positionOf(i) === (items?.total ?? 0) - 1} onClick={() => moveItem(i, 1)}>↓</Button>
        </span>
      ) : null}
      <span className="inline-flex shrink-0 gap-2">
        <Button size="sm" variant="outline" onClick={() => setDrawer({ itemId: i.id })}>Edit</Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirm({ kind: "archive", item: i })}>Remove</Button>
      </span>
    </>
  ) : undefined;

  const figure = (n: number | undefined) => (summary ? n ?? 0 : null);
  const cardMeta = summaryError ? "Could not load" : undefined;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body-sm text-ink-soft" aria-live="polite">
        {summary
          ? `${summary.items} ${summary.items === 1 ? "item" : "items"} · ${summary.categories} ${summary.categories === 1 ? "category" : "categories"} · ${summary.unavailableItems} unavailable`
          : summaryError ? "The menu figures could not be loaded." : "Loading the menu…"}
      </p>

      <section aria-label="Menu at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        <StatCard icon={TagIcon} label="Categories" value={figure(summary?.categories)} loading={!summary && !summaryError}
          meta={cardMeta ?? (summary ? `${summary.activeCategories} shown to customers` : undefined)} />
        <StatCard icon={UtensilsIcon} label="Dishes" value={figure(summary?.items)} loading={!summary && !summaryError}
          meta={cardMeta ?? (summary?.archivedItems ? `${summary.archivedItems} archived` : undefined)} />
        <StatCard icon={CheckCircleIcon} label="Available" value={figure(summary?.availableItems)} loading={!summary && !summaryError} meta={cardMeta} />
        <StatCard icon={AlertIcon} label="Unavailable" value={figure(summary?.unavailableItems)} loading={!summary && !summaryError} meta={cardMeta} />
        <StatCard icon={StarIcon} label="Featured" value={figure(summary?.featuredItems)} loading={!summary && !summaryError} meta={cardMeta}
          className="col-span-2 md:col-span-1" />
      </section>

      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)] xl:items-start">
        {/* Categories */}
        <section aria-labelledby="menu-categories-title" className="rounded-lg border border-line bg-white">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 id="menu-categories-title" className="text-h4 font-semibold text-ink">Categories</h2>
            {canManage ? (
              <Button size="sm" variant="outline" iconLeft={<PlusIcon size={16} />} onClick={() => setCategoryDialog({ category: null })}>Add</Button>
            ) : null}
          </div>
          <div className="flex flex-col gap-3 px-3 pb-4">
            {categories && categories.length > 5 ? (
              <div className="relative px-2">
                <label className="sr-only" htmlFor="category-search">Search categories</label>
                <SearchIcon size={16} className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-grey" />
                <input id="category-search" type="search" value={categoryQuery} onChange={(e) => setCategoryQuery(e.target.value)} placeholder="Search categories"
                  className="h-10 w-full rounded-md border border-line bg-white pr-3 pl-9 text-body-sm text-ink outline-none placeholder:text-muted focus:border-2 focus:border-brand-green" />
              </div>
            ) : null}
            {categoryError && !categories ? (
              <div className="flex flex-col items-start gap-2 px-2">
                <p role="alert" className="text-body-sm text-error">{categoryError}</p>
                <Button size="sm" variant="outline" onClick={loadMeta}>Try again</Button>
              </div>
            ) : !categories ? (
              <div className="flex flex-col gap-2 px-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-md bg-cream" />)}</div>
            ) : (
              <ul className="flex flex-col gap-1">
                <li>
                  <CategoryButton label="All items" count={summary?.items} selected={categoryId === null} onClick={() => chooseCategory(null)} />
                </li>
                {shownCategories.map((c) => (
                  <li key={c.id} className="flex items-center gap-1">
                    <CategoryButton label={c.name} count={c.itemCount} off={!c.active} selected={categoryId === c.id} onClick={() => chooseCategory(c.id)} />
                    {canManage ? (
                      <Dropdown label={`Actions for ${c.name}`} items={categoryMenu(c, categories.indexOf(c))}
                        triggerClassName="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-cream hover:text-ink aria-expanded:bg-cream"
                        trigger={<SettingsIcon size={18} />} />
                    ) : null}
                  </li>
                ))}
                {categories.length === 0 ? (
                  <li className="px-2 py-3 text-body-sm text-ink-soft">
                    No categories yet.{canManage ? " Add the first one to start building the menu." : ""}
                  </li>
                ) : shownCategories.length === 0 ? (
                  <li className="px-2 py-3 text-body-sm text-ink-soft">No category matches “{categoryQuery.trim()}”.</li>
                ) : null}
              </ul>
            )}
          </div>
        </section>

        {/* Dishes */}
        <section aria-labelledby="menu-items-title" className="overflow-hidden rounded-lg border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <h2 id="menu-items-title" className="text-h4 font-semibold text-ink">
              {selectedCategory ? selectedCategory.name : "All items"}
              {selectedCategory && !selectedCategory.active ? <Badge tone="neutral" className="ml-2 align-middle">Switched off</Badge> : null}
            </h2>
            {canManage ? (
              <Button size="sm" iconLeft={<PlusIcon size={16} />} disabled={!categories || categories.length === 0}
                onClick={() => setDrawer({ itemId: null })}>
                Add item
              </Button>
            ) : null}
          </div>
          <div className="flex flex-col gap-3 border-t border-line px-5 py-4">
            <SearchFilter
              searchLabel="Search dishes" placeholder="Search dishes" onSearch={onSearch}
              activeFilter={view} onFilter={chooseView}
              filters={[
                { value: "ALL", label: "All" },
                { value: "AVAILABLE", label: "Available" },
                { value: "UNAVAILABLE", label: "Unavailable" },
                { value: "FEATURED", label: "Featured" },
                { value: "ARCHIVED", label: "Archived", count: summary?.archivedItems || undefined },
              ]}
            />
            <div className="w-full sm:w-64">
              <Select label="Sort by" value={sort} onChange={(e) => { setSort(e.target.value as ItemSort); setPage(0); }} options={SORTS} />
            </div>
            {canManage ? (
              <p className="text-caption text-muted">
                {canReorder ? "Use the arrows to change the order customers see." : "To change the order of dishes, choose a category and sort by menu order."}
              </p>
            ) : null}
          </div>
          {itemsError && !items ? (
            <EmptyState icon={<AlertIcon />} title="Dishes could not be loaded" description={itemsError} className="m-4"
              action={<Button variant="outline" onClick={loadItems}>Try again</Button>} />
          ) : (
            <>
              {itemsError ? <p role="alert" className="mx-5 mb-3 rounded-md bg-error-bg px-4 py-3 text-body-sm text-ink">{itemsError}</p> : null}
              <div className={cn("border-t border-line transition-opacity", itemsLoading && items ? "opacity-60" : "")}>
                <DataTable caption="Dishes" columns={columns} rows={items?.items ?? []} rowKey={(i) => i.id} loading={!items} rowActions={rowActions}
                  emptyTitle={archivedView ? "No archived dishes" : search || view !== "ALL" ? "No dishes match" : "No dishes yet"}
                  emptyDescription={archivedView ? "Dishes removed from the menu are kept here and can be restored."
                    : search || view !== "ALL" ? "Try a different search or filter."
                    : categories && categories.length === 0 ? "Add a category first, then add dishes to it."
                    : canManage ? "Use “Add item” to add the first dish." : "Dishes added to the menu appear here."} />
              </div>
              {items && items.total > 0 ? (
                <div className="border-t border-line px-5 py-3">
                  <Pagination page={items.page + 1} totalPages={items.totalPages} totalItems={items.total} pageSize={items.size}
                    onPageChange={(p) => setPage(p - 1)} />
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

      <AdminPanel title="Recently updated">
        {summary && summary.recentlyUpdated.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {summary.recentlyUpdated.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-body-sm">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold text-ink">{r.name}</span>
                  <span className="text-caption text-muted">{r.categoryName} · {priceText(r.price)} · {r.available ? "Available" : "Unavailable"}</span>
                </span>
                <span className="text-caption whitespace-nowrap text-muted">{formatDate(r.updatedAt)} · {formatTime(r.updatedAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-body-sm text-ink-soft">
            {summary ? "Dishes you add or change will be listed here." : summaryError ?? "Loading…"}
          </p>
        )}
      </AdminPanel>

      {canManage ? (
        <>
          <ItemDrawer open={!!drawer} itemId={drawer?.itemId ?? null} categories={categories ?? []} defaultCategoryId={categoryId}
            onClose={() => setDrawer(null)}
            onSaved={(d, created) => {
              setDrawer(null);
              toast.show(created ? `${d.item.name} saved. It now appears on the menu.` : `${d.item.name} updated.`, "success");
              reload();
            }} />
          <CategoryDialog open={!!categoryDialog} category={categoryDialog?.category ?? null} onClose={() => setCategoryDialog(null)}
            onSaved={(c, created) => {
              setCategoryDialog(null);
              toast.show(created ? `Category ${c.name} added.` : `Category ${c.name} updated.`, "success");
              reload();
            }} />
          <ConfirmDialog open={!!confirm} tone="danger"
            title={confirm?.kind === "archive" ? `Remove ${confirm.item.name} from the menu?` : `Delete the category ${confirm?.kind === "delete-category" ? confirm.category.name : ""}?`}
            description={confirm?.kind === "archive"
              ? "Customers will no longer see or order it. Past orders are not changed, and you can restore it from “Archived”."
              : "This category has no dishes. Deleting it cannot be undone."}
            confirmLabel={confirm?.kind === "archive" ? "Remove from menu" : "Delete category"}
            busy={!!confirm && busy !== null}
            onConfirm={() => void confirmAction()} onCancel={() => setConfirm(null)} />
        </>
      ) : null}
    </div>
  );
}

function CategoryButton({ label, count, selected, off, onClick }: { label: string; count?: number; selected: boolean; off?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-body-sm transition-colors",
        selected ? "bg-brand-green-soft font-semibold text-brand-green-deep" : "text-ink hover:bg-cream",
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate">{label}</span>
        {off ? <span className="shrink-0 rounded-full bg-cream px-2 py-0.5 text-caption font-medium text-ink-soft">Off</span> : null}
      </span>
      {count !== undefined ? <span className="shrink-0 text-caption text-muted tabular-nums">({count})</span> : null}
    </button>
  );
}
