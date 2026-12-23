import { cache } from "react";
import { apiBaseUrl, type ApiResponse } from "./api";
import type { MenuCategory, MenuItemDetail, MenuItemSummary, PublicReview, RestaurantInfo } from "./types";

/**
 * Server-side reads of the public API for server-rendered pages (good for SEO). They never throw:
 * a failure becomes `{ ok: false }` so the page can show an error state instead of crashing.
 * Reads are uncached (fresh availability and prices), so callers render them inside <Suspense>.
 */
export type Result<T> = { ok: true; data: T } | { ok: false; status: number; code: string };

async function get<T>(path: string): Promise<Result<T>> {
  try {
    const res = await fetch(`${apiBaseUrl()}${path}`, { headers: { Accept: "application/json" }, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as ApiResponse<T> | null;
    if (body?.success) return { ok: true, data: body.data };
    return { ok: false, status: res.status, code: body && !body.success ? body.error.code : `HTTP_${res.status}` };
  } catch {
    return { ok: false, status: 0, code: "NETWORK_ERROR" };
  }
}

// cache(): several components can ask for the same data during one request; it is fetched once.
export const publicApi = {
  restaurant: cache(() => get<RestaurantInfo>("/api/v1/public/restaurant")),
  categories: cache(() => get<MenuCategory[]>("/api/v1/public/menu/categories")),
  items: (params: { category?: string; featured?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (params.category) q.set("category", params.category);
    if (params.featured) q.set("featured", "true");
    const qs = q.toString();
    return get<MenuItemSummary[]>(`/api/v1/public/menu/items${qs ? `?${qs}` : ""}`);
  },
  item: cache((slug: string) => get<MenuItemDetail>(`/api/v1/public/menu/items/${encodeURIComponent(slug)}`)),
  reviews: (limit = 3) => get<PublicReview[]>(`/api/v1/public/reviews?limit=${limit}`),
};
