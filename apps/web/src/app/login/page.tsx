import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { CustomerLoginFlow } from "@/components/auth/CustomerLoginFlow";

export const metadata: Metadata = { title: "Login" };

export default function LoginPage() {
  return (
    <AuthShell
      headline={["Order ahead.", "Skip the wait."]}
      intro="Log in with your mobile number to order for pickup, book tables and track party hall enquiries."
      mobileIntro="Log in with your mobile number."
    >
      <Suspense fallback={<div className="h-80" aria-busy="true" />}>
        <CustomerLoginFlow />
      </Suspense>
    </AuthShell>
  );
}
