"use client";

import dynamic from "next/dynamic";

// Browser-only: the gallery builds sample dates from the current time.
const Gallery = dynamic(() => import("./Gallery"), { ssr: false, loading: () => <p className="p-8 text-body-sm text-grey">Loading components…</p> });

export default function ComponentGalleryPage() {
  return <Gallery />;
}
