"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { NotificationsBoard } from "./NotificationsBoard";

/** All of the signed-in staff member's notifications. Open to every staff account: each person sees only their own. */
export default function AdminNotificationsPage() {
  return (
    <AdminPage title="Notifications" meta="Your notifications">
      {(staff) => <NotificationsBoard staff={staff} />}
    </AdminPage>
  );
}
