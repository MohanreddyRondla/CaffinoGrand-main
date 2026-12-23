import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { StaffLoginForm } from "@/components/auth/StaffLoginForm";

export const metadata: Metadata = { title: "Staff sign in", robots: { index: false, follow: false } };

export default function StaffLoginPage() {
  return (
    <AuthShell
      audience="staff"
      closeHref="/admin/login"
      intro="Orders, bookings, party hall enquiries and the menu, in one place."
      mobileIntro="Staff sign in."
    >
      <Suspense fallback={<div className="h-96" aria-busy="true" />}>
        <StaffLoginForm />
      </Suspense>
    </AuthShell>
  );
}
