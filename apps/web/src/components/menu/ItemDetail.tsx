"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { DietMarker } from "@/components/food/DietMarker";
import { OrderableFoodCard } from "@/components/cart/OrderableFoodCard";
import { useAddToCart } from "@/components/cart/useAddToCart";
import { FoodImage } from "@/components/food/FoodImage";
import { QuantitySelector } from "@/components/food/QuantitySelector";
import { Breadcrumb } from "@/components/layout/PageParts";
import { Badge, CountBadge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ArrowLeftIcon, CartIcon, InfoIcon } from "@/components/ui/icons";
import { useCartCount } from "@/lib/cart";
import { cn } from "@/lib/cn";
import { formatInr } from "@/lib/format";
import { fromPaise, isMrp, priceText, unitPricePaise } from "@/lib/menu";
import type { MenuItemDetail, MenuOption } from "@/lib/types";

/**
 * Item detail (Item Detail – Desktop / Mobile): photo, category, name, description, price,
 * portion choice, add-ons, cooking instructions, quantity and total. "Add to Cart" adds the chosen
 * options to the cart (the server re-prices them at checkout); while online ordering is closed or the
 * dish is unavailable the button is disabled with an explanation.
 */
export function ItemDetail({ detail, orderingOpen }: { detail: MenuItemDetail; orderingOpen: boolean }) {
  const { item, portions, addOns, related } = detail;
  const firstPortion = portions.find((p) => p.isDefault && p.available) ?? portions.find((p) => p.available);
  const [portionId, setPortionId] = useState<string | undefined>(firstPortion?.id);
  const [addOnIds, setAddOnIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(1);
  const noteId = useId();
  const addToCart = useAddToCart();

  const portion = portions.find((p) => p.id === portionId);
  const chosenAddOns = addOns.filter((a) => addOnIds.includes(a.id));
  const unit = unitPricePaise(item.price, portion, chosenAddOns);
  const total = formatInr(fromPaise(unit * qty));
  const price = portion ? portion.price : item.price;
  const displayPrice = priceText(price);
  const mrp = isMrp(price);
  const cartCount = useCartCount();
  const canAdd = orderingOpen && item.available && !mrp && (portions.length === 0 || !!portion);
  const disabledReason = !item.available
    ? "This dish is currently unavailable."
    : mrp ? "Sold at MRP. Please ask for it at the counter; it cannot be ordered online."
    : "Online ordering is not open right now. Please check back soon.";

  const onAdd = () => {
    if (!canAdd) return;
    const added = addToCart({
      menuItemId: item.id,
      portionId: portion?.id ?? null,
      addOnIds: chosenAddOns.map((a) => a.id),
      quantity: qty,
      note: note.trim() || null,
      name: item.name,
      slug: item.slug,
      dietType: item.dietType,
      imageUrl: item.imageUrl,
      portionName: portion?.name ?? null,
      addOnNames: chosenAddOns.map((a) => a.name),
      unitPrice: fromPaise(unit),
    });
    if (added) setQty(1);
  };

  const toggleAddOn = (id: string) => setAddOnIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const options = (
    <>
      {portions.length > 0 ? (
        <fieldset className="flex flex-col gap-3 rounded-xl border border-line bg-white p-4 md:border-0 md:bg-transparent md:p-0">
          {/* float + full width keeps the legend inside the card instead of on the fieldset border */}
          <legend className="float-left mb-1 flex w-full items-baseline gap-2">
            <span className="text-label font-semibold text-ink">Choose portion</span>
            <span className="text-caption text-muted">Required</span>
          </legend>
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
            {portions.map((p) => (
              <PortionOption key={p.id} option={p} selected={p.id === portionId} onSelect={() => setPortionId(p.id)} name={`portion-${item.id}`} />
            ))}
          </div>
        </fieldset>
      ) : null}
      {addOns.length > 0 ? (
        <fieldset className="flex flex-col gap-2 rounded-xl border border-line bg-white p-4 md:border-0 md:bg-transparent md:p-0">
          <legend className="float-left mb-1 flex w-full items-baseline gap-2">
            <span className="text-label font-semibold text-ink">Add-ons</span>
            <span className="text-caption text-muted">Optional</span>
          </legend>
          {addOns.map((a) => (
            <label
              key={a.id}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 md:rounded-md md:border md:border-line md:bg-white md:px-4",
                !a.available && "cursor-not-allowed opacity-50",
              )}
            >
              <input type="checkbox" checked={addOnIds.includes(a.id)} disabled={!a.available} onChange={() => toggleAddOn(a.id)} className="size-5 accent-brand-green" />
              <span className="flex-1 text-body text-ink">{a.name}{!a.available ? " (unavailable)" : ""}</span>
              <span className="text-body-sm text-ink-soft">+ {formatInr(a.price)}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-white p-4 md:border-0 md:bg-transparent md:p-0">
        <label htmlFor={noteId} className="flex items-baseline gap-2">
          <span className="text-label font-semibold text-ink">Cooking instructions</span>
          <span className="text-caption text-muted">Optional</span>
        </label>
        <input
          id={noteId}
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. less spicy, no onion"
          className="h-12 rounded-md border border-line bg-white px-4 text-body text-ink outline-none placeholder:text-muted focus:border-brand-green focus:ring-1 focus:ring-inset focus:ring-brand-green"
        />
      </div>
    </>
  );

  return (
    <>
      {/* Mobile photo with back / cart buttons (Item Detail – Mobile) */}
      <div className="relative md:hidden">
        <FoodImage src={item.imageUrl} alt={item.name} placeholder="Dish photo coming soon" priority sizes="100vw" muted={!item.available} className="h-[280px] w-full" />
        <Link href={`/menu/${item.categorySlug}`} aria-label={`Back to ${item.categoryName}`} className="absolute top-4 left-4 inline-flex size-11 items-center justify-center rounded-full bg-white text-ink shadow-sm">
          <ArrowLeftIcon size={22} />
        </Link>
        <Link href="/cart" aria-label={`Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`} className="absolute top-4 right-4 inline-flex size-11 items-center justify-center rounded-full bg-white text-ink shadow-sm">
          <CartIcon size={22} />
          <CountBadge count={cartCount} label="items" className="absolute -top-1 -right-1" />
        </Link>
      </div>

      <div className="container-page flex flex-col gap-6 pt-4 pb-32 md:gap-8 md:pt-8 md:pb-16 lg:pt-10">
        <Breadcrumb
          className="hidden md:block"
          items={[{ label: "Home", href: "/" }, { label: "Menu", href: "/menu" }, { label: item.categoryName, href: `/menu/${item.categorySlug}` }, { label: item.name }]}
        />
        <div className="grid gap-6 md:gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[560px_minmax(0,1fr)] xl:gap-14">
          <FoodImage src={item.imageUrl} alt={item.name} placeholder="Dish photo coming soon" priority sizes="(min-width: 1280px) 560px, (min-width: 1024px) 50vw, 100vw" muted={!item.available} className="hidden h-[440px] w-full rounded-2xl shadow-md md:block" />
          <div className="flex flex-col gap-4 md:gap-5">
            <div className="flex items-center gap-2">
              <DietMarker type={item.dietType} />
              <Link href={`/menu/${item.categorySlug}`}><Badge tone="green">{item.categoryName}</Badge></Link>
              {!item.available ? <Badge tone="neutral">Currently unavailable</Badge> : null}
              {item.bestseller ? <span className="rounded-full bg-brand-gold px-2.5 py-1 text-caption leading-none font-semibold text-ink">Bestseller</span> : null}
              {item.newArrival ? <span className="rounded-full bg-brand-green px-2.5 py-1 text-caption leading-none font-semibold text-white">New</span> : null}
            </div>
            <h1 className="font-display text-h2 font-bold text-ink lg:text-h1 lg:tracking-[-0.25px]">{item.name}</h1>
            {detail.longDescription || item.description ? <p className="text-body text-ink-soft whitespace-pre-line">{detail.longDescription ?? item.description}</p> : null}
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className="money text-price-lg text-brand-green lining-nums md:text-h2">{displayPrice}</span>
              {/* The "was" price belongs to the base price, so it is shown only while no dearer portion is chosen. */}
              {item.originalPrice && (!portion || portion.price === item.price) ? (
                <s className="text-body text-muted"><span className="sr-only">was </span>{formatInr(item.originalPrice)}</s>
              ) : null}
            </p>
            {detail.dietaryInfo ? (
              <p className="flex items-start gap-2 text-body-sm text-ink-soft"><InfoIcon size={16} className="mt-0.5 shrink-0 text-brand-green" />{detail.dietaryInfo}</p>
            ) : null}
            {detail.prepTimeMinutes ? <p className="text-caption text-muted">Usually ready in about {detail.prepTimeMinutes} minutes.</p> : null}
            <hr className="hidden border-line md:block" />
            {options}

            {/* Desktop quantity + Add to Cart */}
            <div className="hidden items-center gap-4 md:flex">
              <QuantitySelector value={qty} onChange={setQty} max={20} />
              <Button className="flex-1" arrow disabled={!canAdd} onClick={onAdd} aria-describedby={!canAdd ? "add-disabled" : undefined}>
                {mrp ? "Not available online" : `Add to Cart · ${total}`}
              </Button>
            </div>
            {!canAdd ? <p id="add-disabled" className="hidden text-body-sm text-ink-soft md:block">{disabledReason}</p> : null}
            <p className="flex items-start gap-3 rounded-md bg-brand-green-soft px-4 py-3 text-body-sm text-ink">
              <InfoIcon size={18} className="mt-0.5 shrink-0 text-brand-green" />
              Available for Self Pickup and Drive-in Pickup. Delivery coming soon.
            </p>
          </div>
        </div>

        {related.length > 0 ? (
          <section aria-labelledby="related" className="flex flex-col gap-6 pt-6 md:pt-10">
            <div className="flex items-center justify-between gap-4">
              <h2 id="related" className="font-display text-h3 font-bold text-ink md:text-h2">You may also like</h2>
              <div className="hidden md:block"><ButtonLink href="/menu" variant="outline" size="sm" arrow>View full menu</ButtonLink></div>
            </div>
            <div className="grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
              {related.map((r) => <OrderableFoodCard key={r.id} item={r} />)}
            </div>
          </section>
        ) : null}
      </div>

      {/* Mobile sticky bar (Item Detail – Mobile) */}
      {/* While the dish cannot be added (ordering closed, unavailable, no portion chosen) the bar says why
          instead of offering an active stepper next to a disabled button. */}
      <div data-sticky-actions className="fixed inset-x-0 bottom-0 z-(--z-sticky) flex items-center gap-3 bg-white px-4 pt-3 pb-safe-bar shadow-md md:hidden">
        {canAdd ? (
          <>
            <QuantitySelector value={qty} onChange={setQty} max={20} />
            <Button className="flex-1" arrow onClick={onAdd}>{`Add · ${total}`}</Button>
          </>
        ) : (
          <p className="flex min-h-12 flex-1 items-center gap-2.5 text-body-sm text-ink">
            <InfoIcon size={18} className="shrink-0 text-brand-green" />
            {disabledReason}
          </p>
        )}
      </div>
    </>
  );
}

function PortionOption({ option, selected, onSelect, name }: { option: MenuOption; selected: boolean; onSelect: () => void; name: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-3 md:h-[38px] md:rounded-full md:border md:px-4",
        selected ? "md:border-brand-green md:bg-brand-green md:text-white" : "md:border-line md:bg-white",
        !option.available && "cursor-not-allowed opacity-50",
      )}
    >
      <input type="radio" name={name} checked={selected} disabled={!option.available} onChange={onSelect} className="size-5 accent-brand-green md:sr-only" />
      <span className="flex-1 text-body md:flex-none md:text-label md:font-semibold">{option.name}</span>
      <span className={cn("text-body-sm md:text-label md:font-semibold", selected ? "md:text-white" : "text-ink-soft")}>
        <span className="hidden md:inline">· </span>{formatInr(option.price)}
      </span>
    </label>
  );
}
