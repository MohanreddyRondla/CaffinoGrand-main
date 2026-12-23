"use client";

import { useCallback, useEffect, useState } from "react";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { EmptyState } from "@/components/ui/Feedback";
import { AlertIcon, SettingsIcon } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/format";
import { eventLabel, staffHallApi, type EnquiryList, type EnquiryRow, type HallFilter } from "@/lib/party-hall";
import { EnquiryPanel } from "./EnquiryPanel";
import { HallSetupDrawer } from "./HallSetupDrawer";

const FILTERS: { key: HallFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "quoted", label: "Quotation sent" },
  { key: "confirmed", label: "Confirmed" },
  { key: "lost", label: "Lost" },
];

/**
 * Party hall enquiries (Admin – Party Hall): All / New / Quotation sent / Confirmed / Lost, the
 * enquiry table and the detail panel (side panel on wide screens, drawer below). Refreshes every 30 s.
 */
export function EnquiriesBoard({ staff }: { staff: StaffProfile }) {
  const [filter, setFilter] = useState<HallFilter>("all");
  const [data, setData] = useState<EnquiryList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [wide, setWide] = useState(true);

  const load = useCallback(() => {
    staffHallApi.list(filter).then((d) => { setData(d); setError(null); }, (e: ApiError) => setError(e.message));
  }, [filter]);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 30_000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const changed = load;

  const columns: Column<EnquiryRow>[] = [
    { key: "id", header: "Enquiry", width: "90px", cell: (r) => <span className="font-semibold">#{r.enquiryNumber}</span> },
    {
      key: "event", header: "Event · Contact", primary: true,
      cell: (r) => (
        <button type="button" onClick={() => setSelected(r.enquiryNumber)} className="text-left hover:underline">
          {eventLabel(r.eventType)} · {r.contactName}
        </button>
      ),
    },
    {
      key: "date", header: "Date", width: "170px",
      cell: (r) => (
        <span className="flex flex-col">
          <span>{formatDate(`${r.eventDate}T12:00:00+05:30`, "medium")}</span>
          {r.startsAt ? <span className="text-caption text-muted">{formatTime(r.startsAt)}{r.endsAt ? ` – ${formatTime(r.endsAt)}` : ""}</span> : null}
        </span>
      ),
    },
    { key: "guests", header: "Guests", width: "80px", cell: (r) => <span className="tabular-nums">{r.guestCount}</span> },
    {
      key: "status", header: "Status", width: "160px",
      cell: (r) => (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge kind="partyHall" status={r.status} />
          {r.holdExpiresAt ? <span className="text-caption text-muted">until {formatTime(r.holdExpiresAt)}, {formatDate(r.holdExpiresAt, "short")}</span> : null}
        </span>
      ),
    },
  ];

  if (error && !data) {
    return <EmptyState icon={<AlertIcon />} title="Enquiries could not be loaded" description={error} action={<Button variant="outline" onClick={load}>Try again</Button>} />;
  }

  const count = (k: HallFilter) => !data ? undefined : k === "new" ? data.counts.fresh : k === "quoted" ? data.counts.quoted
    : k === "confirmed" ? data.counts.confirmed : k === "lost" ? data.counts.lost : data.counts.all;
  const panel = selected ? <EnquiryPanel key={selected} staff={staff} enquiryNumber={selected} onChanged={changed} onClose={() => setSelected(null)} inDrawer={!wide} /> : null;

  return (
    <div className="flex flex-col gap-5 pb-20 md:pb-0">
      <p className="text-body-sm text-ink-soft" aria-live="polite">
        {data ? `${data.counts.fresh + data.counts.quoted} open · ${data.counts.confirmedThisMonth} confirmed this month` : "Loading enquiries…"}
      </p>

      {data && !data.open ? (
        <div role="status" className="flex flex-col gap-3 rounded-lg border border-brand-gold bg-brand-gold-soft p-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <AlertIcon size={20} className="mt-0.5 shrink-0 text-warning" />
            <div className="flex flex-col gap-1 text-body-sm text-ink">
              <p className="font-semibold">Customers cannot send enquiries yet.</p>
              <ul className="list-disc pl-5 text-ink-soft">{data.missing.map((m) => <li key={m.code}>{m.message}</li>)}</ul>
            </div>
          </div>
          <Button size="sm" variant="outline" iconLeft={<SettingsIcon size={16} />} onClick={() => setSetupOpen(true)} className="shrink-0">Hall setup</Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Enquiries to show" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Chip key={f.key} selected={filter === f.key} onClick={() => setFilter(f.key)} count={f.key === "all" ? undefined : count(f.key)}>{f.label}</Chip>
          ))}
        </div>
        <Button variant="outline" size="sm" iconLeft={<SettingsIcon size={16} />} onClick={() => setSetupOpen(true)}>Hall setup</Button>
      </div>

      <div className={cn("grid gap-5", wide && selected ? "grid-cols-[minmax(0,1fr)_380px] items-start" : "")}>
        <section aria-labelledby="enquiries-title" className="overflow-hidden rounded-lg border border-line bg-white">
          <h2 id="enquiries-title" className="px-5 py-4 text-h4 font-semibold text-ink">Enquiries</h2>
          <DataTable caption="Party hall enquiries" columns={columns} rows={data?.enquiries ?? []} rowKey={(r) => String(r.enquiryNumber)} loading={!data}
            isSelected={(r) => r.enquiryNumber === selected}
            rowActions={(r) => <Button size="sm" variant={selected === r.enquiryNumber ? "secondary" : "outline"} aria-pressed={selected === r.enquiryNumber} onClick={() => setSelected(r.enquiryNumber)}>Open</Button>}
            emptyTitle="No enquiries" emptyDescription="Enquiries sent from the Party Hall page appear here." />
        </section>
        {wide && panel ? <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-lg">{panel}</div> : null}
      </div>

      {!wide ? (
        <Drawer open={!!selected} onClose={() => setSelected(null)} title={selected ? `Enquiry #${selected}` : "Enquiry"} width={480}>
          {panel}
        </Drawer>
      ) : null}
      <HallSetupDrawer open={setupOpen} onClose={() => setSetupOpen(false)} onChanged={load} />
    </div>
  );
}
