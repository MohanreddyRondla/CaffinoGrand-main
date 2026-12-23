"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { PaymentsBoard } from "./PaymentsBoard";

/** Payments (owners and managers: payments.view; refunds need payments.refund). Kitchen staff have no access. */
export default function AdminPaymentsPage() {
  return (
    <AdminPage title="Payments" requires="payments.view">
      {(staff) => <PaymentsBoard staff={staff} />}
    </AdminPage>
  );
}
