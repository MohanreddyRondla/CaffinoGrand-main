/**
 * Restaurant facts used by the customer layout.
 *
 * Only confirmed, static facts live here. Contact details and opening hours come from the
 * restaurant settings API (GET /api/v1/public/restaurant), so the owner edits them in one place;
 * every component hides what has not been supplied. Social links stay empty until supplied.
 */
export type SiteInfo = {
  name: string;
  locality: string;
  tagline: string;
  announcement: { text: string; href: string } | null;
  social: Array<{ network: "instagram" | "facebook" | "youtube" | "whatsapp"; href: string }>;
};

export const SITE: SiteInfo = {
  name: "Caffino Grand",
  locality: "Karimnagar, Telangana",
  // Approved footer copy (designs/2 - Customer Website.html → footer).
  tagline: "A premium dining destination in Karimnagar for great food, warm hospitality and memorable celebrations.",
  announcement: null,
  social: [],
};

/**
 * Online ordering (cart, checkout; Phase 6). When true, the restaurant setting "accepting orders"
 * (switched by the owner, paused from the orders board) decides whether dishes can be added.
 */
export const ONLINE_ORDERING_AVAILABLE: boolean = true;

/** Main navigation, in the order of the approved navbar. */
export const CUSTOMER_NAV = [
  { href: "/", label: "Home" },
  { href: "/menu", label: "Menu" },
  { href: "/book-a-table", label: "Book a Table" },
  { href: "/party-hall", label: "Party Hall" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
] as const;

export const FOOTER_LINKS = {
  "Quick Links": [
    { href: "/", label: "Home" },
    { href: "/menu", label: "Menu" },
    { href: "/book-a-table", label: "Book a Table" },
    { href: "/party-hall", label: "Party Hall" },
  ],
  Company: [
    { href: "/about", label: "About Us" },
    { href: "/contact", label: "Contact Us" },
  ],
  Policies: [
    { href: "/privacy", label: "Privacy Policy" },
    { href: "/terms", label: "Terms & Conditions" },
    { href: "/refund-policy", label: "Refund & Cancellation" },
  ],
} as const;

export function isActivePath(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
