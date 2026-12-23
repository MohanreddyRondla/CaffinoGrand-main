import type { Metadata } from "next";
import { AccountFrame } from "@/components/account/AccountFrame";

export const metadata: Metadata = {
  title: { default: "My account", template: "%s | My account | Caffino Grand" },
  robots: { index: false, follow: false },
};

// The account pages render only after the browser has confirmed the customer's session, so there
// is nothing customer-specific to prerender; opt out of instant-navigation validation here.
export const instant = false;

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return <AccountFrame>{children}</AccountFrame>;
}
