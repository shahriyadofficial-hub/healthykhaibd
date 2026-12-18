/**
 * Shared "Coming soon" panel for features that are locked in the Phase 1 launch.
 * Shows a soft, translucent lock and one short note with a way back to the core app.
 */
import { Lock } from "lucide-react";
import Link from "next/link";

export interface LockedFeatureNoticeProps {
  readonly title: string;
  readonly message: string;
  readonly backHref?: string;
  readonly backLabel?: string;
}

export function LockedFeatureNotice({
  title,
  message,
  backHref = "/",
  backLabel = "Back to Khao",
}: LockedFeatureNoticeProps) {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-6 pb-28 text-center"
    >
      <span
        aria-hidden="true"
        className="flex h-16 w-16 items-center justify-center rounded-full border border-hairline bg-subtle text-ink-secondary opacity-80"
      >
        <Lock className="h-7 w-7" />
      </span>
      <p className="mt-4 rounded-full bg-mint-soft px-3 py-1 text-xs font-bold text-emerald-badge">
        Coming soon
      </p>
      <h1 className="mt-3 font-display text-2xl font-extrabold text-ink">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{message}</p>
      <Link
        href={backHref}
        className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-6 text-sm font-bold text-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        {backLabel}
      </Link>
    </main>
  );
}
