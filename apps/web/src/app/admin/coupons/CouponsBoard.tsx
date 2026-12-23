"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { StatCard } from "@/components/admin/AdminParts";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { SearchFilter } from "@/components/admin/SearchFilter";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown, type DropdownItem } from "@/components/ui/Dropdown";
import { EmptyState } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { AlertIcon, CheckCircleIcon, ChevronDownIcon, ClockIcon, PlusIcon, ReceiptIcon, TagIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  adminCouponApi, COUPON_STATUS_LABEL, usageLabel, validityLabel,
  type AdminCoupon, type CouponList, type CouponSort, type CouponStatus,
} from "@/lib/coupons";
import { formatInr } from "@/lib/format";
import { CouponDetailDrawer } from "./CouponDetailDrawer";
import { CouponFormDrawer, type FormTarget } from "./CouponFormDrawer";

const STATUS_TONE: Record<CouponStatus, BadgeTone> = {
  ACTIVE: "success", SCHEDULED: "info", EXPIRED: "neutral", DISABLED: "warning", EXHAUSTED: "error",
};

const SORTS: { value: CouponSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "discount", label: "Biggest discount" },
  { value: "redemptions", label: "Most redeemed" },
];

/**
 * Coupons & offers: totals, the coupon list (search, status filter, sort), and the create / edit,
 * details, enable / disable, duplicate and delete actions. Status is worked out by the server from the
 * dates, the switch and live usage, so a coupon starts and stops on time by itself.
 */
export function CouponsBoard() {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [sort, setSort] = useState<CouponSort>("newest");
  const [data, setData] = useState<CouponList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FormTarget | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminCoupon | null>(null);
  const [busy, setBusy] = useState(false);

  // The newest request wins: an older, slower response never overwrites a newer one.
  const request = useRef(0);
  const load = useCallback(() => {
    const id = ++request.current;
    setLoading(true);
    adminCouponApi.list({ q: search, status, sort }).then(
      (d) => { if (id === request.current) { setData(d); setError(null); setLoading(false); } },
      (e: ApiError) => { if (id === request.current) { setError(e.message); setLoading(false); } },
    );
  }, [search, status, sort]);

  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);

  const onSearch = useCallback((q: string) => setSearch(q), []);

  async function toggle(c: AdminCoupon) {
    try {
      const next = await adminCouponApi.setActive(c.id, !c.active);
      toast.show(next.active ? `${c.code} is enabled.` : `${c.code} is disabled. It stops working at once.`, "success");
      load();
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await adminCouponApi.remove(deleting.id);
      toast.show(`${deleting.code} deleted.`, "success");
      setDeleting(null);
      load();
    } catch (e) {
      toast.show((e as ApiError).message, "error");
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  }

  const menu = (c: AdminCoupon): DropdownItem[] => [
    { key: "view", label: "View details", onSelect: () => setDetailId(c.id) },
    { key: "edit", label: "Edit", onSelect: () => setForm({ mode: "edit", coupon: c }) },
    ...(c.status === "EXPIRED" ? [] : [{ key: "toggle", label: c.active ? "Disable" : "Enable", onSelect: () => void toggle(c) }]),
    { key: "duplicate", label: "Duplicate", onSelect: () => setForm({ mode: "duplicate", coupon: c }) },
    { key: "delete", label: "Delete", tone: "danger" as const, onSelect: () => setDeleting(c) },
  ];

  const columns: Column<AdminCoupon>[] = [
    {
      key: "coupon", header: "Coupon",
      cell: (c) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <button type="button" onClick={() => setDetailId(c.id)} aria-label={`View coupon ${c.code}`}
            className="self-start rounded-sm font-mono text-body font-semibold tracking-wide text-brand-green-deep underline-offset-2 hover:underline">
            {c.code}
          </button>
          {c.name ? <span className="truncate text-caption text-muted">{c.name}</span> : null}
        </div>
      ),
    },
    { key: "discount", header: "Discount", width: "190px", cell: (c) => <span className="text-ink">{c.headline}</span> },
    { key: "validity", header: "Validity", width: "170px", hideOnMobile: true, cell: (c) => <span className="whitespace-nowrap text-ink-soft">{validityLabel(c)}</span> },
    { key: "usage", header: "Usage", width: "110px", align: "right", cell: (c) => <span className="whitespace-nowrap tabular-nums">{usageLabel(c)}</span> },
    { key: "status", header: "Status", width: "130px", cell: (c) => <Badge tone={STATUS_TONE[c.status]}>{COUPON_STATUS_LABEL[c.status]}</Badge> },
  ];

  const s = data?.summary;
  const filtered = search !== "" || status !== "ALL";

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard icon={TagIcon} label="Total coupons" loading={!data} value={s?.total ?? null} stagger={1} />
        <StatCard icon={CheckCircleIcon} label="Active coupons" loading={!data} value={s?.active ?? null} stagger={2}
          meta={s && s.scheduled > 0 ? `${s.scheduled} scheduled` : undefined} />
        <StatCard icon={ClockIcon} label="Expired coupons" loading={!data} value={s?.expired ?? null} stagger={3} />
        <StatCard icon={ReceiptIcon} label="Redemptions" loading={!data} value={s?.redemptions ?? null} stagger={4} meta="Orders that used a coupon" />
        <StatCard icon={TagIcon} label="Discount given" loading={!data} value={s ? formatInr(s.discountGiven) : null} stagger={5}
          className="col-span-2 md:col-span-1" />
      </div>

      <section aria-labelledby="coupons-title" className="overflow-hidden rounded-lg border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2 id="coupons-title" className="text-h4 font-semibold text-ink">All coupons</h2>
          <Button size="sm" iconLeft={<PlusIcon size={16} />} onClick={() => setForm({ mode: "create" })}>Create coupon</Button>
        </div>
        <div className="flex flex-col gap-3 border-t border-line px-5 py-4">
          <SearchFilter
            searchLabel="Search coupons by code or title" placeholder="Coupon code or title" onSearch={onSearch}
            activeFilter={status} onFilter={setStatus}
            filters={[
              { value: "ALL", label: "All", count: s?.total },
              { value: "ACTIVE", label: "Active", count: s?.active },
              { value: "SCHEDULED", label: "Scheduled", count: s?.scheduled },
              { value: "EXPIRED", label: "Expired", count: s?.expired },
              { value: "DISABLED", label: "Disabled", count: s?.disabled },
              { value: "EXHAUSTED", label: "Exhausted", count: s?.exhausted },
            ]}
          />
          <div className="w-full sm:w-64">
            <Select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as CouponSort)} options={SORTS} />
          </div>
        </div>
        {error && !data ? (
          <EmptyState icon={<AlertIcon />} title="Coupons could not be loaded" description={error} className="m-4"
            action={<Button variant="outline" onClick={load}>Try again</Button>} />
        ) : (
          <>
            {error ? <p role="alert" className="mx-5 mb-3 rounded-md bg-error-bg px-4 py-3 text-body-sm text-ink">{error}</p> : null}
            <div className={cn("border-t border-line transition-opacity", loading && data ? "opacity-60" : "")}>
              <DataTable caption="Coupons" columns={columns} rows={data?.coupons ?? []} rowKey={(c) => c.id} loading={!data}
                isSelected={(c) => c.id === detailId}
                rowActions={(c) => (
                  <Dropdown label={`Actions for ${c.code}`} items={menu(c)}
                    triggerClassName="inline-flex h-10 shrink-0 items-center gap-1 rounded-md px-3 text-body-sm font-semibold text-ink-soft transition-colors hover:bg-cream hover:text-ink aria-expanded:bg-cream"
                    trigger={<>Actions <ChevronDownIcon size={16} /></>} />
                )}
                emptyTitle={filtered ? "No coupons match" : "No coupons yet"}
                emptyDescription={filtered ? "Try a different code or status." : "Create a coupon and customers can use its code in the cart."} />
            </div>
          </>
        )}
      </section>

      <p className="text-caption text-muted">
        A coupon&apos;s discount is worked out on the server when the cart is priced and again when the order is placed.
        A cancelled or rejected order gives its coupon use back.
      </p>

      <CouponFormDrawer target={form} onClose={() => setForm(null)}
        onSaved={(c, created) => {
          setForm(null);
          toast.show(created ? `${c.code} created.` : `${c.code} saved.`, "success");
          load();
        }} />

      <CouponDetailDrawer couponId={detailId} onClose={() => setDetailId(null)}
        onEdit={(c) => { setDetailId(null); setForm({ mode: "edit", coupon: c }); }} />

      <ConfirmDialog
        open={!!deleting}
        title={deleting ? `Delete coupon ${deleting.code}?` : "Delete coupon?"}
        description={deleting?.used
          ? "This coupon has been used on orders, so it cannot be deleted. Disable it instead and it stops working at once."
          : "Customers will no longer be able to use this code. This cannot be undone."}
        confirmLabel="Delete coupon"
        cancelLabel="Keep coupon"
        tone="danger"
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
