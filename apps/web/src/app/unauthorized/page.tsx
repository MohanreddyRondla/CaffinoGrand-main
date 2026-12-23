import type { Metadata } from "next";
import Link from "next/link";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { LockIcon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Access denied", robots: { index: false, follow: false } };

/** Shown when a signed-in user opens something their role does not allow (API returned 403). */
export default function UnauthorizedPage() {
  return (
    <CustomerShell announcement={false}>
      <div className="container-page flex flex-1 items-center justify-center py-16">
        <EmptyState
          headingLevel={1}
          className="w-full max-w-lg border-solid"
          icon={<LockIcon />}
          title="You don’t have access to this page"
          description="Your account can’t open this page. If you think this is a mistake, please contact the restaurant."
          action={
            <div className="flex flex-col items-center gap-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <ButtonLink href="/" arrow>Go to home</ButtonLink>
                <ButtonLink href="/contact" variant="outline">Contact us</ButtonLink>
              </div>
              <Link href="/admin" className="rounded-sm text-body-sm text-ink-soft underline-offset-2 hover:text-brand-green hover:underline">Restaurant staff: back to the admin dashboard</Link>
            </div>
          }
        />
      </div>
    </CustomerShell>
  );
}
