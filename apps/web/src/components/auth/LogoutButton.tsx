"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { refreshCustomerSession } from "@/hooks/useSiteData";
import { customerAuth, staffAuth } from "@/lib/auth";

/** "Log out" with a confirmation dialog. Ends the server session, then leaves the page. */
export function LogoutButton({ audience }: { audience: "customer" | "staff" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await (audience === "staff" ? staffAuth.logout() : customerAuth.logout());
    } catch {
      // Already logged out or expired: leave anyway.
    }
    if (audience === "customer") refreshCustomerSession();
    router.replace(audience === "staff" ? "/admin/login" : "/");
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Log out
      </Button>
      <ConfirmDialog
        open={open}
        title="Log out?"
        description={
          audience === "staff"
            ? "You will need your email and password to sign in again."
            : "You can log in again any time with your mobile number."
        }
        confirmLabel="Log out"
        busy={busy}
        onConfirm={() => void logout()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
