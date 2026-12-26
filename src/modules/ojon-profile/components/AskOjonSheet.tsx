/**
 * Interactive `AskOjonSheet` bottom sheet displaying quick prompt suggestions,
 * live Banglish answer card, and matching homemade dish tiles or Deshi food macro cards.
 */
"use client";

import { ArrowRight, Flame, Loader2, Send, ShieldAlert, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState, type FormEvent } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import type { AskOjonResult } from "@/modules/ojon-profile/ask-service";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface AskOjonSheetProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly initialPrompt?: string;
}

export function AskOjonSheet({
  isOpen,
  onClose,
  initialPrompt = "",
}: AskOjonSheetProps) {
  const { profile } = useOjonProfile();

  const areaLabel =
    profile.areaSlug !== "all"
      ? DHAKA_AREAS.find((a) => a.slug === profile.areaSlug)?.nameEn ?? "Dhaka"
      : "Dhaka";

  const suggestionPrompts = useMemo(
    () =>
      [
        `High protein lunch under ৳200 in ${areaLabel}`,
        "Calories in 2 atta ruti + dim bhaji",
        "Low oil fish meal for fat loss",
        "Protein in bhuna khichuri",
      ] as const,
    [areaLabel]
  );

  const [prompt, setPrompt] = useState(initialPrompt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskOjonResult | null>(null);

  const runQuery = useCallback(
    async (queryText: string) => {
      const trimmed = queryText.trim();
      if (trimmed.length < 3 || loading) return;

      setLoading(true);
      setError(null);

      try {
        const res = await fetch("/api/ojon/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: trimmed,
            areaSlug: profile.areaSlug,
            goal: profile.goal,
          }),
        });

        const payload = (await res.json()) as {
          ok?: boolean;
          data?: AskOjonResult;
          error?: { message?: string };
        };

        if (!res.ok || !payload.ok || !payload.data) {
          setError(payload.error?.message ?? "Could not answer right now.");
          return;
        }

        setResult(payload.data);
      } catch {
        setError("Network slow lagche, try again in a second.");
      } finally {
        setLoading(false);
      }
    },
    [loading, profile.areaSlug, profile.goal]
  );

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void runQuery(prompt);
    },
    [prompt, runQuery]
  );

  return (
    <GlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Ask Gullu"
      description="Gullu-ke meal budget, Dhaka area, ba Deshi food macros jiggesh korun."
      maxWidthClassName="max-w-xl"
    >
      <div className="space-y-4">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <label htmlFor="ask-ojon-input" className="sr-only">
            Ask Gullu about meals or calories
          </label>
          <input
            id="ask-ojon-input"
            data-testid="ask-ojon-input"
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. high protein lunch under ৳200…"
            maxLength={280}
            className="min-h-[46px] min-w-0 flex-1 rounded-full border border-hairline bg-canvas px-4 text-base font-medium text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          />
          <button
            type="submit"
            disabled={loading || prompt.trim().length < 3}
            data-testid="ask-ojon-submit"
            aria-label="Send question to Gullu"
            className="inline-flex h-[46px] w-[46px] min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-emerald-brand text-surface transition-colors hover:bg-emerald-deep disabled:opacity-50 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </form>

        {/* Quick suggestion chips */}
        <div className="flex flex-wrap gap-2">
          {suggestionPrompts.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => {
                setPrompt(suggestion);
                void runQuery(suggestion);
              }}
              className="inline-flex min-h-[44px] items-center rounded-full border border-hairline bg-subtle px-3.5 py-1.5 text-left text-xs font-semibold text-ink-secondary transition-colors hover:border-emerald-brand/30 hover:bg-mint-soft hover:text-emerald-badge touch-manipulation"
            >
              {suggestion}
            </button>
          ))}
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-2xl bg-danger-soft px-3.5 py-2.5 text-xs font-semibold text-danger"
          >
            {error}
          </p>
        ) : null}

        {result ? (
          <div className="space-y-3" data-testid="ask-ojon-results">
            {result.kind === "medical_notice" ? (
              <div
                role="note"
                data-testid="ask-medical-notice"
                className="rounded-[20px] border border-[rgba(234,88,12,0.28)] bg-apricot-soft/75 p-4"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-terracotta-ink">
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Ask a doctor first</span>
                </div>
                <p className="mt-1.5 bangla-safe text-sm font-medium leading-relaxed text-ink">
                  {result.answer}
                </p>
              </div>
            ) : (
              <div className="rounded-[20px] border border-[rgba(15,118,110,0.2)] bg-mint-soft/65 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-badge">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Gullu Pick</span>
                </div>
                <p className="mt-1.5 bangla-safe text-sm font-medium leading-relaxed text-ink">
                  {result.answer}
                </p>
              </div>
            )}

            {result.foods.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5">
                {result.foods.map((food) => (
                  <Link
                    key={food.id}
                    href={`/calories?food=${encodeURIComponent(food.id)}`}
                    onClick={onClose}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas p-3.5 transition-colors hover:border-emerald-brand/30"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold text-ink">
                        {food.multiplier !== 1 ? `${food.multiplier}x ` : ""}
                        {food.nameEn}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {food.servingLabel} ·{" "}
                        <span lang="bn" className="bangla-safe">
                          {food.nameBn}
                        </span>
                      </p>
                    </div>
                    <div className="tnum shrink-0 text-right">
                      <p className="font-display text-sm font-extrabold text-ink">
                        {food.kcal} kcal
                      </p>
                      <p className="text-xs font-bold text-emerald-badge">
                        {food.proteinG}g protein
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : null}

            {result.dishes.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {result.dishes.map((dish) => (
                  <Link
                    key={dish.id}
                    href={`/kitchen/${dish.kitchen_slug}#menu-${dish.id}`}
                    onClick={onClose}
                    className="flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface"
                  >
                    <div className="relative aspect-[4/3] w-full bg-subtle">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={dish.resolved_image_url}
                        alt={dish.name}
                        width={320}
                        height={240}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="tnum absolute bottom-2 right-2 rounded-full bg-ink/85 px-2 py-0.5 text-[11px] font-bold text-surface">
                        ৳{dish.price_bdt}
                      </span>
                    </div>
                    <div className="p-2.5">
                      <p className="line-clamp-1 font-display text-xs font-bold text-ink">
                        {dish.name}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-badge">
                        <Flame className="h-3 w-3 text-terracotta" aria-hidden="true" />
                        <span className="tnum">
                          {dish.calories_est ?? "~500"} kcal · {dish.protein_g_est ?? 30}g P
                        </span>
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : null}

            <div className="flex justify-end">
              <Link
                href="/calories"
                onClick={onClose}
                className="inline-flex min-h-[44px] items-center gap-1 text-xs font-bold text-emerald-brand hover:underline"
              >
                <span>Open full Calorie Tracker</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </GlassSheet>
  );
}
