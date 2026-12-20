/**
 * `/diet` — Locked Preview view reachable from the `Diet Plan` bowl in `My Ojon`.
 * People can look over a realistic sample daily Deshi meal blueprint while full
 * coach matching and personalized cloud plans remain locked for Phase 2.
 */
import { ArrowLeft, Clock, Lock, Sparkles, Utensils } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Diet Plan Preview — HealthyKhai (by Ojon)",
  robots: { index: false, follow: true },
};

const SAMPLE_SLOTS = [
  {
    slot: "Breakfast · সকালের নাস্তা",
    time: "8:00 AM",
    meal: "2 Boiled Eggs + 1 Whole-Wheat Ruti + Cucumber & Dudh-less Cha",
    kcal: "320 kcal",
    protein: "18g protein",
  },
  {
    slot: "Lunch · দুপুরের খাবার",
    time: "1:30 PM",
    meal: "Grilled Chicken + 1 Cup Lal Chaler Bhat + Musur Dal + Mixed Sabzi",
    kcal: "540 kcal",
    protein: "40g protein",
  },
  {
    slot: "Bikel-er Adda · বিকেলের নাস্তা",
    time: "5:00 PM",
    meal: "Roasted Chola / Chickpea Chaat with Lemon & Green Chili",
    kcal: "210 kcal",
    protein: "11g protein",
  },
  {
    slot: "Dinner · রাতের খাবার",
    time: "8:30 PM",
    meal: "Rui Fish Curry (light oil) + 1 Ruti + Stir-fried Greens",
    kcal: "430 kcal",
    protein: "31g protein",
  },
] as const;

export default function DietPage() {
  return (
    <main id="main-content" className="mx-auto min-h-dvh w-full max-w-3xl bg-canvas px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href="/ojon"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 text-xs font-bold text-ink transition-colors hover:bg-subtle"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>My Ojon Table</span>
        </Link>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-3 py-1.5 text-xs font-bold text-terracotta-ink">
          <Lock className="h-3 w-3" aria-hidden="true" />
          <span>Locked Preview</span>
        </span>
      </div>

      {/* Hero Preview Header */}
      <section
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="rounded-[28px] border border-hairline bg-surface p-5 shadow-[0_8px_28px_rgba(17,24,21,0.04)] sm:p-6"
      >
        <p className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-[11px] font-bold text-emerald-badge">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          <span>Preview Mode · Look Around</span>
        </p>
        <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Deshi Diet Plan Blueprint
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
          Personalized weekly plans &amp; live coach unlocks are still cooking — feel free to
          peek at how a balanced <strong className="text-ink">1,500 kcal / 100g protein</strong>{" "}
          Dhaka day will look.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-hairline bg-canvas px-3 py-2.5 text-center">
            <p className="tnum font-display text-lg font-extrabold text-ink">1,500</p>
            <p className="text-[11px] font-semibold text-ink-secondary">Daily kcal</p>
          </div>
          <div className="rounded-2xl border border-hairline bg-canvas px-3 py-2.5 text-center">
            <p className="tnum font-display text-lg font-extrabold text-emerald-badge">100g</p>
            <p className="text-[11px] font-semibold text-ink-secondary">Protein</p>
          </div>
          <div className="rounded-2xl border border-hairline bg-canvas px-3 py-2.5 text-center">
            <p className="tnum font-display text-lg font-extrabold text-terracotta-ink">4</p>
            <p className="text-[11px] font-semibold text-ink-secondary">Meal Slots</p>
          </div>
        </div>
      </section>

      {/* Sample Daily Slots */}
      <section aria-label="Sample Daily Diet Plan" className="mt-5 space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-ink">
            <Utensils className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
            <span>Sample Dhaka Day</span>
          </h2>
          <span className="text-xs font-medium text-ink-secondary">Read-only preview</span>
        </div>

        {SAMPLE_SLOTS.map((item) => (
          <article
            key={item.slot}
            className="rounded-2xl border border-hairline bg-surface p-4 shadow-[0_4px_16px_rgba(17,24,21,0.03)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="bangla-safe text-xs font-extrabold text-emerald-badge">
                {item.slot}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {item.time}
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-ink">{item.meal}</p>
            <div className="mt-2 flex items-center gap-3 text-xs font-bold">
              <span className="tnum text-ink-secondary">{item.kcal}</span>
              <span className="tnum text-emerald-badge">{item.protein}</span>
            </div>
          </article>
        ))}
      </section>

      {/* Locked Action Teaser */}
      <div className="mt-5 flex flex-col items-center gap-3 rounded-[24px] border border-dashed border-hairline bg-subtle/60 p-5 text-center">
        <p className="text-xs font-semibold text-ink-secondary">
          Want to build your own weekly plan &amp; match with a Dhaka coach? Full generator unlocks soon.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/calories"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-surface px-5 text-xs font-bold text-ink hover:bg-subtle"
          >
            Look Inside Calorie Track
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-xs font-bold text-white hover:bg-emerald-deep"
          >
            Browse Healthy Meals
          </Link>
        </div>
      </div>
    </main>
  );
}
