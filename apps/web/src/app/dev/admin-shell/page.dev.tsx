"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AdminPanel, StatCard } from "@/components/admin/AdminParts";
import { AdminShell } from "@/components/admin/AdminShell";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { SearchFilter } from "@/components/admin/SearchFilter";
import { Can } from "@/components/admin/StaffSession";
import { Button } from "@/components/ui/Button";
import { BuildingIcon, CalendarIcon, ChartIcon, ReceiptIcon } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/Pagination";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { PREVIEW_ORDERS, PREVIEW_STAFF, type PreviewOrder } from "../fixtures";

const columns: Column<PreviewOrder>[] = [
  { key: "order", header: "Order", cell: (o) => o.number, width: "110px", primary: true },
  { key: "customer", header: "Customer", cell: (o) => o.customer },
  { key: "items", header: "Items", cell: (o) => o.items, width: "70px" },
  { key: "pickup", header: "Pickup", cell: (o) => o.pickup, width: "120px" },
  { key: "time", header: "Time", cell: (o) => o.time, width: "80px", hideOnMobile: true },
  { key: "status", header: "Status", cell: (o) => <StatusBadge kind="order" status={o.status} />, width: "130px" },
];

function Preview() {
  const role = (useSearchParams().get("role") ?? "owner") as keyof typeof PREVIEW_STAFF;
  const staff = PREVIEW_STAFF[role] ?? PREVIEW_STAFF.owner;
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  return (
    <AdminShell
      staff={staff}
      title="Overview"
      meta="Today, [Date] · preview"
      storeStatus="accepting"
      search={<input aria-label="Search orders, bookings" placeholder="Search orders, bookings…" className="h-12 w-full rounded-md border border-line px-4 text-body placeholder:text-grey focus:border-2 focus:border-brand-green focus:outline-none" />}
    >
      <PreviewBody filter={filter} setFilter={setFilter} page={page} setPage={setPage} />
    </AdminShell>
  );
}

function PreviewBody({ filter, setFilter, page, setPage }: { filter: string; setFilter: (v: string) => void; page: number; setPage: (p: number) => void }) {
  const toast = useToast();
  return (
    <div className="flex flex-col gap-6">
      <Can permission="dashboard.view">
        <section aria-label="Today at a glance" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={ReceiptIcon} label="Today's orders" value="[n]" meta="[±%] vs yesterday" />
          <StatCard icon={ChartIcon} label="Revenue today" value="₹ [Amount]" meta="[±%] vs yesterday" />
          <StatCard icon={CalendarIcon} label="Table bookings today" value="[n]" meta="[±%] vs yesterday" />
          <StatCard icon={BuildingIcon} label="Open party enquiries" value={null} loading />
        </section>
      </Can>
      <AdminPanel title="Live orders" action={{ label: "View all", href: "/admin/orders" }}>
        <SearchFilter
          className="px-5 pb-4"
          filters={[{ value: "all", label: "All", count: 5 }, { value: "self", label: "Self pickup" }, { value: "drive", label: "Drive-in" }, { value: "scheduled", label: "Scheduled" }]}
          activeFilter={filter}
          onFilter={setFilter}
          onSearch={() => {}}
          placeholder="Search orders"
        />
        <DataTable
          caption="Live orders"
          columns={columns}
          rows={PREVIEW_ORDERS}
          rowKey={(o) => o.id}
          rowActions={(o) =>
            o.status === "PLACED" ? (
              <>
                <Can permission="orders.reject">
                  <Button size="sm" variant="outline" onClick={() => toast.show("Order rejected – customer notified. Online payments are refunded automatically.", "error")}>Reject</Button>
                </Can>
                <Can permission="orders.accept">
                  <Button size="sm" onClick={() => toast.show("Order accepted – customer notified by SMS / WhatsApp.")}>Accept</Button>
                </Can>
              </>
            ) : o.status === "PREPARING" ? (
              <Can permission="orders.prepare">
                <Button size="sm" variant="secondary" onClick={() => toast.show("Marked ready – customer notified to collect their order.")}>Mark ready</Button>
              </Can>
            ) : null
          }
        />
        <Pagination className="border-t border-line px-5 py-3" page={page} totalPages={3} onPageChange={setPage} totalItems={14} pageSize={5} />
      </AdminPanel>
    </div>
  );
}

export default function AdminShellPreviewPage() {
  return (
    <Suspense fallback={null}>
      <Preview />
    </Suspense>
  );
}
