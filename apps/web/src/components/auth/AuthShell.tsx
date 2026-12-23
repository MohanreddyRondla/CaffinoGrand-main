import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { CustomerHeader } from "@/components/layout/CustomerHeader";
import { CloseIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

type Props = {
  /** Headline lines on the green panel, e.g. ["Order ahead.", "Skip the wait."] Customer screens only. */
  headline?: string[];
  /** Supporting text on desktop. */
  intro: string;
  /** Shorter supporting text on mobile. */
  mobileIntro: string;
  closeHref?: string;
  /** "customer" shows the full navigation bar (approved Login screen); "staff" has no bar, only the brand panel. */
  audience?: "customer" | "staff";
  children: ReactNode;
};

/**
 * Layout of the approved "Login (OTP)" and "Verify OTP" screens.
 * Desktop: deep-green panel on the left with the headline, white card on the right.
 * Mobile: green top panel with a close button, then the form on warm white.
 *
 * Staff sign-in uses the same frame with its own branding: one large, centred horizontal logo (there is
 * no logo bar any more, so branding is never repeated) with the description under it — no headline, so
 * the panel holds no empty space. The logo settles in and the description fades up; the floating card
 * rises in; everything is instant with reduced motion. The customer path is unchanged.
 */
export function AuthShell({ headline, intro, mobileIntro, closeHref = "/", audience = "customer", children }: Props) {
  const staff = audience === "staff";
  return (
    <div className="flex min-h-dvh flex-col">
      {audience === "customer" ? (
        <div className="hidden lg:block">
          <CustomerHeader />
        </div>
      ) : null}
      {/* minmax(0, 1fr): the single mobile column can never grow wider than the screen because of its content. */}
      <main className="grid flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:grid-cols-[784fr_656fr] lg:grid-rows-1">
        {/* Brand panel: deep green for staff sign-in, warm cream with dark text on the customer site. */}
        <section
          className={cn(
            "relative px-6 lg:flex lg:flex-col lg:justify-center lg:px-16 lg:py-16",
            staff ? "bg-brand-green-deep pt-14 pb-8 text-white" : "bg-cream pt-20 pb-9 text-ink",
          )}
        >
          <Link
            href={closeHref}
            aria-label="Close"
            className={cn("absolute top-6 right-6 rounded-md p-1 lg:hidden", staff ? "text-white hover:bg-white/10" : "text-ink hover:bg-line")}
          >
            <CloseIcon width={24} height={24} />
          </Link>
          {staff ? (
            <div className="flex flex-col items-center text-center">
              <Image
                src="/brand/logo-horizontal.png"
                alt="Caffino Grand"
                width={716}
                height={409}
                priority
                className="h-auto w-[190px] motion-safe:animate-brand-in sm:w-[240px] lg:w-[360px]"
              />
              {/* The logo already says "Caffino Grand", so the visible heading was removed: keep one
                  heading for assistive tech without repeating the brand on screen. */}
              <h1 className="sr-only">Caffino Grand staff sign in</h1>
              <p className="mx-auto mt-7 max-w-[38ch] text-body text-white/80 motion-safe:animate-rise-in motion-safe:[animation-delay:100ms] sm:mt-8 lg:text-body-lg">
                {intro}
              </p>
            </div>
          ) : (
            <>
              {/* Headline: 40px as designed from 381px wide; on narrower phones it scales with the screen (33.6px
                  at 320) so each line still fits on one line instead of pushing the page sideways. */}
              {headline ? (
                <h1 className="font-display text-[clamp(32px,10.5vw,40px)] leading-[1.1] font-bold lg:text-display">
                  {headline.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </h1>
              ) : null}
              <p className="mt-4 text-body text-ink-soft lg:hidden">{mobileIntro}</p>
              <p className="mt-6 hidden max-w-[480px] text-body-lg text-ink-soft lg:block">{intro}</p>
            </>
          )}
        </section>

        {/* Form */}
        <section
          className={cn(
            "px-4 py-8 lg:flex lg:items-center lg:justify-center lg:px-10 lg:py-12",
            staff ? "bg-brand-green-deep" : "bg-warm-white",
          )}
        >
          <div
            className={cn(
              staff
                ? "mx-auto w-full max-w-[440px] rounded-[20px] border border-line bg-white p-6 shadow-auth-card transition-shadow duration-300 ease-out hover:shadow-auth-card-hover motion-safe:animate-rise-in motion-safe:[animation-delay:120ms] sm:p-9 lg:p-10"
                : "w-full lg:max-w-[440px] lg:rounded-xl lg:border lg:border-line lg:bg-white lg:p-10 lg:shadow-sm",
            )}
          >
            {children}
          </div>
        </section>
      </main>
    </div>
  );
}
