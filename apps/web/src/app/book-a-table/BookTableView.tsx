"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { DatePicker } from "@/components/booking/DatePicker";
import { GuestSelector } from "@/components/booking/GuestSelector";
import { TimeSlotPicker, type TimeSlot } from "@/components/booking/TimeSlotPicker";
import { VerifiedPhone } from "@/components/auth/VerifiedPhone";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Choice";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Input, Select } from "@/components/ui/Field";
import { FormStep } from "@/components/ui/FormStep";
import { AlertIcon, CalendarIcon, ChatBubbleIcon, CheckIcon, ClockIcon, TableIcon, UsersIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { useCustomerSession, useRestaurant } from "@/hooks/useSiteData";
import { ApiError } from "@/lib/api";
import type { CustomerProfile } from "@/lib/auth";
import { bookingApi, describeSeating, OCCASIONS, type Availability, type BookingInfo, type BookingSlot } from "@/lib/bookings";
import { customerApi } from "@/lib/customer-api";
import { focusFirstProblem } from "@/lib/focus";
import { formatDate, formatTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { keepClearOfStickyBar } from "@/lib/sticky-bar";
import { whatsappUrl } from "@/lib/restaurant";

const DRAFT_KEY = "cg-booking-draft";
const shortDay = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${iso}T12:00:00+05:30`));
/** Upper bound of the guest stepper only (the API validates the real limit). */
const STEPPER_MAX = 999;

type Draft = { date: string | null; guests: number; seating: string | null; slot: string | null; name: string; occasion: string; request: string };
type FieldErrors = Partial<Record<"guestName" | "startsAt" | "occasion" | "specialRequest" | "seatingArea", string>>;

function readDraft(): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function writeDraft(d: Draft | null) {
  try {
    if (d) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable: the visitor just re-selects after login */
  }
}

/** Loads the restaurant's booking configuration; shows the booking form only when booking is open. */
export function BookTableView() {
  const [info, setInfo] = useState<BookingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    bookingApi.info().then(
      (i) => { if (!cancelled) { setInfo(i); setError(null); } },
      (e: ApiError) => { if (!cancelled) setError(e.message); },
    );
    return () => { cancelled = true; };
  }, [attempt]);

  return (
    <div className="container-page pt-4 pb-6 md:py-10">
      {error ? (
        <EmptyState icon={<AlertIcon />} title="We could not load table booking" description={error}
          action={<Button variant="outline" onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Try again</Button>} />
      ) : !info ? (
        <BookingSkeleton />
      ) : !info.open ? (
        <EmptyState
          icon={<TableIcon />}
          title="Online table booking opens soon"
          description="Free table reservations for family & friends. Until online booking is live, please contact the restaurant to reserve."
          action={<div className="flex flex-wrap justify-center gap-3"><ButtonLink href="/contact" arrow>Contact us</ButtonLink><ButtonLink href="/menu" variant="outline">See the menu</ButtonLink></div>}
        />
      ) : (
        <BookingForm info={info} />
      )}
    </div>
  );
}

function BookingForm({ info }: { info: BookingInfo }) {
  const router = useRouter();
  const toast = useToast();
  const session = useCustomerSession();
  const restaurant = useRestaurant();
  const maxGuests = info.maxGuests ?? 1;

  const [date, setDate] = useState<string | null>(info.dates[0] ?? null);
  const [guests, setGuests] = useState(Math.min(2, maxGuests));
  const [seating, setSeating] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [occasion, setOccasion] = useState("");
  const [request, setRequest] = useState("");
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reload, setReload] = useState(0);

  // Restore what the visitor chose before logging in.
  useEffect(() => {
    const d = readDraft();
    if (!d) return;
    writeDraft(null);
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore from session storage after login */
    if (d.date && info.dates.includes(d.date)) setDate(d.date);
    setGuests(Math.max(1, Math.min(d.guests, STEPPER_MAX)));
    if (d.seating && info.seatingAreas.includes(d.seating)) setSeating(d.seating);
    setSlot(d.slot);
    setName(d.name);
    setOccasion(d.occasion);
    setRequest(d.request);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [info]);

  useEffect(() => {
    if (session.status !== "signed-in") return;
    let cancelled = false;
    customerApi.profile().then((p) => {
      if (cancelled) return;
      setProfile(p);
      setName((n) => n || p.fullName || "");
    }, () => { /* treated as signed out */ });
    return () => { cancelled = true; };
  }, [session.status]);

  const tooLarge = guests > maxGuests;

  useEffect(() => {
    if (!date || tooLarge) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag for the request started here
    setLoadingSlots(true);
    bookingApi.availability(date, guests, seating).then(
      (a) => { if (!cancelled) { setAvailability(a); setSlotsError(null); } },
      (e: ApiError) => { if (!cancelled) { setAvailability(null); setSlotsError(e.message); } },
    ).finally(() => { if (!cancelled) setLoadingSlots(false); });
    return () => { cancelled = true; };
  }, [date, guests, seating, tooLarge, reload]);

  const current = availability && availability.date === date && availability.partySize === guests && availability.seatingArea === seating
    ? availability : null;
  const slots: BookingSlot[] = useMemo(() => current?.slots ?? [], [current]);
  const chosen = slots.find((s) => s.startsAt === slot && s.status !== "FULL") ?? null;
  const pickerSlots: TimeSlot[] = slots.map((s) => ({ value: s.startsAt, label: formatTime(s.startsAt), status: s.status }));
  const needsApproval = chosen?.status === "NEEDS_APPROVAL";
  const offered = chosen?.options[0] ?? null;

  const partyHallHref = `/party-hall?${new URLSearchParams({ ...(date ? { date } : {}), guests: String(guests) }).toString()}`;
  const canConfirm = !!chosen && !tooLarge && !submitting;

  const confirm = async () => {
    if (!chosen || !date) return;
    const next: FieldErrors = {};
    if (!name.trim()) next.guestName = "Please enter your name";
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) {
      focusFirstProblem("[data-booking-form]");
      return;
    }
    if (session.status !== "signed-in") {
      writeDraft({ date, guests, seating, slot: chosen.startsAt, name, occasion, request });
      router.push(`/login?next=${encodeURIComponent("/book-a-table")}`);
      return;
    }
    setSubmitting(true);
    try {
      const b = await bookingApi.create({
        startsAt: chosen.startsAt, partySize: guests, seatingArea: seating, guestName: name.trim(),
        occasion: occasion || null, specialRequest: request.trim() || null,
      });
      router.push(`/bookings/${b.bookingNumber}`);
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 401) {
        writeDraft({ date, guests, seating, slot: chosen.startsAt, name, occasion, request });
        router.push(`/login?next=${encodeURIComponent("/book-a-table")}`);
        return;
      }
      if (err.fields?.length) {
        setErrors(Object.fromEntries(err.fields.map((f) => [f.field, f.message])) as FieldErrors);
        focusFirstProblem("[data-booking-form]");
      }
      if (err.code === "SLOT_FULL") {
        toast.show(err.message, "error");
        setSlot(null);
        setReload((n) => n + 1);
      } else {
        setFormError(err.message);
      }
      setSubmitting(false);
    }
  };

  const dateLabel = date ? formatDate(`${date}T12:00:00+05:30`, "medium") : "—";
  const summaryRows: { icon: ReactNode; label: string; value: string }[] = [
    { icon: <CalendarIcon size={18} />, label: "Date", value: dateLabel },
    { icon: <ClockIcon size={18} />, label: "Time", value: chosen ? formatTime(chosen.startsAt) : "Choose a time" },
    { icon: <UsersIcon size={18} />, label: "Guests", value: `${guests} ${guests === 1 ? "guest" : "guests"}` },
    { icon: <TableIcon size={18} />, label: "Seating", value: offered ? describeSeating(offered) : seating ?? "No preference" },
  ];
  const whatsapp = whatsappUrl(restaurant?.whatsapp ?? null, "Hello, I have a question about a table booking.");

  const steps = [
    { label: "Date & guests", done: !!date && !tooLarge },
    { label: "Time", done: !!chosen },
    { label: "Your details", done: !!name.trim() },
  ];
  /** What the bottom bar asks for next; null when the booking can be sent. */
  const nextHint = tooLarge ? `Up to ${maxGuests} guests` : !chosen ? "Choose a time" : !name.trim() ? "Add your name" : null;
  /** "Choose another date": brings the date cards into view and moves focus to them. */
  const backToDates = () => {
    const el = document.querySelector<HTMLElement>('[data-booking-form] [role="radiogroup"][aria-label="Date"] [role="radio"][tabindex="0"]');
    el?.scrollIntoView?.({ block: "center" });
    el?.focus({ preventScroll: true });
  };
  const rise = (n: number) => ({ "--stagger": n }) as CSSProperties;

  return (
    <div data-booking-form onFocusCapture={keepClearOfStickyBar}>
     <BookingProgress steps={steps} />
     <div className="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_384px] lg:items-start xl:gap-8">
      <div className="flex min-w-0 flex-col gap-4 md:gap-6">
       <div className="animate-rise-in stagger" style={rise(0)}>
        <FormStep n={1} done={!!date && !tooLarge} title="Date & guests" subtitle={info.dates.length > 1 ? `Bookings open ${info.dates.length - 1} ${info.dates.length === 2 ? "day" : "days"} in advance.` : "Bookings are open for today."}>
          <DatePicker dates={info.dates.map((d) => ({ value: d }))} value={date} onChange={(d) => { setDate(d); setSlot(null); }} />
          <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <GuestSelector value={guests} onChange={(g) => { setGuests(g); setSlot(null); }} min={1} max={STEPPER_MAX}
              hint={seatingHint(info, maxGuests)} />
          </div>
          {info.seatingAreas.length > 0 ? (
            <div className="mt-5 flex flex-col gap-2">
              <span id="seating-label" className="text-label font-semibold text-ink">Seating preference <span className="font-normal text-muted">(subject to availability)</span></span>
              <div role="group" aria-labelledby="seating-label" className="flex flex-wrap gap-2">
                <Chip selected={seating === null} onClick={() => { setSeating(null); setSlot(null); }}>No preference</Chip>
                {info.seatingAreas.map((a) => (
                  <Chip key={a} selected={seating === a} onClick={() => { setSeating(a); setSlot(null); }}>{a}</Chip>
                ))}
              </div>
            </div>
          ) : null}
          {tooLarge ? (
            <div role="status" className="mt-5 flex flex-col gap-3 rounded-lg border border-brand-gold bg-brand-gold-soft p-4 md:flex-row md:items-center md:justify-between">
              <p className="text-body-sm text-ink">
                Online table bookings are for up to <strong>{maxGuests} guests</strong>. For {guests} guests, please send a Party Hall enquiry
                {date ? ` for ${dateLabel}` : ""}, or reduce the group size to book tables.
              </p>
              <ButtonLink href={partyHallHref} variant="outline" arrow className="shrink-0">Party Hall</ButtonLink>
            </div>
          ) : null}
        </FormStep>
       </div>

       <div className="animate-rise-in stagger" style={rise(2)}>
        <FormStep n={2} done={!!chosen} title="Time" subtitle={info.approvalAboveGuests ? `Groups above ${info.approvalAboveGuests} are confirmed by the restaurant.` : "Choose an available time."}>
          {tooLarge ? (
            <p className="text-body-sm text-ink-soft">Choose up to {maxGuests} guests to see table times.</p>
          ) : loadingSlots && !current ? (
            <div className="flex flex-wrap gap-2" aria-busy="true" aria-label="Loading times">
              {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[59px] w-[85px]" />)}
            </div>
          ) : slotsError ? (
            <Notice tone="error">{slotsError}</Notice>
          ) : slots.length === 0 ? (
            <div className="flex flex-col gap-3 rounded-lg bg-cream p-4">
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-green shadow-sm"><ClockIcon size={20} /></span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-body font-semibold text-ink">No available times for this date</p>
                  <p className="text-body-sm text-ink-soft">Please select another date to explore available booking times.</p>
                </div>
              </div>
              {info.dates.length > 1 ? <Button variant="outline" size="sm" className="self-start" iconLeft={<CalendarIcon size={16} />} onClick={backToDates}>Choose another date</Button> : null}
            </div>
          ) : (
            <>
              <TimeSlotPicker slots={pickerSlots} value={chosen?.startsAt ?? null} onChange={setSlot}
                describedBy={errors.startsAt ? "booking-time-error" : undefined} invalid={!!errors.startsAt} />
              {current && current.seatable === false ? (
                // No table set-up could seat this group at any time: another date would not help.
                <div role="status" className="mt-3 flex flex-col gap-1 rounded-lg border border-brand-gold bg-brand-gold-soft p-4">
                  <p className="text-body-sm font-semibold text-ink">We don&apos;t have a table for {guests} {guests === 1 ? "guest" : "guests"}{seating ? ` in ${seating}` : ""}.</p>
                  <p className="text-body-sm text-ink-soft">
                    {seating ? "Try \"No preference\" for seating, or a smaller group." : "Try a smaller group."}
                    {info.seating && info.seating.largestGroup > 0 ? ` Online we can seat up to ${info.seating.largestGroup} together.` : ""} For a larger group, send a Party Hall enquiry.
                  </p>
                </div>
              ) : slots.every((s) => s.status === "FULL") ? (
                <p className="mt-3 text-body-sm text-ink-soft">All tables are taken on this date{seating ? ` in ${seating}` : ""}. Try another date{seating ? " or seating area" : ""}.</p>
              ) : null}
              {chosen && offered ? (
                <div className="mt-4 flex items-start gap-3 rounded-lg bg-cream px-4 py-3 text-body-sm text-ink">
                  <TableIcon size={18} className="mt-0.5 shrink-0 text-brand-green" />
                  <div>
                    <p>
                      {offered.combined
                        ? <>Your group will be seated at <strong>{offered.tables} tables joined together</strong> ({offered.seats} seats){offered.seatingArea ? ` in ${offered.seatingArea}` : ""}.</>
                        : <>A table for your group is free{offered.seatingArea ? ` in ${offered.seatingArea}` : ""}.</>}
                    </p>
                    {chosen.options.length > 1 ? (
                      <p className="mt-1 text-caption text-ink-soft">Also free at this time: {chosen.options.slice(1).map(describeSeating).join("; ")}. Choose a seating area below to prefer it.</p>
                    ) : null}
                    {needsApproval ? <p className="mt-1 text-caption text-ink-soft">This booking will be confirmed by the restaurant.</p> : null}
                  </div>
                </div>
              ) : null}
              {errors.startsAt ? <p id="booking-time-error" data-form-problem tabIndex={-1} className="mt-2 text-caption text-error">{errors.startsAt}</p> : null}
            </>
          )}
        </FormStep>
       </div>

       <div className="animate-rise-in stagger" style={rise(4)}>
        <FormStep n={3} done={!!name.trim()} title="Your details" subtitle="So we can hold the table in your name.">
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Full name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name"
              maxLength={120} hint="As it should appear on the booking" error={errors.guestName} required />
            <VerifiedPhone phone={profile?.phone ?? null} action="confirm" />
            <Select label="Occasion" value={occasion} onChange={(e) => setOccasion(e.target.value)} placeholder="Select (optional)"
              options={OCCASIONS.map((o) => ({ value: o, label: o }))} error={errors.occasion} optional />
            <Input label="Special request" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="e.g. high chair, window seat"
              maxLength={300} hint="Optional" error={errors.specialRequest} optional />
          </div>
        </FormStep>
       </div>
        {formError ? <div className="animate-rise-in lg:hidden" data-form-problem tabIndex={-1}><Notice tone="error">{formError}</Notice></div> : null}
        {info.cancellationPolicy || whatsapp ? (
          <div className="flex flex-col gap-2 px-1 lg:hidden">
            {info.cancellationPolicy ? <p className="text-caption text-muted">{info.cancellationPolicy}</p> : null}
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 self-start text-body-sm text-brand-green hover:underline">
                <ChatBubbleIcon size={18} /> Questions? Chat on WhatsApp
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      <aside aria-labelledby="booking-summary" className="animate-rise-in stagger hidden flex-col gap-5 rounded-xl border border-line bg-white p-6 shadow-md lg:sticky lg:top-28 lg:flex" style={rise(3)}>
        <h2 id="booking-summary" className="font-display text-h4 font-bold text-ink">Booking summary</h2>
        <dl className="flex flex-col gap-3 border-b border-line pb-4">
          {summaryRows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3 text-body-sm">
              <dt className="flex items-center gap-2 text-ink-soft"><span className="text-brand-green">{r.icon}</span>{r.label}</dt>
              <dd className="text-right font-semibold text-ink">{r.value}</dd>
            </div>
          ))}
        </dl>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <Button fullWidth arrow loading={submitting} disabled={!canConfirm} onClick={confirm} className="transition-[background-color,box-shadow,scale] enabled:hover:shadow-md enabled:active:scale-[0.98]">
          {needsApproval ? "Request Booking" : "Confirm Booking"}
        </Button>
        {info.cancellationPolicy ? <p className="text-caption text-muted">{info.cancellationPolicy}</p> : null}
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-body-sm text-brand-green hover:underline">
            <ChatBubbleIcon size={18} /> Questions? Chat on WhatsApp
          </a>
        ) : null}
      </aside>

     </div>

      {/*
        Booking bar for phones and tablets. It is sticky, not fixed: it rides at the bottom of the screen while
        the form scrolls and comes to rest after the last field, so it can never cover a field, a dropdown or a
        message, and the page needs no spare padding. On a very short screen (a phone keyboard that shrinks the
        page, or landscape) it stops sticking and simply sits at the end of the form.
      */}
      <div data-sticky-actions="lg"
        className="sticky bottom-0 z-(--z-sticky) -mx-(--gutter) mt-4 flex flex-col gap-1.5 border-t border-line bg-white px-(--gutter) pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgb(0_0_0/0.08)] sm:flex-row sm:items-center sm:gap-4 sm:pt-2.5 lg:hidden [@media(max-height:520px)]:static">
        {/* One summary line (date · time · guests) with what is still needed; the button below it on phones, beside it from 640px. */}
        <p className="flex min-w-0 items-baseline justify-between gap-3 sm:flex-1 sm:flex-col sm:items-start sm:justify-center sm:gap-0" aria-live="polite">
          <span className="truncate text-label font-semibold text-ink">
            {date ? shortDay(date) : ""}{chosen ? ` · ${formatTime(chosen.startsAt)}` : ""} · {guests} {guests === 1 ? "guest" : "guests"}
          </span>
          <span className={cn("shrink-0 text-caption", nextHint ? "text-ink-soft" : "font-semibold text-brand-green")}>{nextHint ?? "Ready to book"}</span>
        </p>
        <Button className="shrink-0 transition-[background-color,box-shadow,scale] enabled:hover:shadow-md enabled:active:scale-[0.98] sm:px-8" arrow loading={submitting} disabled={!canConfirm} onClick={confirm}>
          {needsApproval ? "Request Booking" : "Confirm Booking"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Compact three-step progress line above the booking form. Each step is complete (tick), current
 * (filled number, aria-current) or still to come; the state is in text for screen readers, not colour alone.
 */
function BookingProgress({ steps }: { steps: { label: string; done: boolean }[] }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <nav aria-label="Booking progress" className="animate-rise-in mb-4 md:mb-6">
      <ol className="flex items-center gap-1 rounded-full border border-line bg-white px-2 py-1.5 shadow-sm sm:gap-2 sm:px-3">
        {steps.map((s, i) => {
          const state = s.done ? "done" : i === current ? "current" : "upcoming";
          return (
            <li key={s.label} aria-current={state === "current" ? "step" : undefined} className={cn("relative flex items-center gap-1 sm:gap-2", i > 0 && "flex-1")}>
              {i > 0 ? <span aria-hidden="true" className={cn("h-0.5 min-w-1.5 flex-1 rounded-full transition-colors duration-300", steps[i - 1].done ? "bg-brand-green" : "bg-line")} /> : null}
              <span aria-hidden="true" className={cn(
                "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors duration-300 sm:size-6",
                state === "done" && "bg-brand-green text-white",
                state === "current" && "bg-brand-gold text-ink",
                state === "upcoming" && "border border-line bg-white text-muted",
              )}>
                {state === "done" ? <CheckIcon size={12} /> : i + 1}
              </span>
              <span className={cn("text-caption whitespace-nowrap", state === "upcoming" ? "text-ink-soft" : "font-semibold text-ink")}>{s.label}</span>
              <span className="sr-only left-0"> {state === "done" ? "(complete)" : state === "current" ? "(current step)" : "(not started)"}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The line under the guest selector. It describes the tables the restaurant has actually set up (from the
 * server's summary): how many, the largest single table, and the largest group that joined tables can seat.
 */
function seatingHint(info: BookingInfo, maxGuests: number): string {
  const s = info.seating;
  if (!s || s.tables === 0) return `Tables for up to ${maxGuests} guests. For groups above ${maxGuests}, use the Party Hall.`;
  const tables = `${s.tables} ${s.tables === 1 ? "table" : "tables"} can be booked online`;
  const single = `the largest seats ${s.largestTable}`;
  const joined = s.largestGroup > s.largestTable ? `; groups of up to ${s.largestGroup} are seated at joined tables when available` : "";
  const beyond = s.largestGroup < maxGuests ? ` For more than ${s.largestGroup} guests, send a Party Hall enquiry.` : ` For groups above ${maxGuests}, use the Party Hall.`;
  return `${tables}; ${single}${joined}.${beyond}`;
}

function BookingSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_384px]" aria-busy="true" aria-label="Loading table booking">
      <div className="flex flex-col gap-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}</div>
      <Skeleton className="hidden h-80 rounded-xl lg:block" />
    </div>
  );
}

/** Booking notices use the shared Alert (errors announced as alerts). */
function Notice({ tone, children }: { tone: "info" | "error"; children: ReactNode }) {
  return <Alert tone={tone} role={tone === "error" ? "alert" : "status"}>{children}</Alert>;
}
