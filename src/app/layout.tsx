/**
 * Root App Router layout for HealthyKhai (by Ojon).
 * Loads Plus Jakarta Sans, DM Sans, and Hind Siliguri via next/font/google and wraps
 * the application in the LazyMotion + MotionConfig client boundary (docs/01-BRANDING-DESIGN.md §4.2, §5.1).
 */
import type { Metadata, Viewport } from "next";
import { DM_Sans, Hind_Siliguri, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";

import { MotionProvider } from "@/components/MotionProvider";
import "./globals.css";

const fontDisplay = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-jakarta",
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
  title: {
    default: "HealthyKhai (by Ojon) — Dhaka Homemade Healthy Meals",
    template: "%s | HealthyKhai (by Ojon)",
  },
  description:
    "Zero-commission healthy homemade meal marketplace for Dhaka. Discover taste-checked neighborhood kitchens with zero delivery markups.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
      className={`${fontDisplay.variable} ${fontSans.variable} ${fontBangla.variable}`}
    >
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
