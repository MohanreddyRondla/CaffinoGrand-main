import Link from "next/link";
import { OrderableFoodCard } from "@/components/cart/OrderableFoodCard";
import { FoodImage } from "@/components/food/FoodImage";
import { SectionHeader } from "@/components/layout/PageParts";
import { Carousel } from "@/components/ui/Carousel";
import { Reveal } from "@/components/ui/Reveal";
import { formatInr } from "@/lib/format";
import { isMrp, toPaise } from "@/lib/menu";
import { publicApi } from "@/lib/public-api";
import type { MenuCategory, MenuItemSummary } from "@/lib/types";

/*
 * Homepage food sections. Everything here comes from the published menu (dishes, their flags, prices and
 * photos, and the category names the restaurant uses). Nothing is hard-coded: a section appears only when the
 * menu has dishes for it, so a small or empty menu simply shows fewer sections. "Offers" are dishes the
 * restaurant has given a higher "was" price; no discount or coupon is invented.
 */

/** Section rhythm shared by every homepage section: 32px on phones, 64px from tablet up; 16 / 32px under the header. */
export const SECTION = "container-page flex flex-col gap-4 py-8 md:gap-8 md:py-16";
type Surface = "warm" | "cream";
const SURFACE: Record<Surface, string> = { warm: "bg-warm-white", cream: "bg-cream" };

/**
 * A row of product cards. The track is a grid with one fixed column width everywhere (220px on phones, 260px
 * from 640px) and stretched rows, so every card in a row has the same height. The arrows sit at half the
 * photo height (photo = column width × 3/4, plus the row's 12px top padding). The row is revealed as a whole;
 * cards further along are off screen sideways and must not wait for their own reveal.
 */
export function DishRow({ label, items }: { label: string; items: MenuItemSummary[] }) {
  return (
    <Reveal variant="fade">
      <Carousel label={label} arrowTop="calc(8px + 260px * 0.375)" trackClassName="grid grid-flow-col auto-cols-[220px] gap-4 py-2 sm:auto-cols-[260px] sm:gap-5">
        {items.map((item) => (
          <li key={item.id} className="flex snap-start">
            <OrderableFoodCard item={item} className="w-full" />
          </li>
        ))}
      </Carousel>
    </Reveal>
  );
}
/** Themed groups, matched against the restaurant's own category names (so they follow whatever it calls them). */
const COLLECTIONS: Array<{ key: string; eyebrow: string; title: string; text: string; match: RegExp }> = [
  { key: "pizza-burgers", title: "Pizza & Burgers", text: "Hot from the oven and straight off the grill.", match: /pizza|burger|sandwich/i, eyebrow: "Comfort food" },
  { key: "indian", title: "Indian Favourites", text: "Tandoor, curries, breads and biryani.", match: /indian|tandoor|biryani|curry|bread/i, eyebrow: "From our kitchen" },
  { key: "chinese", title: "Chinese & Fried Rice", text: "Fried rice, noodles and gravies from the wok.", match: /chinese|fried rice|noodle/i, eyebrow: "Hot off the wok" },
  { key: "breakfast", title: "Breakfast", text: "Eggs, toast and sandwiches to start the day.", match: /break ?fast/i, eyebrow: "Good morning" },
  { key: "beverages", title: "Coffee & Beverages", text: "Hot and iced coffee, hot chocolate and more.", match: /coffee|\btea\b|shake|juice|mocktail|beverage|drink|chocolate|matcha/i, eyebrow: "Sip and relax" },
  { key: "desserts", title: "Desserts & Sweets", text: "Something sweet to finish.", match: /dessert|sweet|ice cream|cake|pastry/i, eyebrow: "Sweet endings" },
  { key: "combos", title: "Combos", text: "Rice and gravy together in one order.", match: /combo|family|meal/i, eyebrow: "All in one" },
];

/** Bestsellers first, then featured, in menu order; unavailable dishes last. */
function ranked(items: MenuItemSummary[]): MenuItemSummary[] {
  const score = (i: MenuItemSummary) => (i.available ? 0 : 100) - (i.bestseller ? 2 : 0) - (i.featured ? 1 : 0) - (i.imageUrl ? 0.5 : 0);
  return items.map((item, index) => ({ item, index })).sort((a, b) => score(a.item) - score(b.item) || a.index - b.index).map((x) => x.item);
}

export function collectionsFor(categories: MenuCategory[], items: MenuItemSummary[]) {
  return COLLECTIONS.map((c) => {
    const cats = categories.filter((cat) => c.match.test(cat.name));
    const slugs = new Set(cats.map((cat) => cat.slug));
    return { ...c, categories: cats, items: ranked(items.filter((i) => slugs.has(i.categorySlug) && !isMrp(i.price))).slice(0, 8) };
  }).filter((c) => c.items.length >= 3);
}

/** "Bestsellers", "Today's offers", "New on the menu" and the themed collections. */
export async function MenuCollections() {
  const [cats, all] = await Promise.all([publicApi.categories(), publicApi.items()]);
  if (!cats.ok || !all.ok || all.data.length === 0) return null;
  const items = all.data;
  const listed = items.filter((i) => i.available);
  const bestsellers = listed.filter((i) => i.bestseller).slice(0, 10);
  const offers = listed.filter((i) => i.originalPrice && toPaise(i.originalPrice) > toPaise(i.price)).slice(0, 6);
  const fresh = listed.filter((i) => i.newArrival).slice(0, 8);
  const collections = collectionsFor(cats.data, items);

  // Backgrounds alternate from section to section between cream and the lighter warm white; no green bands.
  let n = 0;
  const next = (): Surface => (n++ % 2 === 0 ? "cream" : "warm");

  const bestSurface = bestsellers.length >= 3 ? next() : "warm";
  const offersSurface = offers.length > 0 ? next() : "warm";
  const freshSurface = fresh.length >= 3 ? next() : "warm";
  return (
    <>
      {bestsellers.length >= 3 ? (
        <section aria-labelledby="bestsellers" className={SURFACE[bestSurface]}>
          <div className={SECTION}>
            <SectionHeader id="bestsellers" eyebrow="Most ordered" title="Bestsellers" subtitle="The dishes our guests order most." actionLabel="See all" actionHref="/menu" />
            <DishRow label="Bestsellers" items={bestsellers} />
          </div>
        </section>
      ) : null}

      {offers.length > 0 ? (
        <section aria-labelledby="offers" className={SURFACE[offersSurface]}>
          <div className={SECTION}>
            <SectionHeader id="offers" eyebrow="Good value" title="Today's Offers" subtitle="Favourites at a lower price than usual." />
            <ul className="grid auto-rows-fr gap-3 md:grid-cols-2 md:gap-4 lg:grid-cols-3 max-md:[&>li:nth-child(n+5)]:hidden">
              {offers.map((o, i) => (
                <Reveal as="li" key={o.id} delay={Math.min(i, 5) * 70} className="flex">
                  <Link href={`/menu/item/${o.slug}`} className="group flex w-full items-center gap-4 rounded-2xl border border-line bg-white p-3 shadow-sm transition-[border-color,box-shadow,translate,scale] duration-300 ease-(--ease-smooth) hover:border-brand-gold/60 hover:shadow-md motion-safe:[@media(pointer:fine)]:hover:-translate-y-0.5 active:scale-[0.98]">
                    <FoodImage src={o.imageUrl} alt="" placeholder="" sizes="72px" zoom className="size-[72px] shrink-0 rounded-xl" />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-body font-semibold text-ink">{o.name}</span>
                      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="text-[18px] font-bold text-ink tabular-nums">{formatInr(o.price)}</span>
                        <s className="text-[13px] text-muted"><span className="sr-only">was </span>{formatInr(o.originalPrice)}</s>
                        <span className="rounded-full bg-success px-2 py-0.5 text-[12px] leading-4 font-bold whitespace-nowrap text-white">Save {formatInr(String((toPaise(o.originalPrice!) - toPaise(o.price)) / 100))}</span>
                      </span>
                    </span>
                  </Link>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {fresh.length >= 3 ? (
        <section aria-labelledby="new-dishes" className={SURFACE[freshSurface]}>
          <div className={SECTION}>
            <SectionHeader id="new-dishes" eyebrow="Just added" title="New on the Menu" subtitle="Recently added by our kitchen." actionLabel="See all" actionHref="/menu" />
            <DishRow label="New on the menu" items={fresh} />
          </div>
        </section>
      ) : null}

      {collections.map((c) => {
        const surface = next();
        const href = c.categories.length === 1 ? `/menu/${c.categories[0].slug}` : "/menu";
        return (
          <section key={c.key} aria-labelledby={`col-${c.key}`} className={SURFACE[surface]}>
            <div className={SECTION}>
              <SectionHeader id={`col-${c.key}`} eyebrow={c.eyebrow} title={c.title} subtitle={c.text} actionLabel="See all" actionHref={href}>
                {/* The restaurant's own categories in this group, as pill links to each one. */}
                {c.categories.length > 1 ? (
                  // Phones: one row that scrolls sideways (bleeding to the screen edges); wraps from 640px.
                  <ul className="carousel-track flex gap-2 max-sm:-mx-(--gutter) max-sm:overflow-x-auto max-sm:px-(--gutter) sm:flex-wrap">
                    {c.categories.map((cat) => (
                      <li key={cat.id} className="shrink-0">
                        <Link href={`/menu/${cat.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-brand-green/40 bg-white px-4 text-label font-semibold whitespace-nowrap text-brand-green transition-[color,background-color,border-color,scale] duration-200 hover:border-brand-green hover:bg-brand-green hover:text-white active:scale-95 active:bg-brand-green active:text-white">{cat.name}</Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </SectionHeader>
              <DishRow label={c.title} items={c.items} />
            </div>
          </section>
        );
      })}
    </>
  );
}
/** Hero photo: a featured dish that has a photo (the dish is named), otherwise the branded "coming soon" panel. */
export async function HeroDish({ className }: { className?: string }) {
  const res = await publicApi.items({ featured: true });
  const dish = res.ok ? res.data.find((i) => i.imageUrl && i.available) ?? null : null;
  if (!dish) {
    return <FoodImage alt="Caffino Grand signature dish" placeholder="Signature dish photo coming soon" brand="green" priority sizes="(min-width: 1280px) 600px, 100vw" className={className} />;
  }
  return (
    <Link href={`/menu/item/${dish.slug}`} aria-label={`${dish.name}: view dish`} className="group relative block h-full w-full">
      <FoodImage src={dish.imageUrl} alt={dish.name} priority zoom sizes="(min-width: 1280px) 600px, 100vw" className={className} />
      <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1.5 text-label font-semibold text-ink shadow-sm">{dish.name}</span>
    </Link>
  );
}
