"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { CheckIcon, ClockIcon, InfoIcon, MapPinIcon, UsersIcon, UtensilsIcon } from "@/components/ui/icons";
import { FoodImage } from "@/components/food/FoodImage";
import { VENUE_PHOTOS } from "@/lib/venue-photos";
import { VerifiedPhone } from "@/components/auth/VerifiedPhone";
import { Alert } from "@/components/ui/Alert";
import { FormStep } from "@/components/ui/FormStep";
import { focusFirstProblem } from "@/lib/focus";
import { useCustomerSession, useRestaurant } from "@/hooks/useSiteData";
import { ApiError } from "@/lib/api";
import type { CustomerProfile } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { customerApi } from "@/lib/customer-api";
import { formatDate, formatInr, formatTime } from "@/lib/format";
import { advanceText, estimateFor, EVENT_TYPES, eventLabel, hallApi, useHallInfo, type EventType, type HallInfo, type HallSlot } from "@/lib/party-hall";
import { formatAddress } from "@/lib/restaurant";
import { keepClearOfStickyBar } from "@/lib/sticky-bar";
import { LocationLinks, RestaurantLocationMap } from "@/components/maps/RestaurantLocationMap";
import { restaurantCoordinates } from "@/lib/maps";

const DRAFT_KEY = "cg-hall-draft";
const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Draft = { eventType: EventType; date: string; slot: string; guests: string; packageId: string | null; budget: string; name: string; email: string; requirements: string };
type Errors = Partial<Record<"eventType" | "startsAt" | "eventDate" | "guestCount" | "packageId" | "budgetPerPerson" | "contactName" | "contactEmail" | "requirements", string>>;

const timeOf = (hhmm: string) => formatTime(`2000-01-01T${hhmm.slice(0, 5)}:00+05:30`);
export const slotLabel = (s: { startsAt: string; endsAt: string }) => `${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;

/** "12:00 PM – 4:00 PM daily; 7:00 PM – 11:00 PM Fri, Sat" from the configured windows. */
function timings(info: HallInfo): string[] {
  const byWindow = new Map<string, number[]>();
  for (const w of info.slots) {
    const key = `${timeOf(w.opensAt)} – ${timeOf(w.closesAt)}`;
    byWindow.set(key, [...(byWindow.get(key) ?? []), w.dayOfWeek]);
  }
  return [...byWindow.entries()].map(([k, days]) => (days.length === 7 ? `${k} daily` : `${k} (${days.sort().map((d) => DAY[d]).join(", ")})`));
}

function readDraft(): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (raw) sessionStorage.removeItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

/**
 * Party Hall (open): hall details, packages, the enquiry form (event details, your details) and
 * the "Your enquiry" summary. The estimate is package price × guests and is labelled as such.
 * Submitting needs an OTP-verified login; a signed-out visitor's form survives the login.
 */
export function PartyHallView() {
  const { info } = useHallInfo();
  if (!info?.open) return null;
  return <HallPage info={info} />;
}

function HallPage({ info }: { info: HallInfo }) {
  const router = useRouter();
  const session = useCustomerSession();
  const restaurant = useRestaurant();
  const [eventType, setEventType] = useState<EventType>("BIRTHDAY");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [guests, setGuests] = useState("");
  const [packageId, setPackageId] = useState<string | null>(null);
  const [budget, setBudget] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [requirements, setRequirements] = useState("");
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [slots, setSlots] = useState<HallSlot[] | null>(null);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Carry-over from Book a Table (?date=&guests=) and the draft kept across login.
  useEffect(() => {
    const d = readDraft();
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore after navigation / login */
    if (d) {
      setEventType(d.eventType); setDate(d.date); setSlot(d.slot); setGuests(d.guests); setPackageId(d.packageId);
      setBudget(d.budget); setName(d.name); setEmail(d.email); setRequirements(d.requirements);
    } else {
      const q = new URLSearchParams(window.location.search);
      const qd = q.get("date");
      const qg = q.get("guests");
      if (qd && /^\d{4}-\d{2}-\d{2}$/.test(qd) && (!info.earliestDate || qd >= info.earliestDate)) setDate(qd);
      if (qg && /^\d{1,5}$/.test(qg)) setGuests(qg);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [info.earliestDate]);

  useEffect(() => {
    if (session.status !== "signed-in") return;
    let cancelled = false;
    customerApi.profile().then((p) => {
      if (cancelled) return;
      setProfile(p);
      setName((n) => n || p.fullName || "");
      setEmail((e) => e || p.email || "");
    }, () => undefined);
    return () => { cancelled = true; };
  }, [session.status]);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    hallApi.availability(date).then(
      (r) => { if (!cancelled) { setSlots(r.slots); setSlotsError(null); } },
      (e: ApiError) => { if (!cancelled) { setSlots([]); setSlotsError(e.message); } },
    );
    return () => { cancelled = true; };
  }, [date]);

  const pkg = info.packages.find((p) => p.id === packageId) ?? null;
  const guestCount = Number.parseInt(guests, 10);
  const rawEstimate = estimateFor(pkg, guestCount);
  const chosen = slots?.find((s) => s.startsAt === slot && s.available) ?? null;
  const advance = advanceText(info.advanceType, info.advanceValue, formatInr);
  const capacityText = info.minGuests ? `${info.minGuests}–${info.maxGuests} guests` : `Up to ${info.maxGuests} guests`;
  const address = formatAddress(restaurant);
  /**
   * The guest rules the API enforces (hall capacity, hall minimum, package minimum), with the API's own wording,
   * so the customer sees the problem while typing instead of after sending. The API remains the authority.
   */
  const guestRule = !Number.isInteger(guestCount) || guestCount < 1 ? null
    : info.maxGuests && guestCount > info.maxGuests ? `The hall holds up to ${info.maxGuests} guests.`
      : info.minGuests && guestCount < info.minGuests ? `The hall is for at least ${info.minGuests} guests.`
        : pkg?.minGuests && guestCount < pkg.minGuests ? `${pkg.name} is for at least ${pkg.minGuests} guests.`
          : null;
  const guestsValid = Number.isInteger(guestCount) && guestCount > 0 && !guestRule;
  // No estimate for a guest count the hall or the package cannot take.
  const estimate = guestRule ? null : rawEstimate;
  const noSlots = !!date && slots !== null && !slotsError && !slots.some((s) => s.available);
  /** What the bottom bar asks for next; null when the enquiry can be sent. */
  const nextHint = !date ? "Choose a date" : !chosen ? "Choose a time slot" : !guestsValid ? "Add the guest count" : !name.trim() ? "Add your name" : null;
  const rise = (n: number) => ({ "--stagger": n }) as CSSProperties;

  const submit = async () => {
    const e: Errors = {};
    if (!date) e.eventDate = "Choose the event date";
    if (!chosen) e.startsAt = "Choose an available time slot";
    if (!Number.isInteger(guestCount) || guestCount < 1) e.guestCount = "Enter the number of guests";
    else if (guestRule) e.guestCount = guestRule;
    if (!name.trim()) e.contactName = "Please enter your name";
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length || !chosen) {
      focusFirstProblem("[data-hall-form]");
      return;
    }
    const draft: Draft = { eventType, date, slot, guests, packageId, budget, name, email, requirements };
    if (session.status !== "signed-in") {
      try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* re-enter after login */ }
      router.push(`/login?next=${encodeURIComponent("/party-hall")}`);
      return;
    }
    setSubmitting(true);
    try {
      const r = await hallApi.submit({
        eventType, startsAt: chosen.startsAt, guestCount, packageId, budgetPerPerson: budget.trim() || null,
        contactName: name.trim(), contactEmail: email.trim() || null, requirements: requirements.trim() || null,
      });
      router.push(`/party-hall/enquiries/${r.enquiryNumber}`);
    } catch (err) {
      const a = err as ApiError;
      if (a.status === 401) {
        try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* ignore */ }
        router.push(`/login?next=${encodeURIComponent("/party-hall")}`);
        return;
      }
      if (a.fields?.length) setErrors(Object.fromEntries(a.fields.map((f) => [f.field, f.message])) as Errors);
      else setFormError(a.message);
      focusFirstProblem("[data-hall-form]");
      if (a.code === "SLOT_UNAVAILABLE") hallApi.availability(date).then((r) => setSlots(r.slots), () => undefined);
      setSubmitting(false);
    }
  };

  const summary: { label: string; value: string }[] = [
    { label: "Event", value: eventLabel(eventType) },
    ...(info.packages.length ? [{ label: "Package", value: pkg?.name ?? "Not chosen" }] : []),
    { label: "Date", value: date ? formatDate(`${date}T12:00:00+05:30`, "medium") : "—" },
    { label: "Time", value: chosen ? slotLabel(chosen) : "—" },
    { label: "Guests", value: Number.isInteger(guestCount) && guestCount > 0 ? `${guestCount} guests` : "—" },
  ];
  const notice = (
    <p className="flex items-start gap-2.5 rounded-lg bg-brand-green-soft px-3.5 py-3 text-body-sm text-ink">
      <InfoIcon size={18} className="mt-0.5 shrink-0 text-brand-green" />
      <span>
        <strong className="font-semibold">This is an enquiry, not a confirmed booking.</strong> Our team will contact you.
        {advance ? ` The booking is confirmed once the advance (${advance}) is received.` : ""}
      </span>
    </p>
  );
  const single = info.packages.length === 1;

  return (
    <div className="container-page pt-4 pb-6 md:py-10" onFocusCapture={keepClearOfStickyBar}>
     <div className="flex flex-col gap-8 md:gap-10">
      {/* Hall photo: a stock photo for now, labelled "Representative image" (lib/venue-photos.ts). Replace with the hall's own. */}
      <section aria-labelledby="about-hall" className="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
        <div className="animate-rise-in relative overflow-hidden rounded-2xl shadow-md">
          <FoodImage src={VENUE_PHOTOS.partyHall.src} alt={VENUE_PHOTOS.partyHall.alt} placeholder="" brand="deep" priority sizes="(min-width: 1024px) 600px, 100vw" className="h-44 sm:h-56 lg:h-full lg:min-h-80" />
          {VENUE_PHOTOS.representative ? <span className="absolute right-5 bottom-5 z-[1] rounded-full bg-black/55 px-2.5 py-1 text-caption text-white">Representative image</span> : null}
          <span aria-hidden="true" className="pointer-events-none absolute inset-3 rounded-xl border border-brand-gold/35" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-linear-to-r from-brand-gold/0 via-brand-gold to-brand-gold/0" />
        </div>
        <div className="animate-rise-in stagger flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 shadow-sm md:p-6" style={rise(2)}>
          <div className="flex flex-col gap-2">
            <h2 id="about-hall" className="font-display text-h3 font-bold text-ink">About the hall</h2>
            {info.description ? <p className="text-body text-ink-soft whitespace-pre-line">{info.description}</p> : null}
          </div>
          <dl className="-my-3 flex flex-col divide-y divide-line">
            <Fact icon={<UsersIcon size={20} />} label="Capacity" value={capacityText} />
            {info.packages.length ? <Fact icon={<UtensilsIcon size={20} />} label="Catering" value={`${info.packages.length} menu ${info.packages.length === 1 ? "package" : "packages"} available`} /> : null}
            <Fact icon={<ClockIcon size={20} />} label="Timings" value={timings(info).join("; ")} />
            {address ? <Fact icon={<MapPinIcon size={20} />} label="Location" value={address} /> : null}
          </dl>
        </div>
      </section>

      {info.packages.length ? (
        <section id="packages" aria-labelledby="packages-title" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="packages-title" className="font-display text-h3 font-bold text-ink">Packages</h2>
            <p className="text-body-sm text-ink-soft">Optional. Choose one to see an estimate, or send the enquiry without a package.</p>
          </div>
          <div role="radiogroup" aria-label="Package" className={cn("grid gap-4", single ? "md:max-w-xl" : "sm:grid-cols-2 lg:grid-cols-3")}>
            {info.packages.map((p, i) => {
              const selected = p.id === packageId;
              return (
                <div key={p.id} style={rise(Math.min(i + 1, 5))}
                  className={cn("animate-rise-in stagger relative flex flex-col gap-3 rounded-2xl border p-5 transition-[border-color,background-color,box-shadow] duration-200",
                    selected ? "border-brand-green bg-brand-green-soft shadow-md ring-1 ring-inset ring-brand-green" : "border-line bg-white shadow-sm hover:shadow-md")}>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-h4 font-bold text-ink">{p.name}</h3>
                    {selected ? <span className="animate-pop-in inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-green px-2.5 py-1 text-caption font-semibold text-white"><CheckIcon size={12} /> Selected</span> : null}
                  </div>
                  {p.pricePerPerson ? <p className="text-price text-brand-green"><span className="money">{formatInr(p.pricePerPerson)}</span> <span className="text-body-sm font-normal text-ink-soft">/ person</span></p> : null}
                  {p.minGuests ? <p className="text-caption text-muted">Min. {p.minGuests} guests</p> : null}
                  {p.description ? <p className="text-body-sm text-ink-soft">{p.description}</p> : null}
                  {p.inclusions.length ? (
                    <ul className="flex flex-col gap-1.5 text-body-sm text-ink">
                      {p.inclusions.map((inc) => <li key={inc} className="flex items-start gap-2"><CheckIcon size={16} className="mt-0.5 shrink-0 text-brand-green" />{inc}</li>)}
                    </ul>
                  ) : null}
                  <div className="mt-auto pt-2">
                    <Button fullWidth variant={selected ? "secondary" : "outline"} arrow={!selected} iconRight={selected ? <CheckIcon size={16} /> : undefined} role="radio" aria-checked={selected}
                      aria-label={selected ? `${p.name} selected. Remove selection` : `Select Package: ${p.name}`} className="enabled:active:scale-[0.98]"
                      onClick={() => setPackageId(selected ? null : p.id)}>{selected ? "Selected" : "Select Package"}</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <div data-hall-form className="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_384px] lg:items-start xl:gap-8">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
         <div className="animate-rise-in stagger" style={rise(3)}>
          <FormStep idPrefix="hall-step" n={1} done={!!date && !!chosen && guestsValid} title="Event details" subtitle="An enquiry, not a booking: our team confirms availability and sends a quotation.">
            <div className="mb-5 flex flex-col gap-2">
              <span id="event-type-label" className="text-label font-semibold text-ink">Event type</span>
              <div role="group" aria-label="Event type" className="flex flex-wrap gap-2">
                {EVENT_TYPES.map((t) => <Chip key={t.value} selected={eventType === t.value} onClick={() => setEventType(t.value)}>{t.label}</Chip>)}
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Event date" type="date" value={date} min={info.earliestDate ?? undefined} required error={errors.eventDate}
                onChange={(e) => { setDate(e.target.value); setSlot(""); }}
                hint={info.minNoticeDays ? `At least ${info.minNoticeDays} days' notice` : undefined} />
              <Select label="Time slot" value={slot} onChange={(e) => setSlot(e.target.value)} required error={errors.startsAt ?? slotsError ?? undefined}
                placeholder={!date ? "Choose a date first" : slots === null ? "Loading…" : slots.length ? "Select slot" : "No slots on this day"}
                hint={noSlots ? "No time slots are free on this date. Please choose another date." : !date ? "Slots are shown for the date you choose" : undefined}
                options={(slots ?? []).map((s) => ({ value: s.startsAt, label: s.available ? slotLabel(s) : `${slotLabel(s)} · not available`, disabled: !s.available }))} />
              <Input label="Expected guests" type="number" min={info.minGuests ?? 1} max={info.maxGuests ?? undefined} inputMode="numeric" value={guests}
                // A corrected number clears the message from the last attempt; the live rule below takes over.
                onChange={(e) => { setGuests(e.target.value); setErrors((prev) => ({ ...prev, guestCount: undefined })); }}
                placeholder="Number of guests" hint={`Capacity: ${capacityText}`} error={errors.guestCount ?? guestRule} required />
              <Input label="Budget per person" type="number" min={0} inputMode="decimal" prefix="₹" value={budget} onChange={(e) => setBudget(e.target.value)}
                hint="Helps us suggest a package" error={errors.budgetPerPerson} optional />
            </div>
          </FormStep>
         </div>

         <div className="animate-rise-in stagger" style={rise(4)}>
          <FormStep idPrefix="hall-step" n={2} done={!!name.trim()} title="Your details" subtitle="Our events team will contact you.">
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Full name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={120}
                hint="Contact person for the event" error={errors.contactName} required />
              <VerifiedPhone phone={profile?.phone ?? null} action="send the enquiry" />
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={254}
                hint="For the quotation" error={errors.contactEmail} optional />
              <Textarea label="Requirements" value={requirements} onChange={(e) => setRequirements(e.target.value)} rows={3} maxLength={1000}
                placeholder="Décor, cake, music, special menu…" hint="Anything our events team should know" error={errors.requirements} optional />
            </div>
          </FormStep>
         </div>
          {formError ? <div className="animate-rise-in lg:hidden" data-form-problem tabIndex={-1}><Notice>{formError}</Notice></div> : null}
          <div className="flex flex-col gap-2 lg:hidden">
            {notice}
            {info.cancellationPolicy ? <p className="px-1 text-caption text-muted">{info.cancellationPolicy}</p> : null}
          </div>
        </div>

        <aside aria-labelledby="enquiry-summary" className="animate-rise-in stagger hidden flex-col gap-5 rounded-2xl border border-line bg-white p-6 shadow-md lg:sticky lg:top-28 lg:flex" style={rise(5)}>
          <h2 id="enquiry-summary" className="font-display text-h4 font-bold text-ink">Your enquiry</h2>
          <dl className="flex flex-col gap-3 text-body-sm">
            {summary.map((r) => (
              <div key={r.label} className="flex justify-between gap-3"><dt className="text-ink-soft">{r.label}</dt><dd className="text-right font-semibold text-ink">{r.value}</dd></div>
            ))}
            {estimate ? (
              <div className="flex justify-between gap-3 border-t border-line pt-3">
                <dt className="text-ink-soft">Estimate<span className="block text-caption text-muted">Not a quotation</span></dt>
                <dd className="money text-right text-ink">{formatInr(estimate)}</dd>
              </div>
            ) : null}
          </dl>
          {formError ? <Notice>{formError}</Notice> : null}
          <Button fullWidth arrow loading={submitting} onClick={submit} className="transition-[background-color,box-shadow,scale] enabled:hover:shadow-md enabled:active:scale-[0.98]">Send Enquiry</Button>
          {notice}
          {info.cancellationPolicy ? <p className="text-caption text-muted">{info.cancellationPolicy}</p> : null}
        </aside>
      </div>

      {/* Where the hall is: the same published restaurant location as everywhere else; left out until it is published. */}
      {restaurantCoordinates(restaurant) ? (
        <section aria-labelledby="find-venue" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="find-venue" className="font-display text-h3 font-bold text-ink">Find the venue</h2>
            <p className="text-body-sm text-ink-soft">{address ?? "The party hall is at Caffino Grand."}</p>
          </div>
          <RestaurantLocationMap className="h-[280px] rounded-2xl border border-line shadow-sm md:h-[340px]" />
          <LocationLinks />
        </section>
      ) : null}
     </div>

      {/*
        Enquiry bar for phones and tablets: sticky, not fixed. It rides at the bottom of the screen while the page
        scrolls and comes to rest after the last field, so it never covers a field, a message or the footer and the
        page needs no spare padding. On a very short screen (phone keyboard open, landscape) it stops sticking.
      */}
      <div data-sticky-actions="lg"
        className="sticky bottom-0 z-(--z-sticky) -mx-(--gutter) mt-4 flex flex-col gap-1.5 border-t border-line bg-white px-(--gutter) pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgb(0_0_0/0.08)] sm:flex-row sm:items-center sm:gap-4 sm:pt-2.5 lg:hidden [@media(max-height:520px)]:static">
        <p className="flex min-w-0 items-baseline justify-between gap-3 sm:flex-1 sm:flex-col sm:items-start sm:justify-center sm:gap-0" aria-live="polite">
          <span className="truncate text-label font-semibold text-ink">
            {estimate ? <><span className="font-normal text-ink-soft">Estimate </span><span className="money">{formatInr(estimate)}</span></> : <>{eventLabel(eventType)} enquiry</>}
          </span>
          <span className={cn("shrink-0 text-caption", nextHint ? "text-ink-soft" : "font-semibold text-brand-green")}>{nextHint ?? "Ready to send"}</span>
        </p>
        <Button className="shrink-0 transition-[background-color,box-shadow,scale] enabled:hover:shadow-md enabled:active:scale-[0.98] sm:px-8" arrow loading={submitting} onClick={submit}>Send Enquiry</Button>
      </div>
    </div>
  );
}
function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    // A dl group may hold only dt and dd, so the icon lives inside the dt and is placed in the left gutter.
    <div className="relative flex min-h-16 flex-col justify-center py-3 pl-[52px]">
      <dt className="text-caption text-muted">
        <span aria-hidden="true" className="absolute top-1/2 left-0 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-brand-green-soft text-brand-green">{icon}</span>
        {label}
      </dt>
      <dd className="text-body font-semibold break-words text-ink">{value}</dd>
    </div>
  );
}

/** Enquiry errors use the shared Alert (announced as an alert). */
function Notice({ children }: { children: ReactNode }) {
  return <Alert tone="error" role="alert">{children}</Alert>;
}
