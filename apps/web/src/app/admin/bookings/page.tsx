"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { formatDate } from "@/lib/format";
import { BookingsBoard } from "./BookingsBoard";

/** Table bookings (Admin – Table Bookings; Admin Bookings – Mobile). Owners and managers only. */
export default function AdminBookingsPage() {
  return (
    <AdminPage title="Table bookings" meta={() => formatDate(new Date(), "long")} requires="table_bookings.view">
      {(staff) => <BookingsBoard staff={staff} />}
    </AdminPage>
  );
}
