"use client";

import { usePathname } from "next/navigation";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { AlertIcon } from "@/components/ui/icons";

/**
 * Error boundary for unexpected rendering errors: a friendly message and a retry. On customer pages it
 * keeps the site header and footer so visitors are not stranded; under /admin it renders on its own
 * (the admin layout around it stays in place).
 */
export default function RouteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  const admin = pathname?.startsWith("/admin") ?? false;
  const content = (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <EmptyState
        headingLevel={admin ? 2 : 1}
        className="w-full max-w-lg border-solid"
        icon={<AlertIcon />}
        title="Something went wrong"
        description="Please try again. If the problem continues, refresh the page in a minute."
        action={
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button onClick={reset}>Try again</Button>
            <ButtonLink href={admin ? "/admin" : "/"} variant="outline">{admin ? "Back to the dashboard" : "Go to home"}</ButtonLink>
          </div>
        }
      />
    </div>
  );
  return admin ? content : <CustomerShell announcement={false}>{content}</CustomerShell>;
}
