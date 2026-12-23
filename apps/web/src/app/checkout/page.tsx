import type { Metadata } from "next";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { PageHeader } from "@/components/layout/PageParts";
import { CheckoutView } from "./CheckoutView";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

/** Renders only after the browser confirms the customer's session and reads the cart. */
export const instant = false;

export default function CheckoutPage() {
  return (
    <CustomerShell mobile={{ kind: "appbar", title: "Checkout", backHref: "/cart" }}>
      <PageHeader
        title="Checkout"
        subtitle="Pickup only at launch – self pickup or drive-in. Delivery is coming soon."
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Cart", href: "/cart" }, { label: "Checkout" }]}
        className="hidden md:block"
      />
      <CheckoutView />
    </CustomerShell>
  );
}
