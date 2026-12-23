import Link from "next/link";
import { cn } from "@/lib/cn";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CheckIcon, ChevronRightIcon, HeartIcon, PlusIcon, StarIcon } from "@/components/ui/icons";
import { formatInr } from "@/lib/format";
import { DietMarker, type DietType } from "./DietMarker";
import { FoodImage } from "./FoodImage";
import { PriceDisplay } from "./PriceDisplay";
import { QuantitySelector } from "./QuantitySelector";

export type FoodCardItem = {
  id: string;
  name: string;
  description?: string | null;
  /** Decimal string from the API, e.g. "249.00". Null while not priced. */
  price: string | null;
  dietType: DietType;
  imageUrl?: string | null;
  /** Earlier price (decimal string), shown struck through beside the price. */
  originalPrice?: string | null;
  bestseller?: boolean;
  newArrival?: boolean;
  available: boolean;
  href?: string;
};

/**
 * Badges: Bestseller (gold), New (green), Offer (red, when the dish has a higher "was" price). Text pills with a
 * small icon, so they never rely on colour alone.
 */
function Flags({ item, offer = false, className }: { item: FoodCardItem; offer?: boolean; className?: string }) {
  if (!item.bestseller && !item.newArrival && !offer) return null;
  const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] leading-none font-bold shadow-sm";
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {item.bestseller ? <span className={cn(pill, "bg-brand-gold text-ink")}><StarIcon size={11} fill="currentColor" />Bestseller</span> : null}
      {item.newArrival ? <span className={cn(pill, "bg-brand-green text-white")}><PlusIcon size={11} />New</span> : null}
      {offer ? <span className={cn(pill, "bg-error text-white")}>Offer</span> : null}
    </span>
  );
}
type Props = {
  item: FoodCardItem;
  /** "grid" = Food card (menu grid, Special Picks). "row" = Food row (Menu – Mobile list). */
  layout?: "grid" | "row";
  onAddToCart?: (item: FoodCardItem) => void;
  adding?: boolean;
  /** Briefly true after a successful add: the button shows "Added" with a tick. */
  added?: boolean;
  /** How many of this dish are in the cart. With `onQuantityChange`, a count above zero shows − n + instead of Add. */
  quantity?: number;
  /** Receives the new quantity; 0 means "remove from the cart". */
  onQuantityChange?: (quantity: number) => void;
  onToggleFavourite?: (item: FoodCardItem) => void;
  favourite?: boolean;
  /** Link action instead of Add to Cart (e.g. "View details" before online ordering opens). */
  /** `name` is the start of the accessible name when it is longer than the visible label (it must contain it). */
  cta?: { label: string; href: string; name?: string };
  className?: string;
};

const UNAVAILABLE_COPY = "Currently unavailable – availability is managed by the restaurant.";

/**
 * Food card (03 Molecules → Food card / Food row).
 * Grid: radius 16, shadow sm, 176px photo, body padding 16 / gap 8, name Inter 22/600, price 20/700,
 * small gold "Add to Cart". Unavailable: photo at 50%, design copy, disabled "Unavailable".
 * Row: radius 12, padding 12, 96px photo, name 16/600, two-line description, outline "Add".
 * Both: a dish already in the cart shows its quantity control in place of the Add button, and an
 * unavailable dish is labelled in text (badge / line), never by the faded photo alone.
 */
export function FoodCard({ item, layout = "grid", onAddToCart, adding, added, quantity = 0, onQuantityChange, onToggleFavourite, favourite, cta, className }: Props) {
  const unavailable = !item.available;
  const stepper = (size: "sm" | "lg") =>
    onQuantityChange && quantity > 0 && !unavailable ? (
      <span className="animate-pop-in relative z-[1] inline-flex">
        <QuantitySelector value={quantity} min={0} onChange={onQuantityChange} label={`Quantity of ${item.name}`} size={size} />
      </span>
    ) : null;
  const canAdd = !!onAddToCart && !unavailable && item.price !== null;
  const title = item.href ? (
    <Link href={item.href} className="after:absolute after:inset-0 hover:text-brand-green focus-visible:outline-none">
      {item.name}
    </Link>
  ) : item.name;

  if (layout === "row") {
    return (
      <article className={cn("group relative flex items-stretch gap-3 rounded-xl border border-line bg-white p-3 shadow-sm transition-shadow hover:shadow-md", className)}>
        <FoodImage src={item.imageUrl} alt={item.name} muted={unavailable} placeholder="" sizes="96px" zoom className="size-24 shrink-0 self-center rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Flags item={item} className="[&>span]:px-2 [&>span]:py-0.5" />
          <h3 className="flex items-start gap-1.5 text-body leading-[1.25] font-semibold text-ink">
            <DietMarker type={item.dietType} size={14} className="mt-[3px]" />
            <span className="min-w-0 break-words">{title}</span>
          </h3>
          {unavailable
            ? <p className="text-caption font-semibold text-ink-soft">Currently unavailable</p>
            : item.description ? <p className="line-clamp-2 text-caption text-muted">{item.description}</p> : null}
          {/* Wraps on very narrow cards (320px phones): the button drops below the price instead of pushing the card wider. */}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pt-1">
            <PriceDisplay amount={item.price} strikeAmount={item.originalPrice} />
            {stepper("sm") ?? (onAddToCart ? (
              <Button
                size="sm"
                variant="outline"
                arrow
                onClick={() => onAddToCart(item)}
                disabled={!canAdd}
                loading={adding}
                aria-label={`${unavailable ? "Unavailable" : added ? "Added" : "Add"}: ${item.name}`}
                className="relative z-[1] min-w-[83px] enabled:active:scale-[0.97]"
              >
                {unavailable ? "Unavailable" : added ? "Added" : "Add"}
              </Button>
            ) : cta ? (
              <ButtonLink href={cta.href} size="sm" variant="outline" arrow aria-label={`${cta.name ?? cta.label}: ${item.name}`} className="relative z-[1] min-w-[83px] active:scale-[0.97]">
                {cta.label}
              </ButtonLink>
            ) : null)}
          </div>
        </div>
      </article>
    );
  }

  // Product card: the same structure in every row and grid, so footers line up across a row.
  //   photo 4:3 (never shrinks) · body 16px / gap 8px · title and description each hold two lines ·
  //   footer pinned to the bottom: price block (fixed height, room for price + "was" + "Save") | 112×40 action.
  const saving = item.price && item.originalPrice && Number(item.originalPrice) > Number(item.price)
    ? formatInr(String(Number(item.originalPrice) - Number(item.price))) : null;
  const action = "relative z-[1] h-10! min-h-0! w-28 shrink-0 gap-1! rounded-xl px-2! transition-[background-color,box-shadow,translate,scale] duration-200 ease-(--ease-smooth) active:scale-[0.97] active:duration-[120ms]";
  return (
    <article className={cn("product-card group relative flex h-full flex-col rounded-2xl border border-line bg-white shadow-sm", className)}>
      <div className="relative aspect-[4/3] shrink-0 overflow-hidden rounded-t-[15px]">
        <FoodImage
          src={item.imageUrl}
          alt={item.name}
          muted={unavailable}
          placeholder="Food photo"
          zoom
          className="h-full w-full"
        />
        {/* A soft shade rises from the bottom of the photo on hover. */}
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/25 to-transparent opacity-0 transition-opacity duration-300 ease-(--ease-smooth) [@media(pointer:fine)]:group-hover:opacity-100" />
        {unavailable ? (
          <span className="absolute top-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-caption font-semibold text-ink shadow-sm">Unavailable</span>
        ) : <Flags item={item} offer={!!saving} className="absolute top-3 left-3" />}
        {onToggleFavourite ? (
          <button
            type="button"
            aria-pressed={!!favourite}
            aria-label={favourite ? `Remove ${item.name} from favourites` : `Save ${item.name} to favourites`}
            onClick={() => onToggleFavourite(item)}
            className="absolute top-[11px] right-[13px] z-[1] inline-flex size-9 items-center justify-center rounded-full bg-white text-ink shadow-sm hover:text-nonveg"
          >
            <HeartIcon size={16} fill={favourite ? "currentColor" : "none"} />
          </button>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3.5 sm:p-4">
        <h3 className="flex items-start gap-2 text-[16px] leading-[1.3] font-semibold text-ink sm:text-[17px]">
          <DietMarker type={item.dietType} className="mt-[3px]" />
          <span className="line-clamp-1 min-w-0 sm:line-clamp-2 sm:min-h-[2.6em]">{title}</span>
        </h3>
        {/* Phones: no description on the card (it is on the dish page), so two rows of cards fit where one did. */}
        <p className="line-clamp-2 min-h-10 text-[13px] leading-5 text-ink-soft max-sm:hidden">{unavailable ? UNAVAILABLE_COPY : item.description ?? ""}</p>
        <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 border-t border-line pt-2.5">
          {/* Fixed height (price, then "was" and "Save", which may wrap on a narrow card): the same with or without a discount. */}
          <span className="flex h-11 flex-col justify-end">
            <PriceDisplay amount={item.price} className="text-[18px] leading-6" />
            {saving && !unavailable ? (
              <span className="flex items-baseline gap-x-1.5 text-[13px] leading-5 whitespace-nowrap">
                {/* On the narrow (220px) phone card there is room for one of the two: the saving stays, the "was" price shows from 640px. */}
                <s className="text-muted tabular-nums max-sm:hidden"><span className="sr-only">was </span>{formatInr(item.originalPrice)}</s>
                <span className="font-semibold text-success-ink">Save {saving}</span>
              </span>
            ) : null}
          </span>
          {onQuantityChange && quantity > 0 && !unavailable ? (
            // Same 112×40 box as the button, so nothing moves when it appears; it fades in at 95% (no width change).
            <span className="animate-pop-in relative z-[1] inline-flex w-28">
              <QuantitySelector value={quantity} min={0} onChange={onQuantityChange} label={`Quantity of ${item.name}`} size="lg" className="h-10 w-full" />
            </span>
          ) : onAddToCart ? (
            <Button
              size="sm"
              onClick={() => onAddToCart(item)}
              disabled={!canAdd}
              loading={adding}
              iconLeft={unavailable ? undefined : added ? <CheckIcon size={16} /> : <PlusIcon size={16} />}
              aria-label={`${unavailable ? "Unavailable" : added ? "Added" : "Add to Cart"}: ${item.name}`}
              className={cn(action, "enabled:hover:-translate-y-px enabled:hover:shadow-gold")}
            >
              {unavailable ? "Unavailable" : added ? "Added" : "Add"}
            </Button>
          ) : cta ? (
            <ButtonLink href={cta.href} size="sm" variant="outline" iconRight={<ChevronRightIcon size={16} className="shrink-0 transition-transform duration-200 ease-(--ease-smooth) group-hover/btn:translate-x-[3px]" />} aria-label={`${cta.name ?? cta.label}: ${item.name}`} className={cn(action, "group/btn hover:-translate-y-px")}>
              {cta.label}
            </ButtonLink>
          ) : null}
        </div>
      </div>
    </article>
  );
}/** Loading placeholder with the same footprint as a grid FoodCard. */
export function FoodCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
      <div className="aspect-[4/3] w-full animate-pulse bg-cream" />
      <div className="flex flex-col gap-3 p-4">
        <div className="h-6 w-2/3 animate-pulse rounded bg-cream" />
        <div className="h-4 w-full animate-pulse rounded bg-cream" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-cream" />
        <div className="mt-2 flex justify-between"><div className="h-6 w-16 animate-pulse rounded bg-cream" /><div className="h-btn-sm w-[130px] animate-pulse rounded-md bg-cream" /></div>
      </div>
    </div>
  );
}
