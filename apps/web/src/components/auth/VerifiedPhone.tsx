import { Badge } from "@/components/ui/Badge";
import { formatIndianPhone } from "@/lib/format";

/**
 * The signed-in customer's mobile number in a form: shown as text with a "Verified" badge (it is the
 * number verified by OTP and cannot be edited there), not as an empty-looking disabled input.
 * Without a session it explains that the number is verified with a one-time code on submit.
 */
export function VerifiedPhone({ phone, action = "submit" }: { phone: string | null; action?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label font-semibold text-ink">Mobile number</span>
      {phone ? (
        <>
          <p className="flex h-12 items-center gap-3 rounded-md bg-cream px-4">
            <span className="text-body text-ink tabular-nums">{formatIndianPhone(phone)}</span>
            <Badge tone="success" className="ml-auto">Verified</Badge>
          </p>
          <span className="text-caption text-muted">Verified via OTP at login</span>
        </>
      ) : (
        <p className="rounded-md border border-dashed border-line bg-cream px-4 py-3 text-body-sm text-ink-soft">
          You&apos;ll verify your mobile number with a one-time code when you {action}.
        </p>
      )}
    </div>
  );
}
