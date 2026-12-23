import type { ReactNode } from "react";
import { CustomerShell } from "./CustomerShell";
import { PageHeader, type Crumb } from "./PageParts";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { FoodImage } from "@/components/food/FoodImage";
import { VENUE_PHOTOS } from "@/lib/venue-photos";

/**
 * Standard content page (no dedicated approved design): cream page header + content in the
 * page container. Used for About, policies and the "opening soon" pages.
 */
export function InfoPage({ title, subtitle, crumb, children }: { title: string; subtitle?: ReactNode; crumb: string; children: ReactNode }) {
  const breadcrumb: Crumb[] = [{ label: "Home", href: "/" }, { label: crumb }];
  return (
    <CustomerShell mobile={{ kind: "appbar", title, backHref: "/" }}>
      <PageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} className="hidden md:block" />
      <div className="container-page py-6 md:py-10 lg:py-14">{children}</div>
    </CustomerShell>
  );
}

/** A feature that is designed but arrives in a later phase (table booking, party hall, cart). */
export function ComingSoon({ title, crumb, icon, heading, text, actions, photo }: {
  title: string; crumb: string; icon: ReactNode; heading: string; text: string; actions?: Array<{ label: string; href: string }>;
  /** Venue photo shown above the message (lib/venue-photos.ts). */
  photo?: { src: string; alt: string };
}) {
  return (
    <InfoPage title={title} crumb={crumb}>
      {photo ? (
        <div className="relative mx-auto mb-6 max-w-2xl overflow-hidden rounded-2xl shadow-md">
          <FoodImage src={photo.src} alt={photo.alt} placeholder="" brand="deep" priority sizes="(min-width: 768px) 672px, 100vw" className="aspect-[16/9] w-full" />
          {VENUE_PHOTOS.representative ? <span className="absolute right-3 bottom-3 rounded-full bg-black/55 px-2.5 py-1 text-caption text-white">Representative image</span> : null}
        </div>
      ) : null}
      <EmptyState
        className="mx-auto max-w-2xl border-solid"
        icon={icon}
        title={heading}
        description={text}
        action={
          actions?.length ? (
            <div className="flex flex-col gap-3 sm:flex-row">
              {actions.map((a, i) => <ButtonLink key={a.href} href={a.href} variant={i === 0 ? "primary" : "outline"} arrow>{a.label}</ButtonLink>)}
            </div>
          ) : undefined
        }
      />
    </InfoPage>
  );
}
