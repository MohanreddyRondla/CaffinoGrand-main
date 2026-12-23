"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { CouponsBoard } from "./CouponsBoard";

/** Coupons & offers: codes, their rules, usage and redemption history. Requires coupons.manage (Owner and Manager). */
export default function AdminCouponsPage() {
  return (
    <AdminPage title="Coupons & offers" meta="Checked on the server at every order" requires="coupons.manage">
      {() => <CouponsBoard />}
    </AdminPage>
  );
}
