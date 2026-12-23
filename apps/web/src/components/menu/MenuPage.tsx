import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FoodCardSkeleton } from "@/components/food/FoodCard";
import { CustomerShell } from "@/components/layout/CustomerShell";
import { PageHeader } from "@/components/layout/PageParts";
import { EmptyState } from "@/components/ui/Feedback";
import { AlertIcon, SearchIcon } from "@/components/ui/icons";
import { publicApi } from "@/lib/public-api";
import { AppBarCartLink } from "@/components/layout/CustomerHeader";
import { MenuBrowser } from "./MenuBrowser";

/** Server part of /menu and /menu/[category]: loads categories and items, then hands them to the browser. */
async function MenuData({ categorySlug }: { categorySlug: string | null }) {
  const [cats, items] = await Promise.all([publicApi.categories(), publicApi.items({ category: categorySlug ?? undefined })]);
  if (!cats.ok || !items.ok) {
    if (!items.ok && items.status === 404) notFound();
    return (
      <EmptyState
        className="my-6"
        icon={<AlertIcon />}
        title="The menu could not be loaded"
        description="Please check your connection and refresh the page."
      />
    );
  }
  const active = categorySlug ? cats.data.find((c) => c.slug === categorySlug) ?? null : null;
  if (categorySlug && !active) notFound();
  return <MenuBrowser categories={cats.data} items={items.data} activeCategory={active} />;
}

function MenuSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading the menu" className="flex flex-col gap-6">
      <div className="flex gap-3">
        <div className="h-12 w-full max-w-[360px] animate-pulse rounded-md bg-cream" />
        <SearchIcon className="sr-only" />
      </div>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => <FoodCardSkeleton key={i} />)}
      </div>
    </div>
  );
}

export function MenuPageLayout({ categorySlug, title }: { categorySlug: string | null; title: string }) {
  const crumbs = [{ label: "Home", href: "/" }, { label: "Menu", href: categorySlug ? "/menu" : undefined }];
  if (categorySlug) crumbs.push({ label: title, href: undefined });
  return (
    <CustomerShell footer="compact" mobile={{ kind: "appbar", title: categorySlug ? title : "Menu", backHref: categorySlug ? "/menu" : "/", action: <AppBarCartLink /> }}>
      <PageHeader
        className="hidden md:block"
        title={categorySlug ? title : "Our Menu"}
        breadcrumb={crumbs}
        subtitle="Self pickup and drive-in pickup. Delivery coming soon."
      />
      <div className="container-page py-4 md:py-8 lg:py-10">
        <Suspense fallback={<MenuSkeleton />}>
          <MenuData categorySlug={categorySlug} />
        </Suspense>
      </div>
    </CustomerShell>
  );
}

/** Placeholder while a category route resolves its params. */
export function MenuPageSkeleton() {
  return (
    <CustomerShell footer="compact" mobile={{ kind: "appbar", title: "Menu", backHref: "/menu", action: <AppBarCartLink /> }}>
      <div className="hidden h-[189px] bg-cream md:block" aria-hidden="true" />
      <div className="container-page py-4 md:py-8 lg:py-10"><MenuSkeleton /></div>
    </CustomerShell>
  );
}
