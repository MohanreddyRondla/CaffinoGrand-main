"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { SettingsBoard } from "./SettingsBoard";

/** Settings (Admin – Settings). Requires settings.view; only the Owner (settings.manage) can save. */
export default function AdminSettingsPage() {
  return (
    <AdminPage title="Settings" meta="Restaurant, ordering, booking and payments" requires="settings.view">
      {(staff) => <SettingsBoard staff={staff} />}
    </AdminPage>
  );
}
