import Image from "next/image";
import Link from "next/link";

/**
 * Temporary header for the authentication screens: the approved deep-green bar with the logo.
 * The full navigation bar (04 Organisms → Navigation Bar) is built in Phase 4 and replaces this.
 */
export function MinimalHeader({ homeHref = "/" }: { homeHref?: string }) {
  return (
    <header className="bg-brand-green-deep">
      <div className="mx-auto flex h-[88px] max-w-[1440px] items-center px-4 lg:px-[120px]">
        <Link href={homeHref} aria-label="Caffino Grand home" className="rounded-md focus-visible:outline-2 focus-visible:outline-brand-gold">
          <Image src="/brand/logo-horizontal.png" alt="Caffino Grand" width={98} height={56} priority />
        </Link>
      </div>
    </header>
  );
}
