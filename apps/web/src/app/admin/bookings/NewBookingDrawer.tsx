"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RadioGroup } from "@/components/ui/Choice";
import { Input, Select } from "@/components/ui/Field";
import { Drawer } from "@/components/ui/Modal";
import { ApiError } from "@/lib/api";
import { focusFirstProblem } from "@/lib/focus";
import { describeSeating, OCCASIONS, staffBookingApi, type AdminBooking, type BookingSlot } from "@/lib/bookings";
import { formatDate, formatTime } from "@/lib/format";

type Errors = Partial<Record<"guestName" | "phone" | "startsAt" | "partySize" | "seatingArea" | "form", string>>;

/**
 * "New booking (walk-in / phone)" drawer (Drawer – New booking). A walk-in is seated now; a phone
 * booking takes one of the listed slots, which show how many tables are left. Tables are chosen by
 * the server (one table, or joinable tables for a large group).
 */
export function NewBookingDrawer({ open, onClose, onSaved, dates, seatingAreas }: {
  open: boolean; onClose: () => void; onSaved: (b: AdminBooking) => void; dates: string[]; seatingAreas: string[];
}) {
  const [source, setSource] = useState<"WALK_IN" | "PHONE">("WALK_IN");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState<string>("");
  const [slot, setSlot] = useState<string>("");
  const [guests, setGuests] = useState("2");
  const [seating, setSeating] = useState("");
  const [occasion, setOccasion] = useState("");
  const [slots, setSlots] = useState<BookingSlot[] | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const party = Number.parseInt(guests, 10);
  const partyOk = Number.isInteger(party) && party >= 1;
  const day = date || dates[0] || "";

  useEffect(() => {
    if (!open || source !== "PHONE" || !day || !partyOk) return;
    let cancelled = false;
    staffBookingApi.slots(day, party, seating || null).then(
      (r) => { if (!cancelled) setSlots(r.slots); },
      () => { if (!cancelled) setSlots([]); },
    );
    return () => { cancelled = true; };
  }, [open, source, day, party, partyOk, seating]);

  const reset = () => {
    setName(""); setPhone(""); setSlot(""); setGuests("2"); setSeating(""); setOccasion(""); setErrors({}); setSlots(null);
  };

  const save = async () => {
    const e: Errors = {};
    if (!name.trim()) e.guestName = "Please enter the guest's name";
    if (!phone.trim()) e.phone = "Please enter a mobile number";
    if (!partyOk) e.partySize = "At least 1 guest";
    if (source === "PHONE" && !slot) e.startsAt = "Choose a time slot";
    setErrors(e);
    if (Object.keys(e).length) { focusFirstProblem("dialog[open]"); return; }
    setSaving(true);
    try {
      const b = await staffBookingApi.create({
        source, guestName: name.trim(), phone: phone.trim(), startsAt: source === "PHONE" ? slot : null, partySize: party,
        seatingArea: seating || null, occasion: occasion || null, specialRequest: null,
      });
      reset();
      onSaved(b);
    } catch (err) {
      const a = err as ApiError;
      const next: Errors = Object.fromEntries((a.fields ?? []).map((f) => [f.field, f.message]));
      if (!a.fields?.length) next.form = a.message;
      setErrors(next);
      focusFirstProblem("dialog[open]");
    } finally {
      setSaving(false);
    }
  };

  const selectable = (slots ?? []).filter((s) => s.status !== "FULL");
  return (
    <Drawer open={open} onClose={onClose} title="New booking (walk-in / phone)"
      footer={
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" arrow onClick={onClose}>Cancel</Button>
          <Button className="flex-1" arrow loading={saving} onClick={save}>Save booking</Button>
        </div>
      }>
      <div className="flex flex-col gap-5">
        <RadioGroup legend="Booking type" name="booking-source" value={source} onChange={(v) => { setSource(v as "WALK_IN" | "PHONE"); setSlot(""); }}
          options={[
            { value: "WALK_IN", label: "Walk-in", description: "Seat the guests now" },
            { value: "PHONE", label: "Phone booking", description: "Reserve a listed time slot", disabled: dates.length === 0 },
          ]} />
        <Input label="Guest name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" maxLength={120} error={errors.guestName} required />
        <Input label="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} prefix="+91" inputMode="tel" placeholder="10-digit mobile number"
          maxLength={16} error={errors.phone} required />
        <Input label="Guests" type="number" min={1} value={guests} onChange={(e) => { setGuests(e.target.value); setSlot(""); }} error={errors.partySize}
          hint="Large groups get joined tables when they are free" required />
        <Select label="Seating" value={seating} onChange={(e) => { setSeating(e.target.value); setSlot(""); }} placeholder="No preference"
          options={seatingAreas.map((a) => ({ value: a, label: a }))} error={errors.seatingArea} optional />
        {source === "PHONE" ? (
          <>
            <Select label="Date" value={day} onChange={(e) => { setDate(e.target.value); setSlot(""); }}
              options={dates.map((d) => ({ value: d, label: formatDate(`${d}T12:00:00+05:30`, "medium") }))} required />
            <Select label="Time slot" value={slot} onChange={(e) => setSlot(e.target.value)} placeholder={slots === null ? "Loading…" : selectable.length ? "Choose a time" : "No free slots"}
              options={selectable.map((s) => ({ value: s.startsAt, label: `${formatTime(s.startsAt)} · ${s.options[0] ? describeSeating(s.options[0]) : ""}` }))}
              hint="Shows the tables that are free for this group" error={errors.startsAt} required />
          </>
        ) : null}
        <Select label="Occasion" value={occasion} onChange={(e) => setOccasion(e.target.value)} placeholder="None"
          options={OCCASIONS.map((o) => ({ value: o, label: o }))} optional />
        {errors.form ? <p role="alert" className="rounded-md bg-error-bg px-4 py-3 text-body-sm text-ink">{errors.form}</p> : null}
      </div>
    </Drawer>
  );
}
