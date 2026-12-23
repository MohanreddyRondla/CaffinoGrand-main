import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { InfoIcon } from "@/components/ui/icons";
import { publicApi } from "@/lib/public-api";
import type { RestaurantInfo } from "@/lib/types";
import { InfoPage } from "./InfoPage";

type PolicyKey = keyof RestaurantInfo["policies"];

async function PolicyText({ policy }: { policy: PolicyKey }) {
  const res = await publicApi.restaurant();
  const text = res.ok ? res.data.policies[policy] : null;
  if (!text) {
    return (
      <EmptyState
        className="mx-auto max-w-2xl border-solid"
        icon={<InfoIcon />}
        title="This policy will be published soon"
        description={<>If you have a question in the meantime, please <Link href="/contact" className="font-semibold text-brand-green underline-offset-2 hover:underline">contact the restaurant</Link>.</>}
      />
    );
  }
  // The owner's text, unchanged; blank lines start a new paragraph and single line breaks are kept.
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <article className="flex max-w-[70ch] flex-col gap-4 text-body leading-relaxed text-ink">
      {paragraphs.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
    </article>
  );
}

/** Policy pages: the text is written by the owner in the restaurant settings (never invented here). */
export function PolicyPage({ title, policy }: { title: string; policy: PolicyKey }) {
  return (
    <InfoPage title={title} crumb={title}>
      <Suspense fallback={<div aria-busy="true"><Skeleton className="h-40 rounded-xl" /></div>}>
        <PolicyText policy={policy} />
      </Suspense>
    </InfoPage>
  );
}
