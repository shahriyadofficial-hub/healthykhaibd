/**
 * First-visit full-screen onboarding sequence (`IntroExperience`) with WebAudio
 * sonic chime, reusable `WeightRuler`, Goal & Dhaka Area selectors, and ~1.3s
 * macro loader transition into `Khao`.
 * Skips automatically for automated crawlers / `navigator.webdriver` unless `?intro=1`.
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import { ArrowRight, Check, Sparkles, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { EASE_OUT_APPLE, SPRING_SNAPPY } from "@/lib/motion";
import { isSoundMuted, playSonicLogo, setSoundMuted } from "@/lib/sonic-logo";
import type { OjonGoalType } from "@/lib/supabase/types";
import {
  DHAKA_AREAS,
  FEATURED_AREA_SLUGS,
  OJON_GOALS,
} from "@/modules/ojon-profile/calculations";
import { WeightRuler } from "@/modules/ojon-profile/components/WeightRuler";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export const INTRO_DONE_STORAGE_KEY = "hk_intro_done_v1";

type IntroStep = 0 | 1 | 2 | 3 | 4;

const STEP_VARIANTS = {
  initial: { opacity: 0, y: 18 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    y: -14,
    transition: { duration: 0.18, ease: EASE_OUT_APPLE },
  },
};

const POPULAR_AREAS = FEATURED_AREA_SLUGS.map((slug) =>
  DHAKA_AREAS.find((a) => a.slug === slug)
).filter((a): a is NonNullable<typeof a> => Boolean(a));

function shouldOpenIntro(): boolean {
  if (typeof window === "undefined") return false;
  const search = window.location.search || "";
  const force = new URLSearchParams(search).get("intro") === "1";
  if (force) return true;

  const ua = navigator.userAgent || "";
  const isBot = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|preview/i.test(ua);
  if (navigator.webdriver || isBot) {
    return false;
  }

  try {
    return window.localStorage.getItem(INTRO_DONE_STORAGE_KEY) !== "1";
  } catch {
    return false;
  }
}

export function IntroExperience() {
  const { profile, targets, setGoal, setAreaSlug, updateProfile } = useOjonProfile();

  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<IntroStep>(0);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const open = shouldOpenIntro();
    if (open) {
      // Defer state sync via microtask so React 19 effect lint stays clean.
      queueMicrotask(() => {
        setMuted(isSoundMuted());
        setStep(0);
        setIsOpen(true);
      });
    } else {
      delete document.documentElement.dataset.intro;
    }
  }, []);

  const finishIntro = useCallback(() => {
    try {
      window.localStorage.setItem(INTRO_DONE_STORAGE_KEY, "1");
    } catch {
      // Ignore storage blocks.
    }
    delete document.documentElement.dataset.intro;
    // Strip ?intro=1 cleanly without full reload so refreshing doesn't re-force the intro.
    if (typeof window !== "undefined" && window.location.search.includes("intro=1")) {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("intro");
      window.history.replaceState({}, "", nextUrl.pathname + nextUrl.search);
    }
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (!isOpen || step !== 4) return;
    const timer = window.setTimeout(() => {
      finishIntro();
    }, 1350);
    return () => window.clearTimeout(timer);
  }, [finishIntro, isOpen, step]);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  }, [muted]);

  const handleStartClick = useCallback(() => {
    playSonicLogo();
    setStep(1);
  }, []);

  const handleGoalPick = useCallback(
    (goal: OjonGoalType) => {
      setGoal(goal);
      setStep(3);
    },
    [setGoal]
  );

  const handleAreaPick = useCallback(
    (areaSlug: string) => {
      setAreaSlug(areaSlug);
      updateProfile({ areaSlug });
      setStep(4);
    },
    [setAreaSlug, updateProfile]
  );

  if (!isOpen) return null;

  const progressRatio = (step + 1) / 5;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to HealthyKhai"
      data-testid="intro-experience-overlay"
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
      className="visible fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-canvas px-4 pb-8 pt-safe sm:px-6"
    >
      {/* Top loader progress bar + Sound toggle + Always-visible Skip */}
      <div className="mx-auto flex w-full max-w-lg flex-col gap-3 pt-4">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
          <m.div
            initial={false}
            animate={{ scaleX: progressRatio }}
            transition={SPRING_SNAPPY}
            className="h-full w-full origin-left rounded-full bg-emerald-brand"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? "Unmute intro chime" : "Mute intro chime"}
            data-testid="intro-mute-toggle"
            className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[rgba(17,24,21,0.1)] bg-surface text-ink-secondary transition-colors hover:text-ink touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            {muted ? (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={finishIntro}
            data-testid="intro-skip-btn"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[rgba(17,24,21,0.1)] bg-surface px-4 py-2 text-xs font-bold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            Skip
          </button>
        </div>
      </div>

      {/* Main animated step card */}
      <div className="mx-auto my-auto flex w-full max-w-lg flex-col justify-center py-6">
        <AnimatePresence mode="wait" initial={false}>
          {step === 0 ? (
            <m.section
              key="intro-step-0"
              variants={STEP_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 text-center shadow-[0_16px_40px_rgba(17,24,21,0.06)] sm:p-8"
            >
              <m.div
                initial={{ scale: 0.88, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={SPRING_SNAPPY}
                className="mx-auto flex h-20 w-20 items-center justify-center rounded-[24px] bg-mint-soft"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/healthykhai-symbol.png"
                  alt="HealthyKhai"
                  width={48}
                  height={48}
                  className="h-12 w-12 object-contain"
                />
              </m.div>

              <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-bold text-[#065F46]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>HealthyKhai · Powered by Ojon</span>
              </p>

              <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] text-ink sm:text-4xl">
                Healthy food, made at home.
              </h1>
              <p className="mt-3 bangla-safe text-sm leading-relaxed text-ink-secondary sm:text-base">
                Dhaka-r real home kitchens theke tel-kom, high-protein খাবার khujo —
                zero delivery markup, zero gatekeeping, main character discipline era.
              </p>

              <button
                type="button"
                onClick={handleStartClick}
                data-testid="intro-start-btn"
                className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 py-3 text-base font-bold text-surface transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <span>Let&rsquo;s start</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </m.section>
          ) : null}

          {step === 1 ? (
            <m.section
              key="intro-step-1"
              variants={STEP_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 shadow-[0_16px_40px_rgba(17,24,21,0.06)] sm:p-8"
            >
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink">
                What is your current weight?
              </h2>
              <p className="mt-1.5 bangla-safe text-sm text-ink-secondary">
                Apnar ojon onujayi daily kcal ar protein target lock in korbo — device-ei private thakbe.
              </p>

              <div className="mt-5">
                <WeightRuler sliderId="intro-weight-slider" />
              </div>

              <button
                type="button"
                onClick={() => setStep(2)}
                data-testid="intro-next-goal-btn"
                className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 py-3 text-sm font-bold text-surface transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <span>Next: Pick Goal</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </m.section>
          ) : null}

          {step === 2 ? (
            <m.section
              key="intro-step-2"
              variants={STEP_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 shadow-[0_16px_40px_rgba(17,24,21,0.06)] sm:p-8"
            >
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink">
                Pick your current vibe
              </h2>
              <p className="mt-1.5 bangla-safe text-sm text-ink-secondary">
                Tel komate chan naki gym gains lock in korben? Tap one to tune your feed.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-2.5">
                {OJON_GOALS.map((g) => {
                  const active = profile.goal === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleGoalPick(g.id)}
                      data-testid={`intro-goal-${g.id}`}
                      className={`flex min-h-[52px] items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm font-bold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                        active
                          ? "border-emerald-brand bg-mint-soft text-[#065F46]"
                          : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink hover:bg-subtle"
                      }`}
                    >
                      <span>{g.label}</span>
                      {active ? (
                        <Check className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </m.section>
          ) : null}

          {step === 3 ? (
            <m.section
              key="intro-step-3"
              variants={STEP_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 shadow-[0_16px_40px_rgba(17,24,21,0.06)] sm:p-8"
            >
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink">
                Where in Dhaka do you eat?
              </h2>
              <p className="mt-1.5 bangla-safe text-sm text-ink-secondary">
                Apnar basha ba office area choose korun — pasher kitchens age dekhabe.
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleAreaPick("all")}
                  data-testid="intro-area-all"
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-4 py-2 text-xs font-bold touch-manipulation ${
                    profile.areaSlug === "all"
                      ? "border-emerald-brand bg-emerald-brand text-surface"
                      : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink hover:bg-subtle"
                  }`}
                >
                  All Dhaka
                </button>
                {POPULAR_AREAS.map((area) => {
                  const active = profile.areaSlug === area.slug;
                  return (
                    <button
                      key={area.slug}
                      type="button"
                      onClick={() => handleAreaPick(area.slug)}
                      data-testid={`intro-area-${area.slug}`}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-4 py-2 text-xs font-bold touch-manipulation ${
                        active
                          ? "border-emerald-brand bg-emerald-brand text-surface"
                          : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink hover:bg-subtle"
                      }`}
                    >
                      {area.nameEn}
                    </button>
                  );
                })}
              </div>
            </m.section>
          ) : null}

          {step === 4 ? (
            <m.section
              key="intro-step-4"
              variants={STEP_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              data-testid="intro-cooking-step"
              className="rounded-[28px] border border-[rgba(15,118,110,0.2)] bg-surface p-7 text-center shadow-[0_16px_40px_rgba(17,24,21,0.06)]"
            >
              <p className="text-xs font-bold text-emerald-brand">
                Cooking your feed…
              </p>
              <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink">
                <span className="tnum text-ojon-gradient">
                  {targets.kcalTarget} kcal
                </span>{" "}
                ·{" "}
                <span className="tnum text-emerald-brand">
                  {targets.proteinTargetG}g
                </span>{" "}
                protein
              </h2>
              <p className="mt-2 bangla-safe text-sm text-ink-secondary">
                {profile.weightKg} kg · {targets.goalMeta.shortLabel} locked in. Let&rsquo;s eat clean, W!
              </p>
            </m.section>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="mx-auto w-full max-w-lg text-center text-xs text-ink-muted">
        Update anytime inside My Ojon Profile
      </div>
    </div>
  );
}
