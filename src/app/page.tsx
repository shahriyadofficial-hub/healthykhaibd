/**
 * Interactive UI primitive showcase page for T-02 verification.
 * Renders TopNav/BottomNav (via layout), MacroRing, DisclaimerBanner, and interactive GlassSheet.
 * Replaced in T-07 with the full "Apnar Ojon Koto?" hero + ISR kitchen directory (docs/01-BRANDING-DESIGN.md §5–§6).
 */
"use client";

import { MessageCircle, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { GlassSheet } from "@/components/GlassSheet";
import { MacroRing } from "@/components/MacroRing";

export default function HomePage() {
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  return (
    <main
      id="main-content"
      className="min-h-dvh px-4 py-6 sm:px-6 md:py-10"
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <section
          aria-labelledby="hero-heading"
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-8"
        >
          <p className="font-display text-sm font-semibold tracking-tight text-emerald-brand">
            HealthyKhai by Ojon · Dhaka
          </p>
          <h1
            id="hero-heading"
            className="mt-2 font-display text-4xl font-extrabold tracking-tight text-ojon-gradient sm:text-5xl"
          >
            Apnar ojon koto?
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-secondary">
            Slider-ta ghurayen — 10 second-e apnar Dhaka area-r best homemade
            healthy kitchen ber kore dichi.
          </p>
          <p className="mt-2 bangla-safe text-sm text-ink-muted" lang="bn">
            স্বাস্থ্যকর ঘরোয়া খাবার, ঢাকার প্রতিটি এলাকায় — কোনো বাড়তি ডেলিভারি কমিশন ছাড়াই।
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setIsSheetOpen(true)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Reveal Kitchen WhatsApp &amp; Demo Code</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSheetOpen(true)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle px-4 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-canvas touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Preview Glass Sheet</span>
            </button>
          </div>
        </section>

        <MacroRing
          kcal={1480}
          kcalTarget={1950}
          protein={108}
          proteinTarget={130}
          carbs={142}
          carbsTarget={190}
          fat={44}
          fatTarget={60}
          title="Ojon Daily Macro Rings"
          subtitle="Mirpur High-Protein Tiffin · 2 meals logged today"
        />

        <DisclaimerBanner />
      </div>

      <GlassSheet
        isOpen={isSheetOpen}
        onClose={() => setIsSheetOpen(false)}
        title="Direct kitchen-e order korben?"
        description="Shudhu apnar WhatsApp number din — kono password lagbe na, spam korbo na."
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
            <p className="text-xs font-semibold text-ink-muted">
              Sample kitchen preview
            </p>
            <p className="mt-1 font-display text-lg font-bold text-ink">
              Green Bowl Home Kitchen · Dhanmondi
            </p>
            <p className="tnum mt-1 text-sm font-semibold text-terracotta">
              First Demo: ৳150 · Save ৳30
            </p>
          </div>

          <DisclaimerBanner variant="compact" />

          <button
            type="button"
            onClick={() => setIsSheetOpen(false)}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-emerald-brand px-5 py-3 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Done Previewing Sheet
          </button>
        </div>
      </GlassSheet>
    </main>
  );
}
