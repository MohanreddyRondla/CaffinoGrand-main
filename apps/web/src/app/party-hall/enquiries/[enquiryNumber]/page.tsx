import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { EnquiryView } from "./EnquiryView";

export const metadata: Metadata = { title: "Your party hall enquiry", robots: { index: false, follow: false } };

/** Customer-specific: rendered in the browser after the session check. */
export const instant = false;

async function Resolve({ params }: { params: Promise<{ enquiryNumber: string }> }) {
  const { enquiryNumber } = await params;
  const n = Number(enquiryNumber);
  if (!Number.isSafeInteger(n) || n <= 0) notFound();
  return <EnquiryView enquiryNumber={n} />;
}

export default function EnquiryPage({ params }: PageProps<"/party-hall/enquiries/[enquiryNumber]">) {
  return (
    <CustomerShell mobile={{ kind: "none" }}>
      <Suspense fallback={<div className="container-page py-16" aria-busy="true"><div className="mx-auto h-40 max-w-xl animate-pulse rounded-xl bg-cream" /></div>}>
        <Resolve params={params} />
      </Suspense>
    </CustomerShell>
  );
}
