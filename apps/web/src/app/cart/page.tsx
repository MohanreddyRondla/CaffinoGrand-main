import type { Metadata } from "next";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { PageHeader } from "@/components/layout/PageParts";
import { CartView } from "./CartView";

export const metadata: Metadata = { title: "Your Cart", robots: { index: false } };

/** The cart lives in the browser, so the page renders only after it has loaded there. */
export const instant = false;

export default function CartPage() {
  return (
    <CustomerShell mobile={{ kind: "appbar", title: "Your Cart", backHref: "/menu" }}>
      <PageHeader
        title="Your Cart"
        subtitle="Review your items, choose how you will collect your order, then check out."
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Menu", href: "/menu" }, { label: "Cart" }]}
        className="hidden md:block"
      />
      <CartView />
    </CustomerShell>
  );
}
