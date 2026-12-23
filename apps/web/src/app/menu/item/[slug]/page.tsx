import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { ItemDetail } from "@/components/menu/ItemDetail";
import { EmptyState } from "@/components/ui/Feedback";
import { AlertIcon } from "@/components/ui/icons";
import { priceText } from "@/lib/menu";
import { publicApi } from "@/lib/public-api";
import { ONLINE_ORDERING_AVAILABLE } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/menu/item/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const res = await publicApi.item(slug);
  if (!res.ok && res.status === 404) notFound();
  if (!res.ok) return { title: "Menu", robots: { index: false } };
  const { item } = res.data;
  const description = item.description ?? `${item.name} from the ${item.categoryName} menu at Caffino Grand, Karimnagar.`;
  return {
    title: `${item.name} – ${item.categoryName}`,
    description: `${description} ${priceText(item.price) ?? ""}`.trim(),
    alternates: { canonical: `/menu/item/${item.slug}` },
    openGraph: { title: item.name, description, type: "website", images: item.imageUrl ? [item.imageUrl] : undefined },
  };
}

async function ItemContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [res, info] = await Promise.all([publicApi.item(slug), publicApi.restaurant()]);
  if (!res.ok) {
    if (res.status === 404) notFound();
    return (
      <div className="container-page py-10">
        <EmptyState icon={<AlertIcon />} title="This dish could not be loaded" description="Please check your connection and refresh the page." />
      </div>
    );
  }
  const orderingOpen = ONLINE_ORDERING_AVAILABLE && info.ok && info.data.ordering.acceptingOrders;
  return <ItemDetail detail={res.data} orderingOpen={orderingOpen} />;
}

function ItemSkeleton() {
  return (
    <div className="container-page grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[560px_minmax(0,1fr)] xl:gap-14" aria-busy="true" aria-label="Loading dish">
      <div className="h-[440px] animate-pulse rounded-md bg-cream" />
      <div className="flex flex-col gap-4">
        <div className="h-6 w-32 animate-pulse rounded bg-cream" />
        <div className="h-12 w-2/3 animate-pulse rounded bg-cream" />
        <div className="h-5 w-full animate-pulse rounded bg-cream" />
        <div className="h-10 w-28 animate-pulse rounded bg-cream" />
      </div>
    </div>
  );
}

export default function ItemRoute({ params }: PageProps<"/menu/item/[slug]">) {
  return (
    <CustomerShell mobile={{ kind: "none" }} announcement={false}>
      <Suspense fallback={<ItemSkeleton />}>
        <ItemContent params={params} />
      </Suspense>
    </CustomerShell>
  );
}
