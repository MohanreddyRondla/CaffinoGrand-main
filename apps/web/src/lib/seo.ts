/**
 * Public site origin for canonical URLs, the sitemap and Open Graph. Set NEXT_PUBLIC_SITE_URL once
 * the domain is decided; until then localhost is used so nothing points at a guessed domain.
 */
export function siteUrl(): URL {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  try {
    if (raw) return new URL(raw);
  } catch {
    // fall through to the local default
  }
  return new URL("http://localhost:3000");
}

/** True only when a real public domain is configured; search engines are blocked otherwise. */
export function isPublicSite(): boolean {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  return !!raw && !/localhost|127\.0\.0\.1/.test(raw);
}
