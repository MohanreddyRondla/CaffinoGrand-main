"use client";

import Link from "next/link";
import { ArrowRightIcon, ClockIcon, MapPinIcon, TagIcon } from "@/components/ui/icons";
import { useRestaurant } from "@/hooks/useSiteData";
import { formatOpeningHours } from "@/lib/restaurant";
import { SITE } from "@/lib/site";

/**
 * Announcement bar (04 Organisms 4.1): deep green, white 14px text with gold icons; location and
 * opening hours on the left, the current offer on the right (desktop/tablet). Opening hours come
 * from the restaurant settings and only appear once configured; nothing is invented.
 */
export function AnnouncementBar() {
  const info = useRestaurant();
  const hours = formatOpeningHours(info?.openingHours)?.[0] ?? null;
  const offer = SITE.announcement;
  return (
    <div className="bg-brand-green-deep text-white">
      <div className="container-page flex h-[33px] items-center justify-center gap-5 text-caption md:justify-between lg:h-[41px] lg:text-body-sm">
        <p className="flex min-w-0 items-center gap-1.5 lg:gap-5">
          <span className="flex shrink-0 items-center gap-1.5 lg:gap-2">
            <MapPinIcon size={16} className="text-brand-gold" />
            <span className="lg:hidden">{SITE.locality.split(",")[0]}</span>
            <span className="hidden lg:inline">{SITE.locality}</span>
          </span>
          {hours ? (
            <>
              <span className="lg:hidden" aria-hidden="true">·</span>
              <span className="flex min-w-0 items-center gap-2">
                <ClockIcon size={16} className="hidden shrink-0 text-brand-gold lg:block" />
                <span className="truncate">{hours}</span>
              </span>
            </>
          ) : null}
        </p>
        {offer ? (
          <Link href={offer.href} className="hidden items-center gap-2 text-label font-semibold text-brand-gold hover:underline md:flex">
            <TagIcon size={16} />
            {offer.text}
            <ArrowRightIcon size={16} />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
