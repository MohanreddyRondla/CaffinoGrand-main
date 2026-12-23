"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { EmptyState } from "@/components/ui/Feedback";
import { Input, Select } from "@/components/ui/Field";
import { AlertIcon, CheckCircleIcon } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import {
  METHOD_LABEL, providerMethodLabel, PURPOSE_LABEL, staffPaymentsApi,
  type PaymentFilter, type PaymentPage, type PaymentRow, type PaymentsOverview,
} from "@/lib/payments";
import { PaymentPanel } from "./PaymentPanel";

const PURPOSES: { key: "" | "ORDER" | "PARTY_HALL"; label: string }[] = [
  { key: "", label: "All" },
  { key: "ORDER", label: "Food orders" },
  { key: "PARTY_HALL", label: "Party hall" },
];

const STATUS_OPTIONS = [
  { value: "", label: "Any status" },
  { value: "CREATED", label: "Awaiting payment" },
  { value: "AUTHORIZED", label: "Authorised" },
  { value: "CAPTURED", label: "Received" },
  { value: "FAILED", label: "Failed" },
  { value: "CANCELLED", label: "Closed" },
  { value: "PARTIALLY_REFUNDED", label: "Part refunded" },
  { value: "REFUNDED", label: "Refunded" },
];

const METHOD_OPTIONS = [
  { value: "", label: "Online and counter" },
  { value: "ONLINE", label: "Online (Razorpay)" },
  { value: "COUNTER", label: "Cash / UPI at counter" },
];

/**
 * Admin – Payments: daily reconciliation summary with "Check now", the payments list with filters, and
 * the payment detail (trail, refunds, webhooks) in a side panel on wide screens or a drawer below.
 */
export function PaymentsBoard({ staff }: { staff: StaffProfile }) {
  const [filter, setFilter] = useState<PaymentFilter>({ purpose: "", status: "", method: "", page: 1 });
  const [data, setData] = useState<PaymentPage | null>(null);
  const [overview, setOverview] = useState<PaymentsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  // ?payment=<id> (e.g. from a party hall enquiry) opens that payment.
  const [selected, setSelected] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const id = new URLSearchParams(window.location.search).get("payment");
    return id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
  });
  const [running, setRunning] = useState(false);
  const [wide, setWide] = useState(true);
  const toast = useToast();


  const load = useCallback(() => {
    const { page, ...rest } = filter;
    staffPaymentsApi.list({ ...rest, page: (page ?? 1) - 1 }).then((d) => { setData(d); setError(null); }, (e: ApiError) => setError(e.message));
  }, [filter]);
  const loadOverview = useCallback(() => {
    staffPaymentsApi.overview().then(setOverview, () => undefined);
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 30_000);
    return () => window.clearInterval(id);
  }, [load]);
  useEffect(loadOverview, [loadOverview]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const runCheck = async () => {
    setRunning(true);
    try {
      const report = await staffPaymentsApi.runReconciliation();
      toast.show(report.issues.length ? `Check finished: ${report.issues.length} item(s) need attention` : "Check finished: everything matches Razorpay",
        report.issues.length ? "info" : "success");
      loadOverview();
      load();
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setRunning(false);
    }
  };

  const set = (patch: Partial<PaymentFilter>) => setFilter((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));

  const columns: Column<PaymentRow>[] = [
    {
      key: "ref", header: "For", primary: true,
      cell: (r) => (
        <button type="button" onClick={() => setSelected(r.id)} className="flex flex-col text-left hover:underline">
          <span className="font-semibold">{r.reference ?? "—"}</span>
          <span className="text-caption text-muted">{PURPOSE_LABEL[r.purpose] ?? r.purpose}</span>
        </button>
      ),
    },
    { key: "amount", header: "Amount", width: "130px", align: "right", cell: (r) => (
      <span className="flex flex-col items-end tabular-nums">
        <span className="font-semibold">{formatInr(r.amount)}</span>
        {Number(r.amountRefunded) > 0 ? <span className="text-caption text-muted">{formatInr(r.amountRefunded)} refunded</span> : null}
      </span>
    ) },
    { key: "method", header: "Method", width: "150px", cell: (r) => (
      <span>{METHOD_LABEL[r.method] ?? r.method}{r.providerMethod ? ` · ${providerMethodLabel(r.providerMethod)}` : ""}</span>
    ) },
    { key: "status", header: "Status", width: "170px", cell: (r) => (
      <span className="flex flex-wrap items-center gap-1">
        <StatusBadge kind="paymentAttempt" status={r.status} />
        {r.attention ? <Badge tone="warning">Needs check</Badge> : null}
      </span>
    ) },
    { key: "when", header: "Created", width: "150px", hideOnMobile: true, cell: (r) => (
      <span className="flex flex-col"><span>{formatDate(r.createdAt, "medium")}</span><span className="text-caption text-muted">{formatTime(r.createdAt)}</span></span>
    ) },
  ];

  const shown = wide && selected ? columns.filter((c) => c.key !== "method" && c.key !== "when") : columns;
  // Closing the panel also clears ?payment= so a reload does not reopen it.
  const closePanel = () => {
    setSelected(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("payment")) {
      url.searchParams.delete("payment");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  };

  if (error && !data) {
    return <EmptyState icon={<AlertIcon />} title="Payments could not be loaded" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />;
  }

  const panel = selected
    ? <PaymentPanel key={selected} staff={staff} paymentId={selected} onChanged={() => { load(); loadOverview(); }} onClose={closePanel} />
    : null;
  const latest = overview?.latest ?? null;

  return (
    <div className="flex flex-col gap-5 pb-20 md:pb-0">
      <section aria-labelledby="reconciliation-title" className="flex flex-col gap-4 rounded-lg border border-line bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="reconciliation-title" className="flex items-center gap-2 text-h4 font-semibold text-ink">
              Reconciliation
              {overview?.mode === "TEST" ? <Badge tone="info">Razorpay Test Mode</Badge> : null}
              {overview && !overview.available ? <Badge tone="neutral">Online payments off</Badge> : null}
            </h2>
            <p className="text-body-sm text-ink-soft">
              Checks every unfinished payment and refund with Razorpay. Runs daily at 6:00 am; you can also run it now.
            </p>
          </div>
          <Button variant="outline" size="sm" loading={running} disabled={overview ? !overview.available : true} onClick={runCheck}>Check now</Button>
        </div>
        {latest ? (
          <>
            <dl className="grid grid-cols-2 gap-3 text-body-sm md:grid-cols-4">
              <Stat label="Received (24 h)" value={`${formatInr(latest.capturedAmount)} · ${latest.capturedCount}`} />
              <Stat label="Refunded (24 h)" value={`${formatInr(latest.refundedAmount)} · ${latest.refundedCount}`} />
              <Stat label="Failed attempts" value={String(latest.failedCount)} />
              <Stat label="Corrected from Razorpay" value={`${latest.correctedCount} of ${latest.checkedCount} checked`} />
            </dl>
            <p className="text-caption text-muted">
              Last check {formatTime(latest.createdAt)}, {formatDate(latest.createdAt, "medium")} · {latest.trigger === "MANUAL" ? `run by ${latest.runBy ?? "staff"}` : "daily"}
              {latest.providerReachable ? "" : " · Razorpay could not be reached"}
            </p>
            {latest.issues.length ? (
              <ul className="flex flex-col gap-2" aria-label="Items that need attention">
                {latest.issues.map((i, idx) => (
                  <li key={idx} className="flex items-start gap-2 rounded-md bg-brand-gold-soft px-3 py-2 text-body-sm text-ink">
                    <AlertIcon size={18} className="mt-0.5 shrink-0 text-warning" />
                    <span>
                      {i.reference ? <strong>{i.reference}: </strong> : null}{i.message}
                      {i.paymentId ? <> <button type="button" className="font-semibold text-brand-green hover:underline" onClick={() => setSelected(i.paymentId)}>Open</button></> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-body-sm text-success-ink"><CheckCircleIcon size={18} />Everything matched Razorpay at the last check.</p>
            )}
          </>
        ) : overview ? <p className="text-body-sm text-ink-soft">No check has run yet.</p> : null}
      </section>

      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Payments to show" className="flex flex-wrap gap-2">
          {PURPOSES.map((p) => (
            <Chip key={p.key || "all"} selected={(filter.purpose ?? "") === p.key} onClick={() => set({ purpose: p.key })}>{p.label}</Chip>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Select label="Status" value={filter.status ?? ""} options={STATUS_OPTIONS} onChange={(e) => set({ status: e.target.value })} />
          <Select label="Method" value={filter.method ?? ""} options={METHOD_OPTIONS} onChange={(e) => set({ method: e.target.value as PaymentFilter["method"] })} />
          <Input label="From" type="date" value={filter.from ?? ""} onChange={(e) => set({ from: e.target.value || undefined })} />
          <Input label="To" type="date" value={filter.to ?? ""} onChange={(e) => set({ to: e.target.value || undefined })} />
        </div>
      </div>

      <div className={wide && selected ? "grid grid-cols-[minmax(0,1fr)_420px] items-start gap-5" : "grid gap-5"}>
        <section aria-labelledby="payments-title" className="overflow-hidden rounded-lg border border-line bg-white">
          <h2 id="payments-title" className="px-5 py-4 text-h4 font-semibold text-ink">
            Payments {data ? <span className="text-body-sm font-normal text-muted">· {data.total}</span> : null}
          </h2>
          <DataTable caption="Payments" columns={shown} rows={data?.payments ?? []} rowKey={(r) => r.id} loading={!data}
            isSelected={(r) => r.id === selected}
            rowActions={(r) => <Button size="sm" variant={selected === r.id ? "secondary" : "outline"} aria-pressed={selected === r.id} onClick={() => setSelected(r.id)}>Open</Button>}
            emptyTitle="No payments" emptyDescription="Online and counter payments for the chosen dates appear here." />
          {data && data.totalPages > 1 ? (
            <Pagination className="px-5 py-4" page={(filter.page ?? 1)} totalPages={data.totalPages} onPageChange={(p) => set({ page: p })} />
          ) : null}
        </section>
        {wide && panel ? <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-lg">{panel}</div> : null}
      </div>

      {!wide ? (
        <Drawer open={!!selected} onClose={closePanel} title="Payment" width={480}>{panel}</Drawer>
      ) : null}
      <p className="text-caption text-muted">
        Party hall cash, UPI and bank payments recorded by staff are listed on each enquiry in <Link href="/admin/party-hall" className="font-semibold text-brand-green hover:underline">Party hall</Link>.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-md bg-cream px-3 py-2">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="font-semibold text-ink tabular-nums">{value}</dd>
    </div>
  );
}
