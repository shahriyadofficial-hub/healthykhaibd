/**
 * Root App Router layout for HealthyKhai (by Ojon).
 * Loads Fraunces (warm organic health & food serif), DM Sans (UI body), and
 * Hind Siliguri (Bangla) via next/font/google.
 */
import type { Metadata, Viewport } from "next";
import {
  DM_Sans,
  Fraunces,
  Hind_Siliguri,
} from "next/font/google";
import type { ReactNode } from "react";

import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { AppShellChrome } from "@/components/AppShellChrome";
import { MotionProvider } from "@/components/MotionProvider";
import { PwaRegister } from "@/components/PwaRegister";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const fontDisplay = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fraunces",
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
    default: "HealthyKhai (by Ojon) · Dhaka Homemade Healthy Meals",
    template: "%s | HealthyKhai (by Ojon)",
  },
  description:
    "Zero-commission healthy homemade meal marketplace for Dhaka. Discover verified neighborhood kitchens with zero delivery markups.",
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F5F1" },
    { media: "(prefers-color-scheme: dark)", color: "#121513" },
  ],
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
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("hk_theme");var d=t==="dark"||(!t&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d){document.documentElement.classList.add("dark");}}catch(e){}try{var p=location.pathname,s=location.search||"";var force=s.indexOf("intro=1")!==-1;if(p!=="/"&&!force)return;var bot=/bot|crawl|spider|slurp|facebookexternalhit|whatsapp|preview/i.test(navigator.userAgent||"");if(!force&&(navigator.webdriver||bot))return;if(force||!localStorage.getItem("hk_intro_done_v1")){document.documentElement.dataset.intro="1";}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <ThemeProvider>
          <MotionProvider>
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-emerald-brand focus:px-5 focus:text-sm focus:font-semibold focus:text-white focus:outline-none focus:ring-2 focus:ring-emerald-deep"
            >
              Skip to main content
            </a>
            <AmbientBackdrop />
            <div className="relative z-10">
              <AppShellChrome>{children}</AppShellChrome>
            </div>
            <PwaRegister />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
