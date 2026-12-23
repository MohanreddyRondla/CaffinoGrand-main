import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import { Suspense } from "react";
import { SessionExpiredNotice } from "@/components/auth/SessionExpiredNotice";
import { ToastProvider } from "@/components/ui/Toast";
import { siteUrl } from "@/lib/seo";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Caffino Grand – A Grand Dining Experience",
    template: "%s | Caffino Grand",
  },
  description:
    "Restaurant, dining and celebrations in Karimnagar, Telangana. Order for self pickup or drive-in, reserve a table or book the party hall.",
  applicationName: "Caffino Grand",
  metadataBase: siteUrl(),
  openGraph: { type: "website", siteName: "Caffino Grand", locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#3F7256",
  // Lets env(safe-area-inset-*) report the notch / home-indicator areas (handled in globals.css).
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <ToastProvider>
          {children}
          {/* Reads the URL (request data on dynamic routes), so it streams in after the page shell. */}
          <Suspense fallback={null}>
            <SessionExpiredNotice />
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
