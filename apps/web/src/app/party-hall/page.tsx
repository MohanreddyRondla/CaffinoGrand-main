import { VENUE_PHOTOS } from "@/lib/venue-photos";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/InfoPage";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { PageHeader } from "@/components/layout/PageParts";
import { CakeIcon } from "@/components/ui/icons";
import { PartyHallGate } from "./PartyHallGate";
import { PartyHallView } from "./PartyHallView";

export const metadata: Metadata = {
  title: "Party Hall",
  description: "Birthdays, family functions, meetings and special events at the Caffino Grand party hall in Karimnagar.",
  alternates: { canonical: "/party-hall" },
};

/**
 * Party Hall (approved designs "Party Hall – Desktop / Mobile"). Until the owner configures the
 * hall capacity and at least one slot, the existing "opens soon" page is shown unchanged; the
 * enquiry page replaces it in the browser once the API reports enquiries as open.
 */
export default function PartyHallPage() {
  return (
    <PartyHallGate
      closed={
        <ComingSoon
          title="Party Hall"
          crumb="Party Hall"
          icon={<CakeIcon />}
          photo={VENUE_PHOTOS.partyHall}
          heading="Party hall enquiries open soon"
          text="A perfect space for birthdays, family functions, meetings and special events. Until online enquiries are live, please contact the restaurant."
          actions={[{ label: "Contact us", href: "/contact" }]}
        />
      }
      open={
        <CustomerShell footer="compact" mobile={{ kind: "appbar", title: "Party Hall", backHref: "/" }}>
          <PageHeader
            title="Party Hall"
            subtitle="Host birthdays, family functions and corporate events. Send an enquiry and our team will get back to you."
            breadcrumb={[{ label: "Home", href: "/" }, { label: "Party Hall" }]}
            className="hidden md:block"
          />
          <PartyHallView />
        </CustomerShell>
      }
    />
  );
}
