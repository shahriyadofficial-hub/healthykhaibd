/**
 * Branded Light/Dark 404 page matching HealthyKhai's ambient gradient canvas
 * with a single clear button back to `/` (`Khao`).
 */
import { ArrowLeft, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[75dvh] w-full max-w-md flex-col items-center justify-center px-6 py-16 text-center"
    >
      <div className="surface-glass flex w-full flex-col items-center rounded-[28px] p-8 shadow-[0_8px_32px_rgba(17,24,21,0.06)]">
        <span
          aria-hidden="true"
          className="inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-hairline bg-mint-soft text-emerald-badge"
        >
          <UtensilsCrossed className="h-7 w-7" strokeWidth={1.85} />
        </span>

        <p className="tnum mt-5 text-xs font-bold tracking-wide text-terracotta-ink">
          404 · Page Not Found
        </p>

        <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-ink">
          This plate isn&apos;t on the menu
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          The page you looked for may have moved or been removed. Head back to
          browse fresh Dhaka home kitchens.
        </p>

        <Link
          href="/"
          className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          <span>Back to Khao</span>
        </Link>
      </div>
    </main>
  );
}
