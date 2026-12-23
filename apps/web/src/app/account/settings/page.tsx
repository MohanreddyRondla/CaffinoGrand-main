import type { Metadata } from "next";
import SettingsView from "./SettingsView";

export const metadata: Metadata = { title: "Settings" };
// Rendered in the browser after the session check (see AccountFrame); nothing to prerender.
export const instant = false;

export default function Page() {
  return <SettingsView />;
}
