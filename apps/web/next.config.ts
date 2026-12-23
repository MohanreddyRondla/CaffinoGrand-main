import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { contentSecurityPolicy } from "./src/lib/csp";

const PAGE_EXTENSIONS = ["tsx", "ts", "jsx", "js"];

const nextConfig = (phase: string): NextConfig => ({
  // Developer-only routes in src/app/dev use *.dev.tsx, which is a page extension only under
  // `next dev`. Production builds therefore exclude them entirely (no route, no client chunks).
  pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ["dev.tsx", ...PAGE_EXTENSIONS] : PAGE_EXTENSIONS,
  // Read once when the server starts / at build, never during rendering (Cache Components).
  env: { NEXT_PUBLIC_BUILD_YEAR: String(new Date().getFullYear()) },
  // Self-contained server build for the Docker image (apps/web/Dockerfile).
  output: "standalone",
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const csp = (razorpay: boolean) => contentSecurityPolicy({
      dev: phase === PHASE_DEVELOPMENT_SERVER, razorpay,
      apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL, siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    });
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          // Customer site: Razorpay Checkout allowed (see src/lib/csp.ts).
          { key: "Content-Security-Policy", value: csp(true) },
        ],
      },
      {
        // Admin never loads Razorpay Checkout: same policy without it (overrides the one above).
        source: "/admin/:path*",
        headers: [{ key: "Content-Security-Policy", value: csp(false) }],
      },
      {
        source: "/admin",
        headers: [
          { key: "Content-Security-Policy", value: csp(false) },
        ],
      },
    ];
  },
});

export default nextConfig;
