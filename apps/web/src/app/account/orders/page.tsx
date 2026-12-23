import type { Metadata } from "next";
import OrdersView from "./OrdersView";

export const metadata: Metadata = { title: "Orders" };
// Rendered in the browser after the session check (see AccountFrame); nothing to prerender.
export const instant = false;

export default function Page() {
  return <OrdersView />;
}
