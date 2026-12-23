"use client";

import Link from "next/link";
import { AccountCard } from "@/components/account/AccountContext";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { CakeIcon, TableIcon } from "@/components/ui/icons";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useApiQuery } from "@/hooks/useApiCall";
import { customerApi } from "@/lib/customer-api";
import { formatDate, formatInr, formatTime } from "@/lib/format";

const EVENT: Record<string, string> = { BIRTHDAY: "Birthday", ANNIVERSARY: "Anniversary", CORPORATE: "Corporate", FAMILY_FUNCTION: "Family function", OTHER: "Event" };

export default function BookingsPage() {
  const { data, error, loading, reload } = useApiQuery(customerApi.bookings);

  if (loading) {
    return <AccountCard title="My bookings"><div aria-busy="true"><Skeleton className="h-40 rounded-lg" /></div></AccountCard>;
  }
  if (error || !data) {
    return (
      <AccountCard title="My bookings">
        <EmptyState title="Bookings could not be loaded" description={error?.message} action={<Button variant="outline" onClick={() => void reload()}>Try again</Button>} />
      </AccountCard>
    );
  }
  return (
    <>
      <AccountCard title="Table bookings">
        {data.tableBookings.length ? (
          <ul className="flex flex-col gap-3">
            {data.tableBookings.map((b) => (
              <li key={b.bookingNumber} className="relative flex flex-col gap-1 rounded-lg border border-line p-4 transition-colors hover:border-brand-green hover:bg-warm-white">
                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/bookings/${b.bookingNumber}`} className="text-body font-semibold text-ink after:absolute after:inset-0 after:rounded-lg hover:text-brand-green">Booking #{b.bookingNumber}</Link>
                  <StatusBadge kind="tableBooking" status={b.status} audience="customer" />
                </div>
                <p className="text-body-sm text-ink-soft">
                  {formatDate(b.startsAt, "long")} at {formatTime(b.startsAt)} · {b.partySize} {b.partySize === 1 ? "guest" : "guests"}
                  {b.seatingPreference ? ` · ${b.seatingPreference}` : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<TableIcon />} title="No table bookings yet" description="Free table reservations for family & friends." action={<ButtonLink href="/book-a-table" arrow>Book a Table</ButtonLink>} />
        )}
      </AccountCard>
      <AccountCard title="Party hall enquiries">
        {data.partyHallEnquiries.length ? (
          <ul className="flex flex-col gap-3">
            {data.partyHallEnquiries.map((e) => (
              <li key={e.enquiryNumber} className="relative flex flex-col gap-1 rounded-lg border border-line p-4 transition-colors hover:border-brand-green hover:bg-warm-white">
                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/party-hall/enquiries/${e.enquiryNumber}`} className="text-body font-semibold text-ink after:absolute after:inset-0 after:rounded-lg hover:text-brand-green">Enquiry #{e.enquiryNumber}</Link>
                  <StatusBadge kind="partyHall" status={e.status} audience="customer" />
                </div>
                <p className="text-body-sm text-ink-soft">
                  {EVENT[e.eventType] ?? e.eventType} · {formatDate(e.eventDate, "long")}{e.slotLabel ? ` · ${e.slotLabel}` : ""} · {e.guestCount} guests
                </p>
                {e.quotedAmount ? (
                  <p className="text-body-sm text-ink">
                    Quote {formatInr(e.quotedAmount)}{e.advancePaidAmount && e.advancePaidAmount !== "0.00" ? ` · Advance paid ${formatInr(e.advancePaidAmount)}` : ""}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CakeIcon />} title="No party hall enquiries yet" description="Birthdays, family functions, meetings and special events." action={<ButtonLink href="/party-hall" variant="outline" arrow>Party Hall</ButtonLink>} />
        )}
      </AccountCard>
    </>
  );
}
