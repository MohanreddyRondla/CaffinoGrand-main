"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { CustomersBoard } from "./CustomersBoard";

/** Customers (Admin – Customers). Read-only directory; requires customers.view (Owner and Manager). */
export default function AdminCustomersPage() {
  return (
    <AdminPage title="Customers" meta="Verified by OTP" requires="customers.view">
      {(staff) => <CustomersBoard staff={staff} />}
    </AdminPage>
  );
}
