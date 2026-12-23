import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { BookingConfirmedView } from "./BookingConfirmedView";

export const metadata: Metadata = { title: "Your table booking", robots: { index: false, follow: false } };

/** Customer-specific: rendered in the browser after the session check. */
export const instant = false;

async function Resolve({ params }: { params: Promise<{ bookingNumber: string }> }) {
  const { bookingNumber } = await params;
  const n = Number(bookingNumber);
  if (!Number.isSafeInteger(n) || n <= 0) notFound();
  return <BookingConfirmedView bookingNumber={n} />;
}

export default function BookingPage({ params }: PageProps<"/bookings/[bookingNumber]">) {
  return (
    <CustomerShell mobile={{ kind: "none" }}>
      <Suspense fallback={<div className="container-page py-16" aria-busy="true"><div className="mx-auto h-40 max-w-xl animate-pulse rounded-xl bg-cream" /></div>}>
        <Resolve params={params} />
      </Suspense>
    </CustomerShell>
  );
}
