"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { ReportsBoard } from "./ReportsBoard";

/** Reports (Admin – Reports). Requires reports.view (Owner and Manager); the payment report also needs payments.view. */
export default function AdminReportsPage() {
  return (
    <AdminPage title="Reports" meta="Sales, orders, bookings and payments" requires="reports.view">
      {() => <ReportsBoard />}
    </AdminPage>
  );
}
