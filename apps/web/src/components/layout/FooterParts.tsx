"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, ArrowUpIcon, ClockIcon, MailIcon, MapPinIcon, PhoneIcon } from "@/components/ui/icons";
import { useRestaurant } from "@/hooks/useSiteData";
import { cn } from "@/lib/cn";
import { directionsUrl, formatAddress, formatOpeningHours, phoneDisplay } from "@/lib/restaurant";
import { SITE } from "@/lib/site";

const pill = "group/pill inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-brand-gold/70 px-5 text-label font-semibold text-white transition-[background-color,color,border-color] duration-[250ms] ease-(--ease-smooth) hover:border-brand-gold hover:bg-brand-gold hover:text-ink";

function ContactItem({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-brand-gold">{icon}</span>
      <span className="min-w-0 text-[15px] leading-6 text-white/80"><span className="sr-only">{label}: </span>{children}</span>
    </li>
  );
}

/**
 * "Visit Us" column of the footer. Everything comes from the published restaurant settings (the same source
 * as the Contact page): the address (the town alone until an address is published), and the phone, opening
 * hours and email only when the owner has supplied them. Nothing is filled in with examples.
 * "Get directions" appears when there is a published position or address to route to; otherwise the button
 * leads to the Contact page.
 */
export function FooterContact() {
  const restaurant = useRestaurant();
  const address = formatAddress(restaurant ?? null);
  const hours = formatOpeningHours(restaurant?.openingHours);
  const phone = phoneDisplay(restaurant?.phone);
  const directions = directionsUrl(restaurant ?? null);
  const link = "underline-offset-4 transition-colors duration-[250ms] hover:text-white hover:underline";
  return (
    <address className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 not-italic sm:flex-col sm:items-start">
      <ul className="flex flex-col gap-2">
        <ContactItem icon={<MapPinIcon size={18} strokeWidth={1.75} />} label="Address">{address ?? SITE.locality}</ContactItem>
        {phone ? <ContactItem icon={<PhoneIcon size={18} strokeWidth={1.75} />} label="Phone"><a href={`tel:${restaurant?.phone}`} className={link}>{phone}</a></ContactItem> : null}
        {hours ? <ContactItem icon={<ClockIcon size={18} strokeWidth={1.75} />} label="Opening hours">{hours.map((h) => <span key={h} className="block">{h}</span>)}</ContactItem> : null}
        {restaurant?.email ? <ContactItem icon={<MailIcon size={18} strokeWidth={1.75} />} label="Email"><a href={`mailto:${restaurant.email}`} className={cn(link, "break-all")}>{restaurant.email}</a></ContactItem> : null}
      </ul>
      {directions ? (
        <a href={directions} target="_blank" rel="noopener noreferrer" className={pill}>
          Get directions<ArrowRightIcon size={16} className="transition-transform duration-200 group-hover/pill:translate-x-[3px] motion-reduce:transform-none" /><span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <Link href="/contact" className={pill}>
          Contact &amp; visit<ArrowRightIcon size={16} className="transition-transform duration-200 group-hover/pill:translate-x-[3px] motion-reduce:transform-none" />
        </Link>
      )}
    </address>
  );
}

/** Round "Back to top" button in the bottom bar: fades in once the page has been scrolled a screen or so. */
export function BackToTop() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const onScroll = () => setShown((was) => { const now = window.scrollY > 600; return was === now ? was : now; });
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <button
      type="button"
      aria-label="Back to top"
      tabIndex={shown ? 0 : -1}
      onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
      className={cn(
        "inline-flex size-11 items-center justify-center rounded-full border border-brand-gold/70 text-brand-gold transition-[opacity,background-color,color,translate] duration-[250ms] ease-(--ease-smooth) hover:bg-brand-gold hover:text-ink motion-safe:hover:-translate-y-0.5",
        shown ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <ArrowUpIcon size={18} strokeWidth={1.75} />
    </button>
  );
}
