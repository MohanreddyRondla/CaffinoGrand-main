"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { SearchFilter } from "@/components/admin/SearchFilter";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { AlertIcon } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { adminCustomerApi, type CustomerFilter, type CustomerPage, type CustomerRow, type CustomerSort } from "@/lib/admin-customers";
import { ApiError } from "@/lib/api";
import type { StaffProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { formatDate, formatIndianPhone, formatInr } from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { CustomerDrawer } from "./CustomerDrawer";

const PAGE_SIZE = 25;

const SORTS: { value: CustomerSort; label: string }[] = [
  { value: "REGISTERED", label: "Newest customers" },
  { value: "LAST_ACTIVITY", label: "Latest activity" },
  { value: "NAME", label: "Name (A to Z)" },
  { value: "ORDERS", label: "Most orders" },
  { value: "SPENT", label: "Highest spend" },
];

/**
 * Customers (approved design "Admin – Customers"): the OTP-verified customer list with search by
 * name or mobile number, filters, sorting and paging, all done on the server, plus a detail drawer
 * with the customer's own history. Read-only. "Export CSV" is shown to the Owner (customers.export)
 * and the file is built on the server.
 */
export function CustomersBoard({ staff }: { staff: StaffProfile }) {
  const toast = useToast();
  const canExport = hasPermission(staff.permissions, "customers.export");
  const canViewPayments = hasPermission(staff.permissions, "payments.view");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CustomerFilter>("ALL");
  const [sort, setSort] = useState<CustomerSort>("REGISTERED");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<CustomerPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // The newest request wins: an older, slower response never overwrites a newer one.
  const request = useRef(0);
  const load = useCallback(() => {
    const id = ++request.current;
    setLoading(true);
    adminCustomerApi.list({ q: search, filter, sort, page, size: PAGE_SIZE }).then(
      (d) => { if (id === request.current) { setData(d); setError(null); setLoading(false); } },
      (e: ApiError) => { if (id === request.current) { setError(e.message); setLoading(false); } },
    );
  }, [search, filter, sort, page]);

  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);

  const onSearch = useCallback((q: string) => { setSearch(q); setPage(0); }, []);

  async function exportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      await adminCustomerApi.exportCsv();
      toast.show("Customer list exported. The download has started.", "success");
    } catch (e) {
      toast.show((e as ApiError).message, "error");
    } finally {
      setExporting(false);
    }
  }

  const columns: Column<CustomerRow>[] = [
    {
      key: "customer", header: "Customer", primary: true,
      cell: (c) => (
        <button type="button" onClick={() => setOpenId(c.id)}
          className="rounded-sm text-left font-semibold text-brand-green-deep underline-offset-2 hover:underline"
          aria-label={`View ${c.name?.trim() || "customer"} ${formatIndianPhone(c.phone)}`}>
          {c.name?.trim() || <span className="font-normal text-muted">Name not given</span>}
        </button>
      ),
    },
    { key: "mobile", header: "Mobile", width: "170px", cell: (c) => <span className="whitespace-nowrap tabular-nums">{formatIndianPhone(c.phone)}</span> },
    { key: "orders", header: "Orders", width: "90px", align: "right", cell: (c) => <span className="tabular-nums">{c.orders}</span> },
    {
      key: "bookings", header: "Bookings", width: "100px", align: "right",
      cell: (c) => <span className="tabular-nums" title={`${c.tableBookings} table, ${c.hallEnquiries} party hall`}>{c.tableBookings + c.hallEnquiries}</span>,
    },
    { key: "registered", header: "Joined", width: "130px", hideOnMobile: true, cell: (c) => <span className="whitespace-nowrap">{formatDate(c.registeredAt)}</span> },
    {
      key: "last", header: "Last activity", width: "130px",
      cell: (c) => c.lastActivityAt ? <span className="whitespace-nowrap">{formatDate(c.lastActivityAt)}</span> : <span className="text-muted">None yet</span>,
    },
    { key: "spent", header: "Total spent", width: "130px", align: "right", cell: (c) => <span className="font-semibold tabular-nums">{formatInr(c.totalSpent)}</span> },
  ];

  const filtered = search !== "" || filter !== "ALL";

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body-sm text-ink-soft" aria-live="polite">
        {data ? `${data.total} ${data.total === 1 ? "customer" : "customers"}${filtered ? " found" : ""} · verified by OTP`
          : error ? "The customer list could not be loaded." : "Loading customers…"}
      </p>

      <section aria-labelledby="customers-title" className="overflow-hidden rounded-lg border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <h2 id="customers-title" className="text-h4 font-semibold text-ink">All customers</h2>
          {canExport ? (
            <Button size="sm" variant="outline" loading={exporting} disabled={!data || data.total === 0 && !filtered} onClick={() => void exportCsv()}>Export CSV</Button>
          ) : null}
        </div>
        <div className="flex flex-col gap-3 border-t border-line px-5 py-4">
          <SearchFilter
            searchLabel="Search customers by name or mobile number" placeholder="Name or mobile number" onSearch={onSearch}
            activeFilter={filter} onFilter={(v) => { setFilter(v as CustomerFilter); setPage(0); }}
            filters={[
              { value: "ALL", label: "All" },
              { value: "ORDERED", label: "Have ordered" },
              { value: "BOOKED", label: "Have booked" },
              { value: "NO_ACTIVITY", label: "No activity yet" },
            ]}
          />
          <div className="w-full sm:w-64">
            <Select label="Sort by" value={sort} onChange={(e) => { setSort(e.target.value as CustomerSort); setPage(0); }} options={SORTS} />
          </div>
        </div>
        {error && !data ? (
          <EmptyState icon={<AlertIcon />} title="Customers could not be loaded" description={error} className="m-4"
            action={<Button variant="outline" onClick={load}>Try again</Button>} />
        ) : (
          <>
            {error ? <p role="alert" className="mx-5 mb-3 rounded-md bg-error-bg px-4 py-3 text-body-sm text-ink">{error}</p> : null}
            <div className={cn("border-t border-line transition-opacity", loading && data ? "opacity-60" : "")}>
              <DataTable caption="Customers" columns={columns} rows={data?.customers ?? []} rowKey={(c) => c.id} loading={!data}
                isSelected={(c) => c.id === openId}
                emptyTitle={filtered ? "No customers match" : "No customers yet"}
                emptyDescription={filtered ? "Try a different name, number or filter." : "Customers appear here after they sign in on the website with their mobile number."} />
            </div>
            {data && data.total > 0 ? (
              <div className="border-t border-line px-5 py-3">
                <Pagination page={data.page + 1} totalPages={data.totalPages} totalItems={data.total} pageSize={data.size} onPageChange={(p) => setPage(p - 1)} />
              </div>
            ) : null}
          </>
        )}
      </section>

      <p className="text-caption text-muted">
        Customer data is collected only through OTP login. Total spent is money received on food orders, less refunds.{" "}
        <Link href="/privacy" className="font-semibold text-brand-green hover:underline">Privacy policy</Link>
      </p>

      <CustomerDrawer customerId={openId} canViewPayments={canViewPayments} onClose={() => setOpenId(null)} />
    </div>
  );
}
