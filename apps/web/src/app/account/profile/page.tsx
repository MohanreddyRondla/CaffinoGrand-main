import type { Metadata } from "next";
import ProfileView from "./ProfileView";

export const metadata: Metadata = { title: "Profile" };
// Rendered in the browser after the session check (see AccountFrame); nothing to prerender.
export const instant = false;

export default function Page() {
  return <ProfileView />;
}
