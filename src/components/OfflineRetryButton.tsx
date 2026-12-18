/**
 * Interactive retry button for the branded `/offline` PWA fallback page.
 */
"use client";

import { RefreshCw } from "lucide-react";

export function OfflineRetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      <span>Try again</span>
    </button>
  );
}
