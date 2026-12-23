import type { Metadata } from "next";
import { MenuPageLayout } from "@/components/menu/MenuPage";

export const metadata: Metadata = {
  title: "Menu",
  description: "Browse the Caffino Grand menu: starters, main course, biryani and more, for self pickup or drive-in pickup in Karimnagar.",
  alternates: { canonical: "/menu" },
};

export default function MenuRoute() {
  return <MenuPageLayout categorySlug={null} title="Our Menu" />;
}
