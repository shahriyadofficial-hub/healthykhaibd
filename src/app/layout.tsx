/**
 * Root App Router layout for HealthyKhai (by Ojon).
 * Loads Plus Jakarta Sans, DM Sans, and Hind Siliguri via next/font/google and wraps
 * the application in the LazyMotion + MotionConfig client boundary (docs/01-BRANDING-DESIGN.md §4.2, §5.1).
 */
import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  DM_Sans,
  Hind_Siliguri,
  Plus_Jakarta_Sans,
} from "next/font/google";
import type { ReactNode } from "react";

import { BottomNav } from "@/components/BottomNav";
import { MotionProvider } from "@/components/MotionProvider";
import { PwaRegister } from "@/components/PwaRegister";
import { TopNav } from "@/components/TopNav";
import "./globals.css";

const fontDisplay = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const fontCampaign = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});

const fontSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dm-sans",
  display: "swap",
});

const fontBangla = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hind-siliguri",
  display: "swap",
});

export const metadata: Metadata = {
  applicationName: "HealthyKhai",
  title: {
    default: "HealthyKhai (by Ojon) — Dhaka Homemade Healthy Meals",
    template: "%s | HealthyKhai (by Ojon)",
  },
  description:
    "Zero-commission healthy homemade meal marketplace for Dhaka. Discover taste-checked neighborhood kitchens with zero delivery markups.",
  appleWebApp: {
    capable: true,
    title: "HealthyKhai",
    statusBarStyle: "default",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon.png", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-180.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FAF9F6",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fontDisplay.variable} ${fontCampaign.variable} ${fontSans.variable} ${fontBangla.variable}`}
    >
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <MotionProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-emerald-brand focus:px-4 focus:text-sm focus:font-semibold focus:text-surface focus:outline-none focus:ring-2 focus:ring-emerald-deep"
          >
            Skip to main content
          </a>
          <TopNav />
          {/* Reserve bottom clearance on mobile so content is never hidden beneath the floating BottomNav dock */}
          <div className="pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10">
            {children}
          </div>
          <BottomNav />
          <PwaRegister />
        </MotionProvider>
      </body>
    </html>
  );
}
