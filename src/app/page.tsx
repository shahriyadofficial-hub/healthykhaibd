/**
 * Temporary Phase 1 scaffold landing page for HealthyKhai (by Ojon).
 * Replaced in T-07 with the full "Apnar Ojon Koto?" hero + ISR kitchen directory (docs/01-BRANDING-DESIGN.md §2–§3).
 */
export default function HomePage() {
  return (
    <main
      className="min-h-dvh px-5 py-12 sm:px-8"
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
    >
      <div className="mx-auto max-w-2xl">
        <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 sm:p-8">
          <p className="font-display text-sm font-semibold tracking-tight text-emerald-brand">
            HealthyKhai by Ojon · Dhaka
          </p>
          <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-ojon-gradient sm:text-5xl">
            Apnar ojon koto?
          </h1>
          <p className="mt-3 text-base leading-relaxed text-ink-secondary">
            Slider-ta ghurayen — 10 second-e apnar Dhaka area-r best homemade
            healthy kitchen ber kore dichi.
          </p>
          <p className="mt-4 bangla-safe text-sm text-ink-muted" lang="bn">
            স্বাস্থ্যকর ঘরোয়া খাবার, ঢাকার প্রতিটি এলাকায় — কোনো বাড়তি ডেলিভারি কমিশন ছাড়াই।
          </p>
        </div>
      </div>
    </main>
  );
}
