import type { Metadata } from "next";
import AccountOverview from "./AccountOverview";

export const metadata: Metadata = { title: { absolute: "My account | Caffino Grand" } };
// Rendered in the browser after the session check (see AccountFrame); nothing to prerender.
export const instant = false;

export default function Page() {
  return <AccountOverview />;
}
