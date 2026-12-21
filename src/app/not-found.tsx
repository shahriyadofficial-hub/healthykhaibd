/**
 * Branded Light/Dark 404 page with soft organic elevation and Fraunces display type.
 */
import Link from "next/link";

import { ArrowLeftIcon, BowlIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[75dvh] w-full max-w-md flex-col items-center justify-center px-6 py-16 text-center"
    >
      <div className="card-organic flex w-full flex-col items-center rounded-3xl p-8">
        <span
          aria-hidden="true"
          className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-mint-soft text-emerald-badge"
        >
          <BowlIcon size={28} />
        </span>

        <p className="tnum mt-5 text-xs font-semibold text-terracotta-ink">
          404 · Page not found
        </p>

        <h1 className="font-phunky mt-2 text-2xl font-semibold text-ink">
          This plate is not on the menu
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          The page you looked for may have moved or been removed. Head back to
          browse fresh Dhaka home kitchens.
        </p>

        <Link
          href="/"
          className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <ArrowLeftIcon size={16} />
          <span>Back to Khawa</span>
        </Link>
      </div>
    </main>
  );
}
