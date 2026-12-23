import type { OpeningWindow, RestaurantInfo } from "./types";
import { formatIndianPhone } from "./format";

/** Display helpers for restaurant info. Every function returns null when the owner has not supplied the value. */

const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function time(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}

/** Groups identical daily windows: "Mon–Sun · 11 AM – 11 PM". Null when no hours are configured. */
export function formatOpeningHours(windows: OpeningWindow[] | undefined): string[] | null {
  if (!windows || windows.length === 0) return null;
  const byDay = new Map<number, string>();
  for (const w of windows) {
    const text = `${time(w.opensAt)} – ${time(w.closesAt)}`;
    byDay.set(w.dayOfWeek, byDay.has(w.dayOfWeek) ? `${byDay.get(w.dayOfWeek)}, ${text}` : text);
  }
  const lines: string[] = [];
  let start = 0;
  const days = [...byDay.keys()].sort((a, b) => a - b);
  for (let i = 0; i < days.length; i++) {
    const next = days[i + 1];
    if (next === days[i] + 1 && byDay.get(next) === byDay.get(days[i])) continue;
    const from = days[start];
    lines.push(`${from === days[i] ? DAYS[from] : `${DAYS[from]}–${DAYS[days[i]]}`} · ${byDay.get(days[i])}`);
    start = i + 1;
  }
  return lines;
}

export function formatAddress(info: RestaurantInfo | null): string | null {
  if (!info?.address?.line1) return null;
  const a = info.address;
  return [a.line1, a.line2, a.city, a.state, a.postalCode].filter(Boolean).join(", ");
}

export function phoneDisplay(e164: string | null | undefined): string | null {
  return e164 ? formatIndianPhone(e164) : null;
}

/** Google Maps directions link: coordinates if supplied, otherwise the address text. */
export function directionsUrl(info: RestaurantInfo | null): string | null {
  if (!info) return null;
  if (info.latitude != null && info.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${info.latitude},${info.longitude}`;
  }
  const address = formatAddress(info);
  return address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`Caffino Grand, ${address}`)}` : null;
}

export function whatsappUrl(e164: string | null | undefined, message?: string): string | null {
  if (!e164) return null;
  return `https://wa.me/${e164.replace(/\D/g, "")}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
