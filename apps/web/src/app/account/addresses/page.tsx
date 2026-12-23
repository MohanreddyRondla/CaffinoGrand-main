import type { Metadata } from "next";
import AddressesView from "./AddressesView";

export const metadata: Metadata = { title: "Addresses" };
// Rendered in the browser after the session check (see AccountFrame); nothing to prerender.
export const instant = false;

export default function Page() {
  return <AddressesView />;
}
