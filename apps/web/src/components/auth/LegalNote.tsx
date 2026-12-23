import Link from "next/link";

/**
 * "By continuing you agree to the [Terms] and [Privacy policy]." The policy pages are not written
 * yet (content to be supplied by Caffino Grand), so the links point at their future routes.
 */
export function LegalNote() {
  return (
    <p className="text-caption text-muted">
      By continuing you agree to the{" "}
      <Link href="/terms" className="underline underline-offset-2 hover:text-ink-soft">
        Terms
      </Link>{" "}
      and{" "}
      <Link href="/privacy" className="underline underline-offset-2 hover:text-ink-soft">
        Privacy policy
      </Link>
      .
    </p>
  );
}
