import type { Metadata } from "next";
import BookingsView from "./BookingsView";

export const metadata: Metadata = { title: "Bookings" };
// Rendered in the browser after the session check (see AccountFrame); nothing to prerender.
export const instant = false;

export default function Page() {
  return <BookingsView />;
}
