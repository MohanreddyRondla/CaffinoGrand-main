import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { OrderTrackingView } from "./OrderTrackingView";

export const metadata: Metadata = { title: "Order tracking", robots: { index: false, follow: false } };

/** Customer-specific: rendered in the browser after the session check. */
export const instant = false;

async function Resolve({ params }: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await params;
  const n = Number(orderNumber);
  if (!Number.isSafeInteger(n) || n <= 0) notFound();
  return <OrderTrackingView orderNumber={n} />;
}

export default function OrderPage({ params }: PageProps<"/orders/[orderNumber]">) {
  return (
    <CustomerShell mobile={{ kind: "none" }}>
      <Suspense fallback={<div className="container-page py-16" aria-busy="true"><div className="mx-auto h-40 max-w-xl animate-pulse rounded-xl bg-cream" /></div>}>
        <Resolve params={params} />
      </Suspense>
    </CustomerShell>
  );
}
