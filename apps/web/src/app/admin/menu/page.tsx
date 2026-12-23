"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { MenuBoard } from "./MenuBoard";

/** Menu management (Admin – Menu). Requires menu.view; changes need menu.manage (checked by the API too). */
export default function AdminMenuPage() {
  return (
    <AdminPage title="Menu" meta="Categories, dishes, prices and availability" requires="menu.view">
      {(staff) => <MenuBoard staff={staff} />}
    </AdminPage>
  );
}
