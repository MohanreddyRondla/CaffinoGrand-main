import Link from "next/link";
import { cn } from "@/lib/cn";
import { FoodImage } from "./FoodImage";

/**
 * Category tile (Home → "Explore Our Menu"): a 96px rounded photo with the name below (two lines at most).
 * Hover: the photo grows slightly, gains a gold ring, and the name turns green. The whole tile is one link.
 */
export function CategoryCard({ name, href, imageUrl, selected, className }: {
  name: string; href: string; imageUrl?: string | null; selected?: boolean; className?: string;
}) {
  return (
    <Link
      href={href}
      aria-current={selected ? "page" : undefined}
      className={cn(
        // A press (touch) gives the same response as a hover: the tile dips and the photo gains its gold ring.
        "group flex w-full flex-col items-center gap-2.5 rounded-xl p-1 text-center transition-[scale] duration-150 ease-(--ease-smooth) active:scale-95",
        className,
      )}
    >
      <FoodImage src={imageUrl} alt="" placeholder="" sizes="96px" zoom
        className={cn("size-24 rounded-2xl shadow-sm ring-2 ring-offset-2 ring-offset-transparent transition-shadow duration-200 group-hover:shadow-md group-hover:ring-brand-gold group-active:ring-brand-gold", selected ? "ring-brand-green" : "ring-transparent")} />
      <span className="line-clamp-2 min-h-[2.5em] text-label leading-[1.25] font-semibold text-ink transition-colors duration-200 group-hover:text-brand-green group-active:text-brand-green">{name}</span>
    </Link>
  );
}
