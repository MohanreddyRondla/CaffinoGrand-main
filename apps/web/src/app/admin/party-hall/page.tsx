"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { EnquiriesBoard } from "./EnquiriesBoard";

/** Party hall enquiries (Admin – Party Hall). Owners and managers; kitchen staff have no access. */
export default function AdminPartyHallPage() {
  return (
    <AdminPage title="Party hall enquiries" requires="party_hall.view">
      {(staff) => <EnquiriesBoard staff={staff} />}
    </AdminPage>
  );
}
