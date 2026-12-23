import type { MetadataRoute } from "next";
import { isPublicSite, siteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  // Without a configured public domain (local, staging) nothing is indexed.
  if (!isPublicSite()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/account", "/admin", "/cart", "/login", "/dev", "/unauthorized"] },
    sitemap: new URL("/sitemap.xml", siteUrl()).toString(),
  };
}
