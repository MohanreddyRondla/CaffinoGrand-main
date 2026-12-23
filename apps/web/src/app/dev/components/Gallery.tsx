"use client";

import { useState, type ReactNode } from "react";
import { BookingStatus } from "@/components/booking/BookingStatus";
import { DatePicker, todayInIndia } from "@/components/booking/DatePicker";
import { GuestSelector } from "@/components/booking/GuestSelector";
import { TimeSlotPicker, type TimeSlot } from "@/components/booking/TimeSlotPicker";
import { CategoryCard } from "@/components/food/CategoryCard";
import { DietMarker } from "@/components/food/DietMarker";
import { FoodCard, FoodCardSkeleton, type FoodCardItem } from "@/components/food/FoodCard";
import { PriceDisplay } from "@/components/food/PriceDisplay";
import { QuantitySelector } from "@/components/food/QuantitySelector";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { Breadcrumb, PageHeader, SectionHeading } from "@/components/layout/PageParts";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Checkbox, Chip, RadioGroup, Toggle } from "@/components/ui/Choice";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { EmptyState, Skeleton, Tooltip } from "@/components/ui/Feedback";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { CartIcon, HeartIcon, ImageIcon, SearchIcon } from "@/components/ui/icons";
import { Drawer, Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { LoadingOverlay, Spinner } from "@/components/ui/Spinner";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { ORDER_STATUS, PARTY_HALL_STATUS, TABLE_BOOKING_STATUS } from "@/lib/status";

const ITEMS: FoodCardItem[] = [
  { id: "1", name: "[Item name 1]", description: "[Short description of the dish – to be supplied]", price: null, dietType: "VEG", available: true },
  { id: "2", name: "[Item name 2]", description: "[Short description of the dish – to be supplied]", price: null, dietType: "NON_VEG", available: true },
  { id: "3", name: "[Item name 3]", description: "[Short description of the dish – to be supplied]", price: null, dietType: "VEG", available: false },
];

const SLOTS: TimeSlot[] = [
  { value: "1", label: "[Slot 1]", status: "BOOKED" },
  { value: "2", label: "[Slot 2]", status: "AVAILABLE" },
  { value: "3", label: "[Slot 3]", status: "AVAILABLE" },
  { value: "4", label: "[Slot 4]", status: "AVAILABLE" },
  { value: "5", label: "[Slot 5]", status: "NEEDS_APPROVAL" },
  { value: "6", label: "[Slot 6]", status: "FULL" },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex flex-col gap-4 border-t border-line pt-8">
      <h2 id={`${id}-title`} className="font-display text-h3 font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

/** Developer gallery: every reusable component and its designed states, for review and tests. */
export default function ComponentGalleryPage() {
  const toast = useToast();
  const [chip, setChip] = useState("all");
  const [pickup, setPickup] = useState<string | null>("self");
  const [toggle, setToggle] = useState(true);
  const [check, setCheck] = useState(true);
  const [qty, setQty] = useState(1);
  const [guests, setGuests] = useState(2);
  const [slot, setSlot] = useState<string | null>("3");
  const [{ today, dates }] = useState(() => {
    const now = Date.now();
    return {
      today: todayInIndia(new Date(now)),
      dates: Array.from({ length: 7 }, (_, i) => ({
        value: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(now + i * 86_400_000)),
        disabled: i === 5,
        disabledReason: "Closed",
      })),
    };
  });
  const [date, setDate] = useState<string | null>(dates[0].value);
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const [page, setPage] = useState(4);
  const [note, setNote] = useState("");

  return (
    <CustomerShell>
      <PageHeader title="Component library" subtitle="Reusable Caffino Grand components and their designed states (developer preview)." breadcrumb={[{ label: "Home", href: "/" }, { label: "Components" }]} />
      <div className="container-page flex flex-col gap-10 py-10">
        <Section id="buttons" title="Buttons">
          <Row>
            <Button arrow>Order Food</Button>
            <Button variant="secondary" arrow>Book a Table</Button>
            <Button variant="outline" arrow>View details</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Reject order</Button>
            <Button loading>Saving</Button>
            <Button disabled arrow>Unavailable</Button>
          </Row>
          <Row>
            <Button size="sm" iconRight={<CartIcon size={16} />}>Add to Cart</Button>
            <Button size="sm" variant="outline" arrow>Add</Button>
            <Button size="sm" variant="secondary">Mark ready</Button>
            <Button size="sm" disabled>Unavailable</Button>
            <IconButton label="Save to favourites" className="border border-line bg-white"><HeartIcon size={16} /></IconButton>
          </Row>
          <div className="flex flex-wrap gap-3 rounded-xl bg-brand-green-deep p-6">
            <Button arrow>Order Food</Button>
            <Button variant="outline-light" arrow>Book a Table</Button>
            <Button variant="outline-light" arrow>Book Party Hall</Button>
          </div>
        </Section>

        <Section id="fields" title="Form fields">
          <div className="grid gap-5 md:grid-cols-2">
            <Input label="Full name" placeholder="Your name" hint="As it should appear on the booking" required />
            <Input label="Mobile number" prefix="+91" placeholder="10-digit mobile number" inputMode="numeric" hint="Confirmation via SMS / WhatsApp" required />
            <Input label="Vehicle number" placeholder="e.g. TS 02 AB 1234" error="Enter the vehicle number so our staff can find your car." defaultValue="TS02" />
            <Input label="Coupon code" placeholder="Not available" disabled />
            <Select label="Occasion" optional placeholder="Select (optional)" options={[{ value: "birthday", label: "Birthday" }, { value: "anniversary", label: "Anniversary" }, { value: "business", label: "Business" }]} />
            <Textarea label="Note for the kitchen" optional placeholder="e.g. less spicy, no onion" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Row>
            <Checkbox label="Send me order updates on WhatsApp" checked={check} onChange={(e) => setCheck(e.target.checked)} />
            <div className="w-72"><Toggle label="Accepting orders" description="Turn off to pause ordering" checked={toggle} onChange={setToggle} /></div>
          </Row>
          <RadioGroup
            legend="How will you collect?"
            name="pickup"
            variant="card"
            value={pickup}
            onChange={setPickup}
            options={[
              { value: "self", label: "Self pickup", description: "At the counter" },
              { value: "drive", label: "Drive-in pickup", description: "Brought to your car" },
              { value: "delivery", label: "Delivery", description: "Coming soon", disabled: true },
            ]}
          />
        </Section>

        <Section id="chips-badges" title="Chips, badges and status">
          <Row>
            {["all", "veg", "nonveg", "now"].map((v, i) => (
              <Chip key={v} selected={chip === v} onClick={() => setChip(v)}>{["All", "Veg only", "Non-veg", "Available now"][i]}</Chip>
            ))}
          </Row>
          <Row>
            <Badge tone="success">Accepting orders</Badge><Badge tone="warning">New</Badge><Badge tone="info">Preparing</Badge>
            <Badge tone="error">Rejected</Badge><Badge tone="neutral">Self pickup</Badge><Badge tone="gold">Drive-in</Badge>
          </Row>
          <Row>{Object.keys(ORDER_STATUS).map((s) => <StatusBadge key={s} kind="order" status={s} />)}</Row>
          <Row>{Object.keys(TABLE_BOOKING_STATUS).map((s) => <StatusBadge key={s} kind="tableBooking" status={s} />)}</Row>
          <Row>{Object.keys(PARTY_HALL_STATUS).map((s) => <StatusBadge key={s} kind="partyHall" status={s} />)}</Row>
          <Row>
            <DietMarker type="VEG" /> Veg <DietMarker type="NON_VEG" /> Non-veg <DietMarker type="EGG" /> Egg
            <PriceDisplay amount="1250.5" /> <PriceDisplay amount={null} /> <PriceDisplay amount="499" strikeAmount="599" size="sm" />
          </Row>
        </Section>

        <Section id="food" title="Food">
          <SectionHeading title="Our Special Picks" subtitle="Chef recommendations – items and prices to be supplied." />
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {ITEMS.map((item) => <FoodCard key={item.id} item={item} onAddToCart={() => toast.show("Added to cart")} onToggleFavourite={() => {}} />)}
            <FoodCardSkeleton />
          </div>
          <div className="grid max-w-md gap-3">
            {ITEMS.map((item) => <FoodCard key={item.id} item={item} layout="row" onAddToCart={() => {}} />)}
          </div>
          <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2">
            {["Starters", "Main Course", "Biryani", "Chinese", "Tandoor", "Beverages", "Desserts"].map((c, i) => (
              <CategoryCard key={c} name={c} href={`/menu?category=${encodeURIComponent(c)}`} selected={i === 0} />
            ))}
          </div>
          <Row>
            <QuantitySelector value={qty} onChange={setQty} />
            <QuantitySelector value={qty} onChange={setQty} size="sm" label="Quantity (small)" />
          </Row>
        </Section>

        <Section id="booking" title="Booking">
          <DatePicker dates={dates} value={date} onChange={setDate} today={today} />
          <TimeSlotPicker slots={SLOTS} value={slot} onChange={setSlot} />
          <GuestSelector value={guests} onChange={setGuests} max={10} hint="For groups above [n], use Party Hall." />
          <div className="grid gap-4 md:grid-cols-3">
            <BookingStatus status="PENDING_APPROVAL" />
            <BookingStatus status="CONFIRMED" />
            <BookingStatus status="DECLINED" />
          </div>
        </Section>

        <Section id="overlays" title="Dialogs, drawers, toasts and menus">
          <Row>
            <Button variant="outline" onClick={() => setModal(true)}>Open modal</Button>
            <Button variant="outline" onClick={() => setConfirm(true)}>Confirm (danger)</Button>
            <Button variant="outline" onClick={() => setDrawer(true)}>Open drawer</Button>
            <Button variant="outline" onClick={() => toast.show("Coupon applied.")}>Success toast</Button>
            <Button variant="outline" onClick={() => toast.show("Could not apply the coupon.", "error")}>Error toast</Button>
            <Button variant="outline" onClick={() => toast.show("Opens WhatsApp in a new tab.", "info")}>Info toast</Button>
            <Button variant="outline" onClick={() => { setOverlay(true); window.setTimeout(() => setOverlay(false), 1500); }}>Loading overlay</Button>
            <Dropdown
              label="More actions"
              triggerClassName="inline-flex h-12 items-center rounded-md border-[1.5px] border-brand-green px-6 font-semibold text-brand-green"
              trigger="More ▾"
              items={[
                { key: "a", label: "Call customer", onSelect: () => toast.show("Opens your phone dialer to call the customer.", "info") },
                { key: "b", label: "WhatsApp customer", onSelect: () => toast.show("Opens a WhatsApp chat with the customer.", "info") },
                { key: "c", label: "Reject order", tone: "danger", onSelect: () => setConfirm(true) },
              ]}
            />
            <Tooltip text="Shown on hover and keyboard focus"><Button variant="ghost">Tooltip</Button></Tooltip>
          </Row>
          <Modal open={modal} onClose={() => setModal(false)} title="Booking policy" description="How long the table is held and how to cancel." footer={<Button onClick={() => setModal(false)}>Got it</Button>}>
            <p className="text-body-sm text-ink-soft">[Booking policy – to be supplied by Caffino Grand]</p>
          </Modal>
          <ConfirmDialog open={confirm} tone="danger" title="Reject this order?" description="The customer is notified. Online payments are refunded automatically." confirmLabel="Reject order" onConfirm={() => { setConfirm(false); toast.show("Order rejected – customer notified.", "error"); }} onCancel={() => setConfirm(false)} />
          <Drawer open={drawer} onClose={() => setDrawer(false)} title="Add menu item" footer={<><Button variant="outline" fullWidth onClick={() => setDrawer(false)}>Cancel</Button><Button fullWidth onClick={() => { setDrawer(false); toast.show("Item saved – it now appears on the menu."); }}>Save item</Button></>}>
            <div className="flex flex-col gap-4 pt-4">
              <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-md bg-brand-green-soft text-caption text-brand-green"><ImageIcon size={28} />[Upload dish photo]</div>
              <Input label="Item name" placeholder="e.g. [Dish name]" hint="Shown on the menu" required />
              <Select label="Category" placeholder="Select category" options={[{ value: "starters", label: "Starters" }]} required />
              <Input label="Price (₹)" prefix="₹" placeholder="[Price]" inputMode="decimal" required />
            </div>
          </Drawer>
          <LoadingOverlay show={overlay} label="Placing your order…" />
        </Section>

        <Section id="feedback" title="Loading and empty states">
          <Row><Spinner size={24} label="Loading" className="text-brand-green" /><Skeleton className="h-6 w-48" /><Skeleton className="h-6 w-24" /></Row>
          <EmptyState icon={<SearchIcon />} title="No dishes match your filters" description="Try another category or clear the filters." action={<Button variant="outline" onClick={() => setChip("all")}>Clear filters</Button>} />
          <Pagination page={page} totalPages={12} onPageChange={setPage} totalItems={232} pageSize={20} />
          <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Menu", href: "/menu" }, { label: "Cart" }]} />
        </Section>
      </div>
    </CustomerShell>
  );
}
