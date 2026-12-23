import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { PageHeader } from "@/components/layout/PageParts";
import { ButtonLink } from "@/components/ui/Button";
import { ChatBubbleIcon, ClockIcon, InfoIcon, MapPinIcon, PhoneIcon, UserIcon } from "@/components/ui/icons";
import { LocationLinks, RestaurantLocationMap } from "@/components/maps/RestaurantLocationMap";
import { restaurantCoordinates } from "@/lib/maps";
import { publicApi } from "@/lib/public-api";
import { directionsUrl, formatAddress, formatOpeningHours, phoneDisplay, whatsappUrl } from "@/lib/restaurant";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact & Visit",
  description: "Find Caffino Grand in Karimnagar, Telangana. Call, WhatsApp or drop by for pickup.",
  alternates: { canonical: "/contact" },
};

function InfoCard({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-4 rounded-xl border border-line bg-white px-4 py-3.5 md:px-5 md:py-4">
      <span className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-brand-green-soft text-brand-green md:flex">{icon}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-caption text-muted">{label}</span>
        <span className="text-body font-semibold break-words text-ink">{children}</span>
      </span>
    </li>
  );
}

async function ContactContent() {
  const res = await publicApi.restaurant();
  const info = res.ok ? res.data : null;
  const address = formatAddress(info);
  const phone = phoneDisplay(info?.phone);
  const whatsapp = phoneDisplay(info?.whatsapp);
  const hours = formatOpeningHours(info?.openingHours);
  const directions = directionsUrl(info);
  const wa = whatsappUrl(info?.whatsapp);
  const missing = !address || !phone || !hours;

  const actions = [
    phone ? { href: `tel:${info?.phone}`, label: "Call", variant: "outline" as const } : null,
    wa ? { href: wa, label: "WhatsApp", variant: "secondary" as const, external: true } : null,
    directions ? { href: directions, label: "Directions", variant: "primary" as const, external: true } : null,
  ].filter((a) => a !== null);

  const hasPin = restaurantCoordinates(info) !== null;

  return (
    <>
      <div className="container-page grid gap-6 pt-0 pb-28 md:py-10 md:pb-10 lg:grid-cols-2 lg:gap-10 xl:grid-cols-[480px_1fr]">
        {/* One map for every width: first (edge to edge) on phones, the right-hand column on desktop. */}
        <div className="flex min-w-0 flex-col gap-4 md:gap-6 lg:order-last">
          <RestaurantLocationMap className="-mx-(--gutter) h-[300px] md:mx-0 md:h-[380px] md:rounded-2xl md:border md:border-line md:shadow-md lg:h-[420px]" />
          <LocationLinks all />
          {!hasPin && directions ? (
            <ButtonLink href={directions} variant="secondary" arrow target="_blank" rel="noopener noreferrer" className="hidden self-start md:inline-flex">Get directions</ButtonLink>
          ) : null}
          <section aria-labelledby="get-in-touch" className="hidden flex-col gap-4 rounded-xl border border-line bg-white p-6 shadow-sm md:flex">
            <h2 id="get-in-touch" className="font-display text-h3 font-semibold text-ink">Get in touch</h2>
            {actions.length > 0 ? (
              <>
                <p className="text-body-sm text-ink-soft">Call or message us for pickup orders, table bookings and party hall enquiries.</p>
                <div className="flex flex-wrap gap-3">
                  {actions.map((a) => (
                    <ButtonLink key={a.label} href={a.href} variant={a.variant} arrow {...(a.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{a.label}</ButtonLink>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-body-sm text-ink-soft">Phone and WhatsApp contact options will be available here soon.</p>
            )}
          </section>
        </div>

        <ul className="flex min-w-0 flex-col gap-3 md:gap-4">
          <InfoCard icon={<MapPinIcon size={22} />} label="Address">{address ?? SITE.locality}</InfoCard>
          {phone ? <InfoCard icon={<PhoneIcon size={22} />} label="Phone"><a href={`tel:${info?.phone}`} className="hover:text-brand-green hover:underline">{phone}</a></InfoCard> : null}
          {whatsapp && wa ? <InfoCard icon={<ChatBubbleIcon size={22} />} label="WhatsApp"><a href={wa} target="_blank" rel="noopener noreferrer" className="hover:text-brand-green hover:underline">{whatsapp}</a></InfoCard> : null}
          {hours ? <InfoCard icon={<ClockIcon size={22} />} label="Opening hours">{hours.map((h) => <span key={h} className="block">{h}</span>)}</InfoCard> : null}
          {info?.email ? <InfoCard icon={<UserIcon size={22} />} label="Email"><a href={`mailto:${info.email}`} className="hover:text-brand-green hover:underline">{info.email}</a></InfoCard> : null}
          {missing ? (
            <li className="flex items-start gap-3 rounded-md bg-info-bg px-4 py-3 text-body-sm text-info">
              <InfoIcon size={18} className="mt-0.5 shrink-0" />
              {res.ok ? "Our full address, phone number and opening hours will be published here soon." : "Contact details could not be loaded right now. Please refresh the page."}
            </li>
          ) : null}
        </ul>
      </div>
      {actions.length > 0 ? (
        <div data-sticky-actions className="fixed inset-x-0 bottom-0 z-(--z-sticky) grid grid-flow-col gap-3 bg-white px-4 pt-3 pb-safe-bar shadow-md md:hidden">
          {actions.map((a) => (
            <ButtonLink key={a.label} href={a.href} variant={a.variant} arrow size="md" className="px-3" {...(a.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{a.label}</ButtonLink>
          ))}
        </div>
      ) : null}
    </>
  );
}

export default function ContactPage() {
  return (
    <CustomerShell mobile={{ kind: "appbar", title: "Contact & Visit", backHref: "/" }}>
      <PageHeader
        className="hidden md:block"
        title="Contact & Visit"
        subtitle="Find us in Karimnagar, Telangana. Call, WhatsApp or drop by for pickup."
        breadcrumb={[{ label: "Home", href: "/" }, { label: "Contact" }]}
      />
      <Suspense fallback={<div className="container-page py-10" aria-busy="true"><div className="h-64 animate-pulse rounded-xl bg-cream" /></div>}>
        <ContactContent />
      </Suspense>
    </CustomerShell>
  );
}
