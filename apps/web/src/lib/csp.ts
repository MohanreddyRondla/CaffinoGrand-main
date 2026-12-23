/**
 * Content-Security-Policy for the web app (Phase 9 verification).
 *
 * The site uses Partial Prerendering / static shells, which cannot carry per-request nonces (see
 * node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md), so scripts are allowed from
 * this origin plus inline (Next's own bootstrap and streamed RSC payload) and no other host except
 * Razorpay Checkout. Everything else is an explicit allow-list:
 *
 * - Razorpay (customer pages only): script checkout.razorpay.com; frames api / checkout.razorpay.com;
 *   connect api / lumberjack.razorpay.com. Customer pages all allow it because checkout → order tracking is a
 *   client-side navigation that keeps the CSP of the page first loaded.
 * - The API (NEXT_PUBLIC_API_BASE_URL, same origin in production) for fetch and the /ws/orders WebSocket.
 * - Google Maps embed frame on Contact (only used when a Maps key is configured).
 * - Images from this origin, data:/blob: and HTTPS hosts (menu photos may come from a media host).
 * - No objects, no <base> changes, forms post only here, and the site cannot be framed.
 */
export const RAZORPAY = {
  script: ["https://checkout.razorpay.com"],
  frame: ["https://api.razorpay.com", "https://checkout.razorpay.com"],
  connect: ["https://api.razorpay.com", "https://lumberjack.razorpay.com"],
} as const;

type Options = { dev: boolean; razorpay: boolean; apiBaseUrl?: string; siteUrl?: string };

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy({ dev, razorpay, apiBaseUrl, siteUrl }: Options): string {
  const api = origin(apiBaseUrl);
  const site = origin(siteUrl);
  const ws = [api, site].filter((o): o is string => !!o).map((o) => o.replace(/^http/, "ws"));
  const connect = ["'self'", ...(api ? [api] : []), ...ws, ...(razorpay ? RAZORPAY.connect : []), ...(dev ? ["ws:"] : [])];
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), ...(razorpay ? RAZORPAY.script : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", "https:", ...(api && api.startsWith("http:") ? [api] : [])]],
    ["font-src", ["'self'", "data:"]],
    ["connect-src", [...new Set(connect)]],
    ["frame-src", ["https://www.google.com", ...(razorpay ? RAZORPAY.frame : [])]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  const policy = directives.map(([k, v]) => `${k} ${v.join(" ")}`);
  // Only when the public site is HTTPS; on http://localhost it would break calls to the local API.
  if (!dev && site?.startsWith("https:")) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}
