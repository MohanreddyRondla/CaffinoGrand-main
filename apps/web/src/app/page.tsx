import type { Metadata } from "next";
import { Suspense } from "react";
import { CategorySection, GuestsAndVisit, HomeHero, PromoCards, SectionSkeleton, ServiceStrip, SpecialPicks } from "@/components/home/HomeSections";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { MenuCollections } from "@/components/home/MenuCollections";
import { CustomerShell } from "@/components/layout/CustomerShell";

export const metadata: Metadata = {
  title: { absolute: "Caffino Grand – A Grand Dining Experience in Karimnagar" },
  description:
    "Restaurant, dining and celebrations in Karimnagar, Telangana. Order for self pickup or drive-in, reserve a table or book the party hall.",
  alternates: { canonical: "/" },
};

/**
 * Homepage (designs/2 - Customer Website.html → Home – Desktop / Tablet / Mobile).
 * Static sections (hero, services, promos) are prerendered; menu, picks, reviews and contact
 * details come from the API and stream in.
 */

export default function HomePage() {
  return (
    <CustomerShell>
      {/* Hero photo area: three slides (signature food, the room, a spread) that cross-fade. */}
      <HomeHero photo={<HeroCarousel className="hero-image-in h-full w-full" />} />
      <ServiceStrip />
      <Suspense fallback={<SectionSkeleton height={340} />}>
        <CategorySection />
      </Suspense>
      <Suspense fallback={null}>
        <SpecialPicks />
      </Suspense>
      <PromoCards />
      {/* Bestsellers, offers, new dishes and themed collections: only what the published menu supports. */}
      <Suspense fallback={null}>
        <MenuCollections />
      </Suspense>
      <Suspense fallback={<SectionSkeleton height={380} />}>
        <GuestsAndVisit />
      </Suspense>
    </CustomerShell>
  );
}
