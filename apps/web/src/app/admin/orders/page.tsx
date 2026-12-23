"use client";

import { useCallback, useState } from "react";
import { AdminPage } from "@/components/admin/AdminGate";
import type { StoreStatus } from "@/components/admin/AdminHeader";
import { OrdersBoard } from "./OrdersBoard";

/** Orders board for the kitchen and counter (orders.view). */
export default function AdminOrdersPage() {
  const [store, setStore] = useState<StoreStatus>(null);
  const onAcceptingChange = useCallback((accepting: boolean) => setStore(accepting ? "accepting" : "paused"), []);
  return (
    <AdminPage title="Orders" meta="Pickup only" requires="orders.view" storeStatus={store}>
      {(staff) => <OrdersBoard staff={staff} onAcceptingChange={onAcceptingChange} />}
    </AdminPage>
  );
}
