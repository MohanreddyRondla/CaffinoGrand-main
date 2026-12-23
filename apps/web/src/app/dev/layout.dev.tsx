import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Component library", robots: { index: false, follow: false } };

/**
 * Developer-only routes (component gallery, admin shell preview) for visual review, screenshots and
 * the responsive browser tests. `.dev.tsx` is a page extension only under `next dev` (see
 * next.config.ts), so production builds neither compile nor ship these routes. The notFound()
 * guard is a second line of defence.
 */
export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
