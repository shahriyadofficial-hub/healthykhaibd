/**
 * Protected `/admin` Server Component entry point.
 * Enforces DB-verified `users.role === 'admin'` via `requireAdminSession()` BEFORE
 * loading any administrative data so guests and non-admin accounts receive a clean
 * 403 "Admin Access Required" gate with ZERO leaked admin records in SSR HTML/RSC flight.
 *
 * Implements docs/02-PRD.md (Story 6.2), docs/06-SECURITY-ANTIFRAUD.md (§4.2),
 * and AGENTS.md (§3, §4.1–§4.2).
 */
import { ArrowLeft, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AdminDashboard } from "@/modules/admin/components/AdminDashboard";
import {
  getAdminDashboardData,
  requireAdminSession,
} from "@/modules/admin/service";

/** Always render dynamically per request because `/admin` is strictly session-gated. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Operations",
  description: "Protected HealthyKhai operations dashboard.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminPage() {
  const auth = await requireAdminSession();

  // Fail closed BEFORE touching any admin table, receipt URL, or contact record.
  if (!auth.ok) {
    const isAuthenticatedNonAdmin = auth.status === 403;

    return (
      <main
        id="main-content"
        className="mx-auto flex min-h-[70vh] w-full max-w-xl items-center justify-center px-4 py-12"
      >
        <section
          aria-labelledby="admin-gate-heading"
          className="w-full rounded-[28px] border border-ink/10 bg-surface p-6 text-center shadow-[0_2px_12px_rgba(17,24,21,0.04)] sm:p-8"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-terracotta/25 bg-apricot-soft text-terracotta">
            <ShieldAlert className="h-7 w-7" aria-hidden="true" />
          </div>

          <p className="tnum mt-4 text-xs font-bold text-terracotta">
            HTTP 403 · Access Restricted
          </p>
          <h1
            id="admin-gate-heading"
            className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ink"
          >
            Admin Access Required
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            {isAuthenticatedNonAdmin
              ? "Your signed-in HealthyKhai account does not have database-verified administrator permissions for this operations console."
              : "This operations console is restricted to database-verified HealthyKhai administrators. Sign in with an authorized admin WhatsApp account to continue."}
          </p>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-opacity hover:opacity-95"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Explore</span>
            </Link>
            <Link
              href="/wallet"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-ink/15 bg-canvas px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-subtle"
            >
              <span>Open HealthyWallet</span>
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const dashboardResult = await getAdminDashboardData();

  if (!dashboardResult.ok) {
    return (
      <main
        id="main-content"
        className="mx-auto flex min-h-[60vh] w-full max-w-xl items-center justify-center px-4 py-12"
      >
        <section className="w-full rounded-[24px] border border-terracotta/30 bg-surface p-6 text-center">
          <h1 className="font-display text-xl font-bold text-ink">
            Operations data unavailable
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            {dashboardResult.error.message}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface"
          >
            Return to Explore
          </Link>
        </section>
      </main>
    );
  }

  return (
    <AdminDashboard
      initialData={dashboardResult.data}
      adminName={auth.admin.display_name}
    />
  );
}
