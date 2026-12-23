"use client";

import { AdminPage } from "@/components/admin/AdminGate";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { AlertIcon } from "@/components/ui/icons";

/** Admin "page not found", shown inside the admin frame (signed-in staff only). */
export default function AdminNotFound() {
  return (
    <AdminPage title="Page not found">
      {() => (
        <EmptyState
          headingLevel={2}
          icon={<AlertIcon />}
          title="This admin page does not exist"
          description="The address may be mistyped, or the page may have moved. Use the menu to choose a section."
          action={<ButtonLink href="/admin" variant="outline">Back to the dashboard</ButtonLink>}
        />
      )}
    </AdminPage>
  );
}
