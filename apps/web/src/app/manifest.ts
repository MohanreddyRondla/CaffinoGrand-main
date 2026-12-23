import type { MetadataRoute } from "next";

// Values from designs/1 - Foundations.html ("foundations / favicon-app-icon").
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Caffino Grand",
    short_name: "Caffino Grand",
    start_url: "/",
    display: "standalone",
    theme_color: "#3F7256",
    background_color: "#FFFDF8",
    icons: [
      { src: "/icons/android-chrome-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/android-chrome-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
