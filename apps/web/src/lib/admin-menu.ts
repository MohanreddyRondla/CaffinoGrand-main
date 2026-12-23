import { api } from "@/lib/api";
import type { DietType } from "@/components/food/DietMarker";

/**
 * Admin menu API (Phase 10): categories, dishes, portions and add-ons, availability.
 * Prices are decimal strings in both directions ("249.00"); the browser never does arithmetic on them.
 */

export type MenuSummary = {
  categories: number;
  activeCategories: number;
  items: number;
  availableItems: number;
  unavailableItems: number;
  featuredItems: number;
  archivedItems: number;
  recentlyUpdated: { id: string; name: string; categoryName: string; price: string; available: boolean; updatedAt: string }[];
};

export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  active: boolean;
  itemCount: number;
  archivedItemCount: number;
  deletable: boolean;
  updatedAt: string;
};

/** `imageUrl`: leave out to keep the current image, "" to clear it. A site path ("/menu/…") or an https address. */
export type CategoryInput = { name: string; description?: string | null; sortOrder?: number | null; active?: boolean; imageUrl?: string };

export type OptionKind = "PORTION" | "ADD_ON";

export type AdminOption = { id: string; kind: OptionKind; name: string; price: string; isDefault: boolean; available: boolean; sortOrder: number };

export type AdminItem = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  dietType: DietType;
  price: string;
  currency: string;
  prepTimeMinutes: number | null;
  available: boolean;
  featured: boolean;
  sortOrder: number;
  archived: boolean;
  categoryId: string;
  categoryName: string;
  categoryActive: boolean;
  portionCount: number;
  addOnCount: number;
  updatedAt: string;
  // Phase 11 presentation fields (always sent by the API).
  originalPrice?: string | null;
  bestseller?: boolean;
  newArrival?: boolean;
  longDescription?: string | null;
  dietaryInfo?: string | null;
};

export type AdminItemDetail = { item: AdminItem; options: AdminOption[]; timesOrdered: number };

export type ItemPage = { items: AdminItem[]; page: number; size: number; totalPages: number; total: number };

export type OptionInput = { id?: string; kind: OptionKind; name: string; price: string; isDefault?: boolean; available?: boolean };

export type ItemInput = {
  name: string;
  categoryId: string;
  price: string;
  description?: string | null;
  dietType: DietType;
  prepTimeMinutes?: number | null;
  available?: boolean;
  featured?: boolean;
  sortOrder?: number | null;
  /** The five below: leave out to keep the saved value; "" clears a text value. */
  imageUrl?: string;
  originalPrice?: string;
  longDescription?: string;
  dietaryInfo?: string;
  bestseller?: boolean;
  newArrival?: boolean;
  /** Omit to leave portions and add-ons unchanged. */
  options?: OptionInput[];
};

export type Availability = "ALL" | "AVAILABLE" | "UNAVAILABLE";
export type ItemSort = "CATEGORY" | "NAME" | "PRICE_LOW" | "PRICE_HIGH" | "UPDATED";

export type ItemQuery = {
  q?: string;
  category?: string | null;
  availability?: Availability;
  featured?: boolean;
  archived?: boolean;
  sort?: ItemSort;
  page?: number;
  size?: number;
};

const BASE = "/api/v1/admin/menu";

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const adminMenuApi = {
  summary: () => api<MenuSummary>("GET", `${BASE}/summary`),
  categories: (q?: string) => api<AdminCategory[]>("GET", `${BASE}/categories${query({ q })}`),
  createCategory: (body: CategoryInput) => api<AdminCategory>("POST", `${BASE}/categories`, body),
  updateCategory: (id: string, body: CategoryInput) => api<AdminCategory>("PUT", `${BASE}/categories/${id}`, body),
  reorderCategories: (ids: string[]) => api<AdminCategory[]>("PUT", `${BASE}/categories/order`, { ids }),
  deleteCategory: (id: string) => api<void>("DELETE", `${BASE}/categories/${id}`),
  items: (q: ItemQuery) => api<ItemPage>("GET", `${BASE}/items${query(q)}`),
  item: (id: string) => api<AdminItemDetail>("GET", `${BASE}/items/${id}`),
  /** Display order of one category: every dish on the menu in it, in order. */
  reorderItems: (categoryId: string, ids: string[]) => api<void>("PUT", `${BASE}/items/order`, { categoryId, ids }),
  createItem: (body: ItemInput) => api<AdminItemDetail>("POST", `${BASE}/items`, body),
  updateItem: (id: string, body: ItemInput) => api<AdminItemDetail>("PUT", `${BASE}/items/${id}`, body),
  setAvailability: (id: string, available: boolean) => api<AdminItem>("PATCH", `${BASE}/items/${id}/availability`, { available }),
  archive: (id: string) => api<AdminItem>("POST", `${BASE}/items/${id}/archive`),
  restore: (id: string) => api<AdminItem>("POST", `${BASE}/items/${id}/restore`),
};

/** A price the API accepts: up to 8 digits and at most two decimals ("249" or "249.50"). */
export const PRICE_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;

/** A site path ("/menu/dish.webp") or an https address; the same rule as the API. */
export const IMAGE_PATTERN = /^\/(?!\/)[A-Za-z0-9._~/%-]*$|^https:\/\/[^\s"'<>]+$/;

export const DIET_LABEL: Record<DietType, string> = { VEG: "Veg", NON_VEG: "Non-veg", EGG: "Egg" };
