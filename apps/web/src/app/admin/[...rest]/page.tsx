import { notFound } from "next/navigation";

/**
 * Any /admin/… address without a page shows the admin "page not found" (app/admin/not-found.tsx)
 * inside the admin frame, instead of the customer 404 with the customer header and footer.
 */
export default function AdminUnknownPage(): never {
  notFound();
}
