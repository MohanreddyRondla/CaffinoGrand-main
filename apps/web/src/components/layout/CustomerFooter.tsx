import type { ReactElement, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Reveal } from "@/components/ui/Reveal";
import { ArrowRightIcon, ChatBubbleIcon, ChevronRightIcon, FacebookIcon, InstagramIcon, YoutubeIcon, type IconProps } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { FOOTER_LINKS, SITE } from "@/lib/site";
import { BackToTop, FooterContact } from "./FooterParts";

/*
 * Footer content. Edit here:
 * - link columns: FOOTER_LINKS in lib/site.ts (also used by the tests);
 * - social links: SITE.social in lib/site.ts (the icon row appears only when links have been supplied);
 * - contact details: published restaurant settings (Admin → Settings), read in FooterParts.tsx.
 */
const CTA = {
  heading: "Hungry? Let's get you a table.",
  text: "Order your favourites for pickup, or reserve a table for later.",
  primary: { label: "Order Food", href: "/menu" },
  secondary: { label: "Book a Table", href: "/book-a-table" },
} as const;

const SOCIAL: Record<string, { Icon: (p: IconProps) => ReactElement; label: string }> = {
  instagram: { Icon: InstagramIcon, label: "Instagram" },
  facebook: { Icon: FacebookIcon, label: "Facebook" },
  youtube: { Icon: YoutubeIcon, label: "YouTube" },
  whatsapp: { Icon: ChatBubbleIcon, label: "WhatsApp" },
};

/** Column heading: 13px uppercase gold with a 24 × 2 gold rule 8px below; 16px to the content. */
function FooterHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-2 flex flex-col gap-1.5 text-[13px] leading-5 font-semibold tracking-[0.08em] text-brand-gold uppercase">
      {children}
      <span aria-hidden="true" className="h-0.5 w-6 rounded-full bg-brand-gold" />
    </h2>
  );
}

/** Link: 44px tap target; on hover it brightens, slides 4px and a small gold chevron fades in. */
function FooterLink({ href, children, className, chevron = true }: { href: string; children: ReactNode; className?: string; chevron?: boolean }) {
  return (
    <Link href={href} className={cn("group/f inline-flex min-h-11 items-center gap-1 text-[15px] text-white/80 lg:min-h-9 transition-[color,translate] duration-[250ms] ease-(--ease-smooth) hover:text-white motion-safe:hover:translate-x-1", className)}>
      {children}
      <ChevronRightIcon size={14} aria-hidden="true" className={cn("shrink-0 text-brand-gold opacity-0 transition-opacity duration-[250ms] group-hover/f:opacity-100", !chevron && "max-sm:hidden")} />
    </Link>
  );
}

function FooterColumn({ heading, links, className, inlineOnMobile = false }: { heading: string; links: ReadonlyArray<{ href: string; label: string }>; className?: string; inlineOnMobile?: boolean }) {
  return (
    <nav aria-label={heading} className={className}>
      <FooterHeading>{heading}</FooterHeading>
      {/* `inlineOnMobile`: a compact wrapping row of links below 640px, a column above. */}
      <ul className={cn("flex", inlineOnMobile ? "flex-wrap items-center gap-x-5 sm:flex-col sm:items-start sm:gap-x-0" : "flex-col")}>
        {links.map((l) => (
          <li key={l.href}>
            <FooterLink href={l.href} chevron={!inlineOnMobile}>{l.label}</FooterLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function SocialLinks() {
  if (SITE.social.length === 0) return null; // no links supplied: no icons (never placeholders)
  return (
    <ul className="flex gap-3">
      {SITE.social.map(({ network, href }) => {
        const { Icon, label } = SOCIAL[network];
        return (
          <li key={network}>
            <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Caffino Grand on ${label} (opens in a new tab)`}
              className="inline-flex size-11 items-center justify-center rounded-full border border-brand-gold/70 text-brand-gold transition-[background-color,color,translate] duration-[250ms] ease-(--ease-smooth) hover:bg-brand-gold hover:text-ink motion-safe:hover:-translate-y-0.5">
              <Icon size={18} strokeWidth={1.75} />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Footer: a call-to-action card, then brand / link columns / "Visit Us", then the bottom bar.
 *
 * Layout: one column on phones (brand; Quick Links and Company side by side; Policies as one row of links;
 * contact), two columns from 640px, and a 12-column grid from 1024px (brand 3, links 2 + 2 + 2, contact 3).
 * Every block starts on the page container's left edge.
 *
 * `compact` (task pages such as the party hall enquiry): below 768px only the link columns and the bottom bar
 * are shown, so a long form does not end in a screen-high footer. Every link stays. From 768px it is the normal footer.
 */
export function CustomerFooter({ compact = false }: { compact?: boolean }) {
  const year = process.env.NEXT_PUBLIC_BUILD_YEAR;
  const full = compact ? "hidden md:flex" : "flex";
  return (
    <footer className="relative bg-brand-green-deep bg-[radial-gradient(60%_70%_at_0%_0%,rgb(251_208_52_/_0.06),transparent_70%)] text-white">
      <div aria-hidden="true" className="h-[3px] bg-linear-to-r from-transparent via-brand-gold to-transparent" />
      <div className={cn("container-page flex flex-col md:gap-8 md:pt-10 md:pb-6", compact ? "gap-5 pt-5 pb-4" : "gap-6 pt-6 pb-5")}>
        {/* Call to action. From 1024px it rises 32px over the section above. */}
        <Reveal className={cn(full, "flex-col gap-4 rounded-3xl border border-brand-gold/20 bg-brand-green-700 p-5 shadow-lg md:flex-row md:items-center md:justify-between md:gap-8 md:px-8 md:py-6 lg:-mt-[72px]")}>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-display text-[clamp(1.25rem,1rem+1vw,1.625rem)] leading-[1.2] font-bold text-balance text-white">{CTA.heading}</p>
            <p className="text-body-sm text-white/80">{CTA.text}</p>
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-3 sm:flex">
            <Link href={CTA.primary.href} className="group/btn inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-gold px-4 text-label sm:px-6 sm:text-body font-semibold text-ink transition-[background-color,box-shadow,translate,scale] duration-200 ease-(--ease-smooth) hover:bg-brand-gold-hover hover:shadow-gold active:scale-[0.97] motion-safe:hover:-translate-y-px">
              {CTA.primary.label}<ArrowRightIcon size={18} className="transition-transform duration-200 group-hover/btn:translate-x-[3px] motion-reduce:transform-none" />
            </Link>
            <Link href={CTA.secondary.href} className="inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-white/70 px-4 text-label sm:px-6 sm:text-body font-semibold text-white transition-[background-color,color,border-color,scale] duration-200 ease-(--ease-smooth) hover:border-white hover:bg-white hover:text-brand-green-deep active:scale-[0.97]">
              {CTA.secondary.label}
            </Link>
          </div>
        </Reveal>

        <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-12">
          <Reveal className={cn(full, "col-span-2 flex-col gap-3 sm:col-span-1 lg:col-span-3")}>
            {/* Logo beside the tagline on phones (one short block), stacked from 1024px. */}
            <div className="flex items-center gap-4 lg:flex-col lg:items-start lg:gap-3">
              <Image src="/brand/logo-stacked.png" alt="Caffino Grand" width={48} height={80} className="shrink-0 lg:h-[94px] lg:w-14" />
              <p className="max-w-80 text-body-sm text-white/80">{SITE.tagline}</p>
            </div>
            <SocialLinks />
          </Reveal>
          {/* Contact sits beside the brand on tablets (row 1) and last on phones and desktop. */}
          <Reveal delay={240} className={cn(full, "order-last col-span-2 flex-col sm:order-none sm:col-span-1 lg:order-last lg:col-span-3")}>
            <FooterHeading>Visit Us</FooterHeading>
            <FooterContact />
          </Reveal>
          <Reveal delay={60} className="col-span-1 lg:col-span-2"><FooterColumn heading="Quick Links" links={FOOTER_LINKS["Quick Links"]} /></Reveal>
          <Reveal delay={120} className="col-span-1 lg:col-span-2"><FooterColumn heading="Company" links={FOOTER_LINKS.Company} /></Reveal>
          <Reveal delay={180} className="col-span-2 lg:col-span-2"><FooterColumn heading="Policies" links={FOOTER_LINKS.Policies} inlineOnMobile /></Reveal>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/[0.12] pt-3 text-caption text-white/60">
          <p>© {year} {SITE.name}. All rights reserved.</p>
          <BackToTop />
        </div>
      </div>
    </footer>
  );
}
