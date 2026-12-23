import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/layout/InfoPage";
import { ButtonLink } from "@/components/ui/Button";
import { FoodImage } from "@/components/food/FoodImage";
import { VENUE_PHOTOS } from "@/lib/venue-photos";
import { ArrowRightIcon, BagIcon, CakeIcon, TableIcon } from "@/components/ui/icons";
import { Reveal, RevealText } from "@/components/ui/Reveal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "About Us",
  description: "Caffino Grand is a dining destination in Karimnagar, Telangana for great food, warm hospitality and celebrations.",
  alternates: { canonical: "/about" },
};

const OFFERS = [
  { icon: <BagIcon size={28} />, title: "Order Your Food", text: "Self pickup & drive-in pickup. Delivery coming soon.", href: "/menu", cta: "See the menu" },
  { icon: <TableIcon size={28} />, title: "Reserve a Table", text: "Free table reservations for family & friends.", href: "/book-a-table", cta: "Book a table" },
  { icon: <CakeIcon size={28} />, title: "Book Our Party Hall", text: "Birthdays, family functions, meetings and special events.", href: "/party-hall", cta: "Party hall" },
];

/** About page. There is no approved About design; it uses only approved copy and components. */
export default function AboutPage() {
  return (
    <InfoPage title="About Caffino Grand" crumb="About" subtitle={SITE.tagline}>
      <div className="flex flex-col gap-10 lg:gap-14">
        <section className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-12">
          <div className="max-w-3xl">
            <p className="eyebrow text-brand-green">Restaurant · Dining · Celebrations</p>
            <h2 className="mt-3 font-display text-h2 font-bold text-ink"><RevealText text="A Grand Dining Experience in Karimnagar" /></h2>
            <p className="mt-4 text-body-lg text-ink-soft">
              Delicious food, warm hospitality and the perfect place for family dining, get-togethers and celebrations.
            </p>
          </div>
          {/* Stock photo for now, labelled as such (lib/venue-photos.ts); replace with the restaurant's own. */}
          <Reveal variant="scale" className="relative overflow-hidden rounded-2xl shadow-md">
            <FoodImage src={VENUE_PHOTOS.table.src} alt={VENUE_PHOTOS.table.alt} placeholder="" brand="deep" sizes="(min-width: 1024px) 560px, 100vw" className="h-52 md:h-64" />
            {VENUE_PHOTOS.representative ? <span className="absolute right-3 bottom-3 rounded-full bg-black/55 px-2.5 py-1 text-caption text-white">Representative image</span> : null}
          </Reveal>
        </section>
        <section aria-labelledby="what-we-offer" className="flex flex-col gap-6">
          <h2 id="what-we-offer" className="font-display text-h3 font-bold text-ink"><RevealText text="What we offer" /></h2>
          <ul className="grid gap-4 md:grid-cols-3 md:gap-6">
            {OFFERS.map((o, i) => (
              <Reveal as="li" key={o.title} delay={i * 90} className="group flex flex-col gap-3 rounded-xl border border-line bg-white p-6 shadow-sm transition-shadow duration-300 hover:shadow-md">
                <span className="flex size-[52px] items-center justify-center rounded-full bg-brand-green-soft text-brand-green transition-[background-color,color,scale] duration-200 group-hover:scale-105 group-hover:bg-brand-green group-hover:text-white">{o.icon}</span>
                <h3 className="text-h4 font-semibold text-ink">{o.title}</h3>
                <p className="text-body-sm text-ink-soft">{o.text}</p>
                <Link href={o.href} className="group/link mt-auto inline-flex items-center gap-1.5 self-start rounded-sm text-body font-semibold text-brand-green hover:underline">{o.cta}<ArrowRightIcon size={18} className="transition-transform duration-200 group-hover/link:translate-x-0.5 motion-reduce:transform-none" /></Link>
              </Reveal>
            ))}
          </ul>
        </section>
        <Reveal as="section" className="flex flex-col items-start gap-4 rounded-2xl border border-line bg-white p-6 text-ink shadow-sm md:flex-row md:items-center md:justify-between md:p-10">
          <div>
            <p className="eyebrow text-brand-gold-ink">Visit us</p>
            <p className="mt-2 font-display text-h3 font-semibold">{SITE.locality}</p>
          </div>
          <ButtonLink href="/contact" variant="secondary" arrow>Contact &amp; visit</ButtonLink>
        </Reveal>
      </div>
    </InfoPage>
  );
}
