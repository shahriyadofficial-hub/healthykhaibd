/**
 * Interactive 5-card Gen-Z Dhaka Banglish habit quiz & score reveal for `/ojon`.
 * Animates strictly GPU-composited properties (`transform`, `opacity`) inside root `<LazyMotion>`,
 * enforces `>= 44px` tactile touch targets, and displays the score with `.text-ojon-gradient .tnum`.
 *
 * Implements docs/02-PRD.md (Story 1.2) and docs/01-BRANDING-DESIGN.md (§3, §5.1–§5.2, §6).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Coffee,
  Droplets,
  Dumbbell,
  Moon,
  RotateCcw,
  Smartphone,
  Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useState } from "react";

import { EASE_OUT_APPLE, SPRING_SNAPPY, TAP_SCALE } from "@/lib/motion";
import {
  HABIT_QUESTIONS,
  isCompleteHabitAnswers,
  type HabitAnswers,
  type HabitQuestionId,
  type OjonScoreResult,
  type PartialHabitAnswers,
  type ScoreArchetypeTone,
} from "../score";
import { useOjonProfile } from "../store";

export interface HabitQuizProps {
  /** Current saved habit answers (may be partial while quiz is in progress). */
  readonly answers: PartialHabitAnswers;
  /** Computed Ojon Score result once all 5 habits are answered, or `null` while incomplete. */
  readonly scoreResult: OjonScoreResult | null;
  /** Called whenever the user taps an answer button for a habit question. */
  readonly onSelectAnswer: <K extends HabitQuestionId>(
    questionId: K,
    value: HabitAnswers[K]
  ) => void;
  /** Resets all 5 habit answers back to step 1. */
  readonly onResetQuiz: () => void;
  /** Optional callback fired when all 5 answers complete a fresh score calculation. */
  readonly onQuizCompleted?: (nextAnswers: HabitAnswers) => void;
}

const QUESTION_ICONS: Record<HabitQuestionId, LucideIcon> = {
  screenTime: Smartphone,
  pushups: Dumbbell,
  chaCups: Coffee,
  sleepHours: Moon,
  waterGlasses: Droplets,
};

const CARD_SLIDE_VARIANTS = {
  initial: { opacity: 0, x: 18 },
  animate: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.24, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    x: -18,
    transition: { duration: 0.16, ease: EASE_OUT_APPLE },
  },
};

const RESULT_REVEAL_VARIANTS = {
  initial: { opacity: 0, y: 12, scale: 0.98 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.3, ease: EASE_OUT_APPLE },
  },
};

const TONE_BADGE_STYLES: Record<ScoreArchetypeTone, string> = {
  mint: "border-[rgba(16,185,129,0.24)] bg-mint-soft text-emerald-deep",
  emerald: "border-[rgba(15,118,110,0.22)] bg-mint-soft text-emerald-deep",
  terracotta: "border-[rgba(234,88,12,0.22)] bg-apricot-soft text-[#9A3412]",
  amber: "border-[rgba(217,119,6,0.24)] bg-[#FEF3C7] text-[#92400E]",
};

function findFirstUnansweredStep(answers: PartialHabitAnswers): number {
  const idx = HABIT_QUESTIONS.findIndex((q) => !answers[q.id]);
  return idx === -1 ? 0 : idx;
}

/**
 * Step-by-step Gen-Z Banglish habit quiz with tactile cards and score breakdown reveal.
 */
export function HabitQuiz({
  answers,
  scoreResult,
  onSelectAnswer,
  onResetQuiz,
  onQuizCompleted,
}: HabitQuizProps) {
  const { profile, targets } = useOjonProfile();

  const [stepIndex, setStepIndex] = useState<number>(() =>
    findFirstUnansweredStep(answers)
  );
  const [isEditingQuiz, setIsEditingQuiz] = useState<boolean>(false);

  const isComplete = isCompleteHabitAnswers(answers) && scoreResult !== null;
  const showResultView = isComplete && !isEditingQuiz;

  const currentQuestion = HABIT_QUESTIONS[stepIndex] ?? HABIT_QUESTIONS[0];
  const CurrentIcon = QUESTION_ICONS[currentQuestion.id];

  const handleOptionTap = useCallback(
    (value: string) => {
      const qId = currentQuestion.id;
      const nextDraft: PartialHabitAnswers = {
        ...answers,
        [qId]: value,
      };

      onSelectAnswer(qId, value as HabitAnswers[typeof qId]);

      if (stepIndex < HABIT_QUESTIONS.length - 1) {
        setStepIndex(stepIndex + 1);
        return;
      }

      if (isCompleteHabitAnswers(nextDraft)) {
        setIsEditingQuiz(false);
        onQuizCompleted?.(nextDraft);
      } else {
        setStepIndex(findFirstUnansweredStep(nextDraft));
      }
    },
    [answers, currentQuestion.id, onQuizCompleted, onSelectAnswer, stepIndex]
  );

  const handleStartEdit = useCallback(() => {
    setStepIndex(0);
    setIsEditingQuiz(true);
  }, []);

  const handleRetake = useCallback(() => {
    onResetQuiz();
    setStepIndex(0);
    setIsEditingQuiz(true);
  }, [onResetQuiz]);

  if (showResultView && scoreResult) {
    return (
      <m.section
        aria-label="Ojon Habit Score Result"
        variants={RESULT_REVEAL_VARIANTS}
        initial="initial"
        animate="animate"
        className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${TONE_BADGE_STYLES[scoreResult.tone]}`}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{scoreResult.badge}</span>
          </span>

          <span className="tnum rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-3 py-1 text-xs font-semibold text-ink-secondary">
            {profile.weightKg} kg · {targets.goalMeta.shortLabel}
          </span>
        </div>

        {/* Big Apple Health Score Number */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wide text-ink-muted">
              Your Ojon Habit Score
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                data-testid="ojon-score-value"
                className="text-ojon-gradient tnum font-display text-6xl font-extrabold leading-none tracking-[-0.04em] sm:text-7xl"
              >
                {scoreResult.score}
              </span>
              <span className="tnum font-display text-xl font-bold text-ink-muted">
                / 100
              </span>
            </div>
          </div>

          <div className="sm:text-right">
            <h2
              data-testid="ojon-archetype-name"
              className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl"
            >
              {scoreResult.archetype}
            </h2>
            <p className="bangla-safe text-sm font-semibold text-emerald-brand">
              {scoreResult.archetypeBn}
            </p>
          </div>
        </div>

        <p className="mt-4 bangla-safe rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-4 py-3 text-sm leading-relaxed text-ink">
          {scoreResult.blurb}
        </p>

        <p className="mt-2.5 bangla-safe text-xs font-medium text-emerald-deep">
          {scoreResult.goalTip}
        </p>

        {/* 5-Habit Breakdown */}
        <ul className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {scoreResult.breakdown.map((item) => {
            const Icon = QUESTION_ICONS[item.id];
            const ratio = item.points / item.maxPoints;
            const barColor =
              item.status === "strong"
                ? "bg-emerald-brand"
                : item.status === "steady"
                  ? "bg-mint-brand"
                  : "bg-terracotta";

            return (
              <li
                key={item.id}
                className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-emerald-brand border border-[rgba(17,24,21,0.08)]">
                      <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink-muted">
                        {item.label}
                      </p>
                      <p className="truncate text-sm font-bold text-ink">
                        {item.shortStat}
                      </p>
                    </div>
                  </div>
                  <span className="tnum shrink-0 text-xs font-bold text-ink-secondary">
                    {item.points}/{item.maxPoints}
                  </span>
                </div>

                {/* Transform-only scaleX bar to stay 60fps on budget Android devices */}
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[rgba(17,24,21,0.08)]">
                  <div
                    className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${barColor}`}
                    style={{ transform: `scaleX(${ratio})` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <m.button
            type="button"
            whileTap={TAP_SCALE}
            transition={SPRING_SNAPPY}
            onClick={handleStartEdit}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.12)] bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-emerald-brand/50 hover:bg-mint-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            Edit Answers
          </m.button>

          <m.button
            type="button"
            whileTap={TAP_SCALE}
            transition={SPRING_SNAPPY}
            onClick={handleRetake}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle px-4 py-2 text-sm font-semibold text-ink-secondary transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Reset Quiz</span>
          </m.button>
        </div>
      </m.section>
    );
  }

  const selectedValue = answers[currentQuestion.id];

  return (
    <section
      aria-label="Ojon Habit Check Quiz"
      className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
    >
      {/* Progress & Step Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-mint-soft text-emerald-brand">
            <CurrentIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div>
            <p className="tnum text-xs font-semibold text-ink-muted">
              Habit {stepIndex + 1} of {HABIT_QUESTIONS.length} ·{" "}
              {currentQuestion.categoryLabel}
            </p>
          </div>
        </div>

        {/* 5 interactive progress dots with >= 44x44px touch targets */}
        <div
          role="tablist"
          aria-label="Habit quiz progress"
          className="flex items-center gap-0.5"
        >
          {HABIT_QUESTIONS.map((q, idx) => {
            const isCurrent = idx === stepIndex;
            const isAnswered = Boolean(answers[q.id]);

            return (
              <button
                key={q.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={`Question ${idx + 1}: ${q.categoryLabel}`}
                onClick={() => setStepIndex(idx)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <span
                  aria-hidden="true"
                  className={`block h-2.5 rounded-full transition-transform duration-200 ${
                    isCurrent
                      ? "w-6 bg-emerald-brand"
                      : isAnswered
                        ? "w-2.5 bg-mint-brand"
                        : "w-2.5 bg-[rgba(17,24,21,0.14)]"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Animated Single-Question Card (opacity + x transform only) */}
      <AnimatePresence mode="wait">
        <m.div
          key={currentQuestion.id}
          variants={CARD_SLIDE_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          className="mt-4"
        >
          <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">
            {currentQuestion.title}
          </h2>
          <p className="mt-1.5 bangla-safe text-sm text-ink-secondary">
            {currentQuestion.subtitleBn}
          </p>

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {currentQuestion.options.map((option) => {
              const isSelected = selectedValue === option.value;

              return (
                <m.button
                  key={option.value}
                  type="button"
                  whileTap={TAP_SCALE}
                  transition={SPRING_SNAPPY}
                  onClick={() => handleOptionTap(option.value)}
                  aria-pressed={isSelected}
                  className={`flex min-h-[64px] w-full items-center justify-between gap-3 rounded-[20px] border px-4 py-3 text-left transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                    isSelected
                      ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                      : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink hover:border-emerald-brand/40 hover:bg-mint-soft/40"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold tracking-tight">
                      {option.label}
                    </p>
                    <p className="mt-0.5 bangla-safe text-xs text-ink-secondary">
                      {option.sublabel}
                    </p>
                  </div>

                  <span
                    aria-hidden="true"
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                      isSelected
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : "border-[rgba(17,24,21,0.12)] bg-surface text-transparent"
                    }`}
                  >
                    <Check className="h-4 w-4" strokeWidth={2.25} />
                  </span>
                </m.button>
              );
            })}
          </div>
        </m.div>
      </AnimatePresence>

      {/* Footer Navigation Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(17,24,21,0.08)] pt-4">
        <button
          type="button"
          onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
          disabled={stepIndex === 0}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Previous</span>
        </button>

        {isComplete ? (
          <button
            type="button"
            onClick={() => setIsEditingQuiz(false)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            View My Score ({scoreResult?.score}/100)
          </button>
        ) : (
          <span className="text-xs font-medium text-ink-muted">
            Tap an option to continue
          </span>
        )}
      </div>
    </section>
  );
}
