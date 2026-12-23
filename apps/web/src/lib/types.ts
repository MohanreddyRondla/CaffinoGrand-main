/**
 * TypeScript models of the API responses (see Swagger at /swagger-ui.html). Money is always a
 * decimal string such as "249.00"; it is formatted for display, never calculated with floats.
 */

export type DietType = "VEG" | "NON_VEG" | "EGG";

export type MenuCategory = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  itemCount: number;
};

export type MenuItemSummary = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  dietType: DietType;
  price: string;
  currency: string;
  available: boolean;
  featured: boolean;
  categorySlug: string;
  categoryName: string;
  /** True when the dish has portions or add-ons to choose (no one-tap add). */
  hasOptions?: boolean;
  /** Earlier price (decimal string), shown struck through; null when there is none. */
  originalPrice?: string | null;
  /** Marked by the restaurant. */
  bestseller?: boolean;
  newArrival?: boolean;
  prepTimeMinutes?: number | null;
};

export type MenuOption = { id: string; name: string; price: string; isDefault: boolean; available: boolean };

export type MenuItemDetail = {
  item: MenuItemSummary;
  prepTimeMinutes: number | null;
  /** Longer text for the dish page. */
  longDescription?: string | null;
  /** Free text, e.g. "Contains dairy and nuts". */
  dietaryInfo?: string | null;
  portions: MenuOption[];
  addOns: MenuOption[];
  related: MenuItemSummary[];
};

export type OpeningWindow = { dayOfWeek: number; opensAt: string; closesAt: string; closesNextDay: boolean };

export type RestaurantInfo = {
  name: string;
  address: { line1: string | null; line2: string | null; city: string | null; state: string | null; postalCode: string | null; country: string };
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  latitude: number | null;
  longitude: number | null;
  openingHours: OpeningWindow[];
  ordering: { acceptingOrders: boolean; selfPickup: boolean; driveIn: boolean; delivery: boolean; onlinePayment: boolean; payAtPickup: boolean };
  tableBookingEnabled: boolean;
  policies: { terms: string | null; privacy: string | null; refund: string | null; tableCancellation: string | null; hallCancellation: string | null };
};

export type PublicReview = { rating: number; comment: string | null; author: string; publishedAt: string };

export type Address = {
  id: string;
  label: string | null;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
};

export type OrderSummary = {
  orderNumber: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  fulfilmentType: string;
  totalAmount: string;
  currency: string;
  itemCount: number;
  itemsPreview: string[];
  placedAt: string;
  scheduledFor: string | null;
};

export type TableBookingSummary = { bookingNumber: number; status: string; startsAt: string; partySize: number; seatingPreference: string | null; occasion: string | null };

export type HallEnquirySummary = {
  enquiryNumber: number;
  status: string;
  eventType: string;
  eventDate: string;
  slotLabel: string | null;
  guestCount: number;
  quotedAmount: string | null;
  advancePaidAmount: string | null;
  currency: string;
};

export type BookingHistory = { tableBookings: TableBookingSummary[]; partyHallEnquiries: HallEnquirySummary[] };

export type NotificationPreference = { channel: "WHATSAPP" | "SMS" | "EMAIL"; category: "ORDER_UPDATES" | "BOOKING_UPDATES" | "MARKETING"; enabled: boolean };
