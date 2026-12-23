import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { CategoryCard } from "@/components/food/CategoryCard";
import { FoodImage } from "@/components/food/FoodImage";
import { SectionHeader } from "@/components/layout/PageParts";
import { VENUE_PHOTOS } from "@/lib/venue-photos";
import { DishRow, SECTION } from "@/components/home/MenuCollections";
import { LocationLinks, RestaurantLocationMap } from "@/components/maps/RestaurantLocationMap";
import { ButtonLink } from "@/components/ui/Button";
import { Carousel } from "@/components/ui/Carousel";
import { Reveal, RevealText } from "@/components/ui/Reveal";
import { Skeleton } from "@/components/ui/Feedback";
import { BagIcon, CakeIcon, ClockIcon, MapPinIcon, PhoneIcon, QualityIcon, StarIcon, TableIcon, UtensilsIcon } from "@/components/ui/icons";
import { restaurantCoordinates } from "@/lib/maps";
import { publicApi } from "@/lib/public-api";
import { directionsUrl, formatAddress, formatOpeningHours, phoneDisplay } from "@/lib/restaurant";
import { SITE } from "@/lib/site";

/* Homepage sections (designs/2 - Customer Website.html → Home – Desktop / Tablet / Mobile). */

/** Order of the hero entrance (globals.css → .hero-in): each step starts 110ms after the one before. */
const step = (n: number) => ({ "--stagger": n }) as CSSProperties;

/**
 * Hero (4.9): warm cream, dark copy (overline, display headline, supporting text, 3 CTAs) + photo.
 * Entrance on load (about one second in all): overline, the headline word by word, the supporting text, the
 * buttons, while the photo fades in and rises slightly. On desktop the photo drifts a little as the page
 * scrolls (browsers with scroll-driven animations only). None of it with reduced motion. The background is
 * plain cream: no gradient, glow or overlay. (The green header above it is unchanged.)
 */
export function HomeHero({ photo }: { photo?: ReactNode } = {}) {
  return (
    <section className="relative overflow-x-clip bg-cream text-ink">
      {/* Bottom padding = the service strip's overlap (16 / 40 / 48px) plus 40–48px of cream below the photo. */}
      <div className="relative container-page flex flex-col gap-6 pt-8 pb-16 md:pt-12 md:pb-20 xl:flex-row xl:items-center xl:justify-between xl:gap-16 lg:pt-[72px] lg:pb-24">
        <div className="flex flex-col gap-4 md:gap-6 xl:w-[560px] xl:shrink-0 2xl:w-[600px]">
          {/* Deep gold: the bright brand gold is unreadable on cream. */}
          <p className="hero-in eyebrow text-brand-gold-ink" style={step(0)}>Restaurant · Dining · Celebrations</p>
          <h1 className="font-display text-h2 font-bold md:max-w-[600px] md:text-h1 md:tracking-[-0.25px] lg:text-display lg:tracking-[-0.5px]">
            <RevealText immediate text="A Grand Dining Experience in Karimnagar" />
          </h1>
          <p className="hero-in text-body text-ink-soft md:max-w-[600px] md:text-body-lg lg:max-w-[520px]" style={step(5)}>
            Delicious food, warm hospitality and the perfect place for family dining, get-togethers and celebrations.
          </p>
          <div className="hero-in flex flex-col gap-4 pt-2 md:flex-row md:flex-wrap md:gap-3 xl:flex-nowrap" style={step(7)}>
            <ButtonLink href="/menu" arrow>Order Food</ButtonLink>
            <ButtonLink href="/book-a-table" variant="outline" arrow>Book a Table</ButtonLink>
            <ButtonLink href="/party-hall" variant="outline" arrow>Book Party Hall</ButtonLink>
          </div>
        </div>
        {/* Phones: the height follows the screen width (about 2:3 of it), never under 220px or over 320px, so the photo keeps
            the same proportions from a 320px phone to a large one. Fixed heights from tablet up, as designed. */}
        <div className="parallax-soft h-[clamp(220px,66vw,320px)] w-full md:h-[340px] lg:h-[400px] xl:h-[420px] xl:w-[600px] xl:shrink">
          {/* `photo`: a featured dish from the menu (page.tsx); the branded panel until there is one. */}
          {photo ?? (
            <FoodImage
              alt="Caffino Grand signature dish"
              placeholder="Signature dish photo coming soon"
              brand="green"
              priority
              sizes="(min-width: 1280px) 600px, 100vw"
              className="hero-image-in h-full w-full rounded-xl shadow-lg md:rounded-2xl"
            />
          )}
        </div>
      </div>
    </section>
  );
}

const SERVICES: Array<{ icon: ReactNode; title: string; text: string; href: string }> = [
  { icon: <BagIcon size={28} />, title: "Order Your Food", text: "Self pickup & drive-in pickup. Delivery coming soon.", href: "/menu" },
  { icon: <TableIcon size={28} />, title: "Reserve a Table", text: "Free table reservations for family & friends.", href: "/book-a-table" },
  { icon: <CakeIcon size={28} />, title: "Book Our Party Hall", text: "Birthdays, meetings & celebrations.", href: "/party-hall" },
  { icon: <QualityIcon size={28} />, title: "Quality & Freshness", text: "Freshly prepared with quality ingredients.", href: "/about" },
];

/** Service strip (3.6): white card overlapping the hero; 4 items in a row / 2×2 / stacked. */
export function ServiceStrip() {
  return (
    <div className="hero-in container-page relative -mt-4 md:-mt-10 lg:-mt-12" style={step(8)}>
      <ul className="grid gap-2 rounded-xl bg-white p-4 shadow-md md:grid-cols-2 md:gap-x-4 lg:gap-x-6 lg:px-8 lg:py-6 xl:grid-cols-4">
        {SERVICES.map((s) => (
          <li key={s.title}>
            <Link href={s.href} className="group flex items-center gap-4 rounded-lg p-2 transition-colors duration-200 hover:bg-warm-white">
              <span className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-brand-green-soft text-brand-green transition-[background-color,color,scale] duration-200 group-hover:scale-105 group-hover:bg-brand-green group-hover:text-white">{s.icon}</span>
              <span className="flex flex-col gap-1">
                <span className="text-body leading-[1.2] font-semibold text-ink transition-colors duration-200 group-hover:text-brand-green">{s.title}</span>
                <span className="text-body-sm text-ink-soft">{s.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Explore Our Menu": categories from the menu API; scrolls sideways below desktop (approved). */
export async function CategorySection() {
  const res = await publicApi.categories();
  const categories = res.ok ? res.data.filter((c) => c.itemCount > 0) : [];
  return (
    <section aria-labelledby="explore-menu" className="bg-warm-white"><div className={SECTION}>
      <SectionHeader id="explore-menu" eyebrow="Categories" title="Explore Our Menu" subtitle="Browse our dishes by category." actionLabel="Full menu" actionHref="/menu" />
      {categories.length > 0 ? (
        // A carousel below desktop; on desktop seven tiles to a row (14 categories = two full rows), a shorter last row centred.
        <Reveal variant="fade">
          <Carousel label="Menu categories" wrapOnDesktop trackClassName="flex gap-3 py-2 md:gap-5 lg:gap-6">
            {categories.map((c) => (
              <li key={c.id} className="w-[104px] shrink-0 snap-start lg:w-[calc((100%-144px)/7)]">
                <CategoryCard name={c.name} href={`/menu/${c.slug}`} imageUrl={c.imageUrl} />
              </li>
            ))}
          </Carousel>
        </Reveal>
      ) : (
        <MenuComingSoon failed={!res.ok} />
      )}
    </div></section>
  );
}

function MenuComingSoon({ failed }: { failed: boolean }) {
  return (
    <div className="flex max-w-lg flex-col items-center gap-3 rounded-2xl border border-line bg-white px-6 py-8 text-center shadow-sm">
      <span className="flex size-12 items-center justify-center rounded-full bg-brand-green-soft text-brand-green"><UtensilsIcon /></span>
      <p className="text-body font-semibold text-ink">{failed ? "The menu could not be loaded right now." : "Our menu is being prepared."}</p>
      <p className="text-body-sm text-ink-soft">{failed ? "Please refresh the page in a moment." : "Dishes and prices will appear here soon."}</p>
    </div>
  );
}

/** Promo cards (3.10): "Book a Table" and "Party Hall Booking". */
export function PromoCards() {
  const promos = [
    { overline: "Reserve your spot", title: "Book a Table", text: "Choose your preferred date and time and enjoy a great dining experience.", href: "/book-a-table", cta: "Book a Table", photo: VENUE_PHOTOS.table },
    { overline: "Celebrate with us", title: "Party Hall Booking", text: "A perfect space for birthdays, family functions, meetings and special events.", href: "/party-hall", cta: "Book Party Hall", photo: VENUE_PHOTOS.partyHall },
  ];
  return (
    <section aria-label="Bookings" className="bg-warm-white"><div className="container-page grid items-stretch gap-4 py-8 md:gap-6 md:py-16 xl:grid-cols-2">
      {promos.map((p, i) => (
        <Reveal as="article" key={p.title} delay={i * 70} className="group grid overflow-hidden rounded-3xl border border-line bg-white text-ink shadow-sm transition-shadow duration-300 hover:shadow-md sm:min-h-[220px] sm:grid-cols-[minmax(0,1fr)_38%]">
          {/* Stock photo for now (lib/venue-photos.ts); decorative here, the heading names the card. */}
          <FoodImage src={p.photo.src} alt="" placeholder="" brand="green" zoom sizes="(min-width: 640px) 40vw, 100vw" className="order-first h-28 sm:order-last sm:h-full" />
          <div className="flex flex-col gap-1.5 p-5 md:gap-2 md:p-8">
            <p className="eyebrow text-brand-gold-ink">{p.overline}</p>
            <h2 className="font-display text-h3 font-semibold md:text-h2 md:font-bold"><RevealText text={p.title} /></h2>
            <p className="text-body-sm text-ink-soft">{p.text}</p>
            <div className="mt-auto pt-3 md:pt-4">
              <ButtonLink href={p.href} size="sm" variant="secondary" arrow>{p.cta}</ButtonLink>
            </div>
          </div>
        </Reveal>
      ))}
    </div></section>
  );
}

/** "Our Special Picks": items the restaurant marks as featured. Hidden until there are any. */
export async function SpecialPicks() {
  const res = await publicApi.items({ featured: true });
  const picks = res.ok ? res.data.slice(0, 4) : [];
  if (picks.length === 0) return null;
  return (
    <section aria-labelledby="special-picks" className="bg-cream">
      <div className={SECTION}>
        <SectionHeader id="special-picks" eyebrow="Our special picks" title="Chef's Recommendations" subtitle="Dishes our kitchen is proud of." actionLabel="View Full Menu" actionHref="/menu" />
        <DishRow label="Chef's recommendations" items={picks} />
      </div>
    </section>
  );
}

/**
 * "Visit Caffino Grand": the interactive map and the published location, hours and phone (restaurant settings),
 * then the testimonial (3.8) when a review is published. Nothing here is hard-coded: with no published
 * coordinates the map box says so, and details that are not set are left out.
 */
export async function GuestsAndVisit() {
  const [reviews, info] = await Promise.all([publicApi.reviews(1), publicApi.restaurant()]);
  const review = reviews.ok ? reviews.data[0] : undefined;
  const restaurant = info.ok ? info.data : null;
  const address = formatAddress(restaurant);
  const hours = formatOpeningHours(restaurant?.openingHours);
  const phone = phoneDisplay(restaurant?.phone);
  const directions = directionsUrl(restaurant);

  const hasPin = restaurantCoordinates(restaurant) !== null;

  return (
    <section aria-labelledby="visit-us" className="bg-cream">
      <div className={SECTION}>
        <SectionHeader id="visit-us" eyebrow="Find us" title="Visit Caffino Grand" subtitle="Find us in Karimnagar. We'd love to welcome you." actionLabel="Contact & visit" actionHref="/contact" />
        <div className="grid items-stretch gap-4 md:gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {/* Interactive map of the published location (a "coming soon" panel until coordinates are published). */}
          <Reveal variant="scale" className="overflow-hidden rounded-3xl border border-line bg-white shadow-md">
            <RestaurantLocationMap className="h-[260px] md:h-[300px] lg:h-full lg:min-h-[300px]" />
          </Reveal>
          <Reveal delay={70} className="flex flex-col gap-6 rounded-3xl border border-line bg-white p-6 shadow-md md:p-8">
            <ul className="grid gap-6">
              <InfoRow icon={<MapPinIcon size={22} />} title="Location">{address ?? SITE.locality}</InfoRow>
              {hours ? <InfoRow icon={<ClockIcon size={22} />} title="Opening Hours">{hours.map((h) => <span key={h} className="block">{h}</span>)}</InfoRow> : null}
              {phone ? (
                <InfoRow icon={<PhoneIcon size={22} />} title="Contact Us">
                  <a href={`tel:${restaurant?.phone}`} className="hover:text-brand-green hover:underline">{phone}</a>
                </InfoRow>
              ) : null}
            </ul>
            <div className="mt-auto flex flex-wrap gap-3">
              <LocationLinks />
              {!hasPin && directions ? <ButtonLink href={directions} variant="secondary" arrow target="_blank" rel="noopener noreferrer">Get directions</ButtonLink> : null}
              <ButtonLink href="/contact" variant="outline" arrow>Contact &amp; visit</ButtonLink>
            </div>
          </Reveal>
        </div>
        {review ? (
          <Reveal as="figure" className="flex flex-col gap-3 rounded-xl border border-line bg-white px-5 py-6 text-ink shadow-sm md:rounded-2xl md:px-10 md:py-8">
            <h2 className="text-h4 font-semibold md:font-display md:text-h3">What Our Guests Say</h2>
            <p className="flex gap-1 text-brand-gold-deep" aria-label={`Rated ${review.rating} out of 5`}>
              {Array.from({ length: 5 }, (_, i) => (
                <StarIcon key={i} size={18} fill={i < review.rating ? "currentColor" : "none"} />
              ))}
            </p>
            {review.comment ? <blockquote className="text-body-sm md:text-body">“{review.comment}”</blockquote> : null}
            <figcaption className="text-body-sm font-semibold text-brand-green">– {review.author}</figcaption>
          </Reveal>
        ) : null}
      </div>
    </section>
  );
}
function InfoRow({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span className="flex size-[42px] shrink-0 items-center justify-center rounded-full bg-brand-gold-soft text-brand-green">{icon}</span>
      <span className="flex flex-col gap-1">
        <span className="text-body font-semibold text-ink">{title}</span>
        <span className="text-body-sm text-ink-soft">{children}</span>
      </span>
    </li>
  );
}

/** Skeleton used while a homepage data section streams in. */
export function SectionSkeleton({ height = 320, tone = "bg-warm-white" }: { height?: number; tone?: string }) {
  return (
    <div aria-hidden="true" className={tone}>
      <div className="container-page py-12" style={{ minHeight: height }}>
        <Skeleton className="mx-auto h-9 w-64" />
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}
        </div>
      </div>
    </div>
  );
}
