/**
 * Branded PWA offline fallback screen (`/offline`) precached by `public/sw.js`.
 * Keeps copy warm and encouraging when Dhaka 4G connectivity drops mid-browse.
 */
import type { Metadata } from "next";
import Link from "next/link";

import { OfflineRetryButton } from "@/components/OfflineRetryButton";

export const metadata: Metadata = {
  title: "Offline",
  description: "Reconnect to browse Dhaka homemade healthy kitchens.",
};

export default function OfflinePage() {
  return (
    <main
      id="main-content"
      className="flex min-h-[75dvh] items-center justify-center bg-canvas px-4 py-12"
    >
      <section className="w-full max-w-md rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 text-center shadow-[0_12px_32px_rgba(17,24,21,0.06)] sm:p-8">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-mint-soft">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/healthykhai-symbol.png"
            alt="HealthyKhai"
            width={40}
            height={40}
            className="h-10 w-10 object-contain"
          />
        </div>

        <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight text-ink">
          You&rsquo;re offline
        </h1>
        <p className="mt-2 bangla-safe text-sm text-ink-secondary">
          Network ektu slow lagche — internet back korlei apnar Dhaka home kitchens
          ar Ojon logs abar sync hoye jabe, no cap.
        </p>

        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <OfflineRetryButton />
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-5 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            Back to Khujo
          </Link>
        </div>
      </section>
    </main>
  );
}
