import type { Metadata } from "next";
import { PolicyPage } from "@/components/layout/PolicyPage";

export const metadata: Metadata = { title: "Refund & Cancellation", alternates: { canonical: "/refund-policy" } };

export default function RefundPolicyPage() {
  return <PolicyPage title="Refund & Cancellation" policy="refund" />;
}
