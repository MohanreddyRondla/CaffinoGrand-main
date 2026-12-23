import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MenuPageLayout, MenuPageSkeleton } from "@/components/menu/MenuPage";
import { publicApi } from "@/lib/public-api";

async function categoryName(slug: string): Promise<string> {
  const res = await publicApi.categories();
  return (res.ok && res.data.find((c) => c.slug === slug)?.name) || "Menu";
}

export async function generateMetadata({ params }: PageProps<"/menu/[category]">): Promise<Metadata> {
  const { category } = await params;
  const res = await publicApi.categories();
  // Unknown slug: 404 (a real 404 status for crawlers, which receive metadata before the body).
  if (res.ok && !res.data.some((c) => c.slug === category)) notFound();
  const name = await categoryName(category);
  return {
    title: `${name} – Menu`,
    description: `${name} at Caffino Grand, Karimnagar. Order for self pickup or drive-in pickup.`,
    alternates: { canonical: `/menu/${category}` },
  };
}

async function CategoryMenu({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  return <MenuPageLayout categorySlug={category} title={await categoryName(category)} />;
}

export default function CategoryRoute({ params }: PageProps<"/menu/[category]">) {
  return (
    <Suspense fallback={<MenuPageSkeleton />}>
      <CategoryMenu params={params} />
    </Suspense>
  );
}
