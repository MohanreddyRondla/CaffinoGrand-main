import type { Metadata } from "next";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { PageHeader } from "@/components/layout/PageParts";
import { BookTableView } from "./BookTableView";

export const metadata: Metadata = {
  title: "Book a Table",
  description: "Free table reservations at Caffino Grand, Karimnagar.",
  alternates: { canonical: "/book-a-table" },
};

/** Availability is read live in the browser (it changes minute to minute). */
export const instant = false;

/**
 * Book a Table (approved designs "Book a Table – Desktop / Mobile"): 1 date & guests, 2 time,
 * 3 seating preference, 4 your details, and the booking summary with "Confirm Booking".
 */
export default function BookATablePage() {
  return (
    <CustomerShell mobile={{ kind: "appbar", title: "Book a Table", backHref: "/" }}>
      <PageHeader
        title="Book a Table"
        subtitle="Reserve a table in a few steps."
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Book a Table" }]}
        className="hidden md:block"
      />
      <BookTableView />
    </CustomerShell>
  );
}
