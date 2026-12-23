import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { publicApi } from "@/lib/public-api";
import { siteUrl } from "@/lib/seo";

const STATIC_ROUTES = ["/", "/menu", "/about", "/contact", "/book-a-table", "/party-hall", "/privacy", "/terms", "/refund-policy"];

/** Static pages plus every listed menu category and item, read from the API at request time. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // the menu changes; never freeze it into the build
  const base = siteUrl();
  const url = (path: string) => new URL(path, base).toString();
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((p) => ({ url: url(p) }));
  const [categories, items] = await Promise.all([publicApi.categories(), publicApi.items()]);
  if (categories.ok) {
    for (const c of categories.data) if (c.itemCount > 0) entries.push({ url: url(`/menu/${c.slug}`) });
  }
  if (items.ok) {
    for (const i of items.data) entries.push({ url: url(`/menu/item/${i.slug}`) });
  }
  return entries;
}
