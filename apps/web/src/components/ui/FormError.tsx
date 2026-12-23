import { Alert } from "./Alert";

/** Inline error message, announced to screen readers. Built on <Alert tone="error">. */
export function FormError({ message, id }: { message?: string | null; id?: string }) {
  if (!message) return null;
  return (
    <Alert tone="error" role="alert" id={id} size="sm">
      {message}
    </Alert>
  );
}

/** Neutral information banner (e.g. "Your session has expired"). Built on <Alert tone="info">. */
export function InfoBanner({ children }: { children: React.ReactNode }) {
  return (
    <Alert tone="info" role="status" size="sm">
      {children}
    </Alert>
  );
}
