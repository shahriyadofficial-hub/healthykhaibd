/**
 * Ephemeral Dhaka health/food/fitness stranger chat (`Adda`).
 * Inspired by `twostrangers.bd`:
 * - Zero login required, zero persisted chat history (in-memory only).
 * - Top-right `Find HealthBuddy` button.
 * - Gradual 1-question-at-a-time profile builder OR "Update full profile at once".
 * - Real-time health profile percentage match with shared reasons.
 * - Unlimited chat -> Become Buddy -> Mutual Opt-in Health Goal Share.
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  CheckCircle2,
  EyeOff,
  Flag,
  HeartHandshake,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  UserPlus,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { SPRING_SNAPPY, TAP_SCALE } from "@/lib/motion";
import { containsBdPhonePattern, containsUrlPattern } from "@/modules/buddy/schemas";
import { useOjonProfile } from "@/modules/ojon-profile/store";
import {
  ADDA_PROFILE_STORAGE_KEY,
  ADDA_QUESTIONS,
  getOptionLabel,
  getProfileCompleteness,
  pickBestStranger,
  type AddaProfile,
  type AddaQuestionKey,
  type MatchResult,
} from "../profile-matcher";

type AddaStage = "lobby" | "question" | "matching" | "chat";

interface EphemeralMessage {
  readonly id: string;
  readonly sender: "me" | "stranger" | "system";
  readonly text: string;
}

function readLocalAddaProfile(): AddaProfile {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ADDA_PROFILE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, string> = {};
    for (const q of ADDA_QUESTIONS) {
      const val = parsed[q.key];
      if (typeof val === "string" && q.options.some((o) => o.value === val)) {
        clean[q.key] = val;
      }
    }
    return clean as AddaProfile;
  } catch {
    return {};
  }
}

function saveLocalAddaProfile(profile: AddaProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ADDA_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Non-fatal in private browsing.
  }
}

export function AddaClient() {
  const { profile: ojonProfile, targets } = useOjonProfile();

  const [addaProfile, setAddaProfile] = useState<AddaProfile>({});
  const [stage, setStage] = useState<AddaStage>("lobby");
  const [activeQuestionKey, setActiveQuestionKey] = useState<AddaQuestionKey>("goal");
  const [fullProfileOpen, setFullProfileOpen] = useState(false);

  // Ephemeral session-only state (never saved to localStorage or server).
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [messages, setMessages] = useState<EphemeralMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [isBuddy, setIsBuddy] = useState(false);
  const [myGoalShared, setMyGoalShared] = useState(false);
  const [peerGoalShared, setPeerGoalShared] = useState(false);
  const [reportedToast, setReportedToast] = useState(false);

  const replyCursorRef = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setAddaProfile(readLocalAddaProfile());
    });
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const completeness = useMemo(
    () => getProfileCompleteness(addaProfile),
    [addaProfile]
  );

  const updateAnswer = (key: AddaQuestionKey, value: string) => {
    const next = { ...addaProfile, [key]: value } as AddaProfile;
    setAddaProfile(next);
    saveLocalAddaProfile(next);
    return next;
  };

  const resetEphemeralChat = () => {
    setMessages([]);
    setDraft("");
    setWarning(null);
    setIsBuddy(false);
    setMyGoalShared(false);
    setPeerGoalShared(false);
    setReportedToast(false);
    replyCursorRef.current = 0;
  };

  const startMatch = (profileSnapshot: AddaProfile, excludeId?: string) => {
    resetEphemeralChat();
    setStage("matching");

    window.setTimeout(() => {
      const result = pickBestStranger(profileSnapshot, excludeId);
      setMatch(result);
      setMessages([
        {
          id: "sys-start",
          sender: "system",
          text: `Matched (${result.scorePercent}%). Ephemeral session — leaving clears this chat completely.`,
        },
        {
          id: `stranger-open-${result.stranger.id}`,
          sender: "stranger",
          text: result.stranger.opener,
        },
      ]);
      setStage("chat");
    }, 650);
  };

  const handleFindHealthBuddy = () => {
    if (completeness.answered === 0) {
      setActiveQuestionKey("goal");
      setStage("question");
      return;
    }
    startMatch(addaProfile, match?.stranger.id);
  };

  const handleAnswerGradual = (key: AddaQuestionKey, value: string) => {
    const next = updateAnswer(key, value);
    const nextStatus = getProfileCompleteness(next);
    // Gradually ask 1 more question if fewer than 2 answered, otherwise match right away!
    if (nextStatus.answered < 2 && nextStatus.nextMissingKey) {
      setActiveQuestionKey(nextStatus.nextMissingKey);
      return;
    }
    startMatch(next, match?.stranger.id);
  };

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !match) return;

    if (containsBdPhonePattern(trimmed)) {
      setWarning("For your safety, please don't share phone numbers in anonymous Adda.");
      return;
    }
    if (containsUrlPattern(trimmed)) {
      setWarning("External links are paused inside Adda to keep chats safe.");
      return;
    }

    setWarning(null);
    const userMsg: EphemeralMessage = {
      id: `me-${Date.now()}`,
      sender: "me",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setDraft("");

    // Natural ephemeral demo reply from the matched health stranger.
    const hints = match.stranger.replyHints;
    const replyText = hints[replyCursorRef.current % hints.length]!;
    replyCursorRef.current += 1;

    window.setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          id: `stranger-${Date.now()}`,
          sender: "stranger",
          text: replyText,
        },
      ]);
    }, 700);
  };

  const handleBecomeBuddy = () => {
    if (!match || isBuddy) return;
    setIsBuddy(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `sys-buddy-${Date.now()}`,
        sender: "system",
        text: `You and ${match.stranger.codename} are now Buddies! Both can now opt in to share health goals.`,
      },
    ]);
  };

  const handleShareGoal = () => {
    if (!match || !isBuddy || myGoalShared) return;
    setMyGoalShared(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `sys-goal-req-${Date.now()}`,
        sender: "system",
        text: `You offered to share your health goal. Waiting for ${match.stranger.codename}...`,
      },
    ]);
    window.setTimeout(() => {
      setPeerGoalShared(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-goal-both-${Date.now()}`,
          sender: "system",
          text: `${match.stranger.codename} accepted! Shared Health Goals unlocked below.`,
        },
      ]);
    }, 800);
  };

  const handleReport = () => {
    setReportedToast(true);
    window.setTimeout(() => {
      startMatch(addaProfile, match?.stranger.id);
    }, 900);
  };

  const currentQuestion =
    ADDA_QUESTIONS.find((q) => q.key === activeQuestionKey) ?? ADDA_QUESTIONS[0]!;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      {/* ================= TOP BAR WITH `FIND HEALTHBUDDY` CORNER CTA ================= */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[26px] border border-hairline bg-surface p-4 shadow-[0_6px_22px_rgba(17,24,21,0.04)] sm:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink">
              Adda
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 text-[10px] font-bold text-emerald-badge">
              <EyeOff className="h-3 w-3" aria-hidden="true" />
              <span>No History</span>
            </span>
          </div>
          <p className="mt-0.5 text-xs font-medium text-ink-secondary">
            Zero-login Dhaka chat · health, food &amp; fitness strangers
          </p>
        </div>

        <m.button
          type="button"
          whileTap={TAP_SCALE}
          transition={SPRING_SNAPPY}
          onClick={handleFindHealthBuddy}
          data-testid="adda-find-buddy-btn"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand sm:px-5 sm:text-sm"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Find HealthBuddy</span>
        </m.button>
      </header>

      <AnimatePresence mode="wait">
        {/* ================= LOBBY VIEW ================= */}
        {stage === "lobby" ? (
          <m.section
            key="lobby"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            style={{ backgroundImage: "var(--grad-hero-mesh)" }}
            className="rounded-[28px] border border-hairline bg-surface p-5 shadow-[0_10px_30px_rgba(17,24,21,0.05)] sm:p-7"
          >
            <div className="mx-auto max-w-xl text-center">
              <p className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.2)] bg-surface/90 px-3 py-1 text-xs font-bold text-emerald-badge">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>No Login · No Chat History · Ephemeral Match</span>
              </p>

              <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                Talk food, protein &amp; Dhaka life with someone on your wavelength.
              </h2>

              <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
                Answer just a question or two to unlock your{" "}
                <strong className="text-ink">Health Profile % Match</strong>. Chat as long as
                you want, become Buddies, and share goals only when{" "}
                <strong className="text-ink">both</strong> agree.
              </p>

              {/* Profile match readiness meter */}
              <div className="mx-auto mt-5 max-w-md rounded-2xl border border-hairline bg-surface/90 p-3.5 text-left">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-ink">Match Profile Ready</span>
                  <span className="tnum text-emerald-badge">
                    {completeness.answered}/{completeness.total} ({completeness.percent}%)
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-subtle">
                  <div
                    className="h-full rounded-full bg-emerald-brand transition-all duration-300"
                    style={{ width: `${completeness.percent}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-ink-secondary">
                  Preview matching uses ephemeral demo strangers while live Dhaka rooms roll out.
                </p>
              </div>

              <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuestionKey(completeness.nextMissingKey ?? "goal");
                    setStage("question");
                  }}
                  data-testid="adda-start-gradual-btn"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-bold text-white transition-colors hover:bg-emerald-deep sm:w-auto"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {completeness.answered === 0
                      ? "Answer 1 Quick Question"
                      : completeness.nextMissingKey
                        ? "Answer Next Question"
                        : "Start Matching Now"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setFullProfileOpen(true)}
                  data-testid="adda-full-profile-btn"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-hairline bg-surface px-5 text-sm font-bold text-ink transition-colors hover:bg-subtle sm:w-auto"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>Update Full Profile</span>
                </button>
              </div>
            </div>
          </m.section>
        ) : null}

        {/* ================= GRADUAL 1-BY-1 QUESTION CARD ================= */}
        {stage === "question" ? (
          <m.section
            key={`q-${currentQuestion.key}`}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.2 }}
            className="rounded-[28px] border border-hairline bg-surface p-5 shadow-[0_10px_30px_rgba(17,24,21,0.05)] sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5" aria-label="Profile progress">
                {ADDA_QUESTIONS.map((q) => (
                  <span
                    key={q.key}
                    className={`h-2 rounded-full transition-all ${
                      addaProfile[q.key]
                        ? "w-6 bg-emerald-brand"
                        : q.key === currentQuestion.key
                          ? "w-6 bg-terracotta"
                          : "w-2 bg-hairline"
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setFullProfileOpen(true)}
                className="text-xs font-bold text-emerald-badge underline-offset-2 hover:underline"
              >
                Update all at once
              </button>
            </div>

            <h2 className="mt-4 font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              {currentQuestion.prompt}
            </h2>
            <p className="mt-1 text-xs font-medium text-ink-secondary">
              {currentQuestion.helper}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {currentQuestion.options.map((opt) => {
                const selected = addaProfile[currentQuestion.key] === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleAnswerGradual(currentQuestion.key, opt.value)}
                    data-testid={`adda-opt-${currentQuestion.key}-${opt.value}`}
                    className={`flex min-h-[60px] flex-col items-start justify-center rounded-2xl border px-4 py-3 text-left transition-colors touch-manipulation ${
                      selected
                        ? "border-emerald-brand bg-mint-soft"
                        : "border-hairline bg-canvas hover:border-emerald-brand/40 hover:bg-subtle"
                    }`}
                  >
                    <span className="text-sm font-extrabold text-ink">{opt.label}</span>
                    <span className="text-xs text-ink-secondary">{opt.sublabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStage("lobby")}
                className="text-xs font-bold text-ink-secondary hover:text-ink"
              >
                ← Back
              </button>
              {completeness.answered > 0 ? (
                <button
                  type="button"
                  onClick={() => startMatch(addaProfile)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-subtle px-4 text-xs font-bold text-ink hover:bg-hairline"
                >
                  Skip &amp; match now →
                </button>
              ) : null}
            </div>
          </m.section>
        ) : null}

        {/* ================= MATCHING TRANSITION ================= */}
        {stage === "matching" ? (
          <m.section
            key="matching"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[260px] flex-col items-center justify-center rounded-[28px] border border-hairline bg-surface p-8 text-center"
          >
            <span className="inline-flex h-14 w-14 animate-pulse items-center justify-center rounded-full bg-mint-soft text-emerald-brand">
              <Sparkles className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-xl font-extrabold text-ink">
              Finding your Dhaka HealthBuddy…
            </h2>
            <p className="mt-1 text-xs font-medium text-ink-secondary">
              Calculating health profile match % · zero history stored
            </p>
          </m.section>
        ) : null}

        {/* ================= EPHEMERAL CHAT ROOM ================= */}
        {stage === "chat" && match ? (
          <m.section
            key={`chat-${match.stranger.id}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            data-testid="adda-chat-room"
            className="overflow-hidden rounded-[28px] border border-hairline bg-surface shadow-[0_12px_34px_rgba(17,24,21,0.06)]"
          >
            {/* Match header with % compatibility */}
            <div className="border-b border-hairline bg-canvas/90 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-extrabold text-ink">
                      {match.stranger.codename}
                    </h2>
                    <span
                      data-testid="adda-match-percent"
                      className="tnum inline-flex items-center gap-1 rounded-full bg-emerald-brand px-2.5 py-0.5 text-[11px] font-extrabold text-white"
                    >
                      {match.scorePercent}% Match
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-secondary">{match.stranger.bio}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {match.sharedReasons.map((reason) => (
                      <span
                        key={reason}
                        className="rounded-full bg-mint-soft px-2 py-0.5 text-[10px] font-bold text-emerald-badge"
                      >
                        {reason}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startMatch(addaProfile, match.stranger.id)}
                    data-testid="adda-next-stranger-btn"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-hairline bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Next</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReport}
                    aria-label="Report stranger and skip"
                    className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary hover:bg-danger-soft hover:text-danger"
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Mutual Buddy & Goal Share action strip */}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
                {!isBuddy ? (
                  <button
                    type="button"
                    onClick={handleBecomeBuddy}
                    data-testid="adda-be-buddy-btn"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-emerald-tint px-3.5 text-xs font-bold text-emerald-badge hover:bg-emerald-brand hover:text-white"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Be Buddy</span>
                  </button>
                ) : (
                  <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-mint-soft px-3.5 text-xs font-bold text-emerald-badge">
                    <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Buddies</span>
                  </span>
                )}

                {isBuddy && !myGoalShared ? (
                  <button
                    type="button"
                    onClick={handleShareGoal}
                    data-testid="adda-share-goal-btn"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-terracotta px-3.5 text-xs font-bold text-white hover:opacity-95"
                  >
                    <Target className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Share Health Goal</span>
                  </button>
                ) : null}

                {completeness.nextMissingKey ? (
                  <button
                    type="button"
                    onClick={() => setFullProfileOpen(true)}
                    className="ml-auto text-[11px] font-bold text-ink-secondary hover:text-emerald-badge"
                  >
                    Improve match ({completeness.percent}%)
                  </button>
                ) : null}
              </div>
            </div>

            {/* Shared Health Goals Card (only after BOTH opt in) */}
            {myGoalShared && peerGoalShared ? (
              <div
                data-testid="adda-shared-goals-card"
                className="mx-4 mt-3 grid grid-cols-1 gap-2.5 rounded-2xl border border-[rgba(15,118,110,0.22)] bg-mint-soft/70 p-3.5 sm:grid-cols-2"
              >
                <div className="rounded-xl bg-surface p-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-badge">
                    Your Goal
                  </p>
                  <p className="mt-1 text-xs font-bold text-ink">
                    {targets.goalMeta.shortLabel} ·{" "}
                    <span className="tnum">{targets.kcalTarget} kcal / {targets.proteinTargetG}g P</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-secondary">
                    {getOptionLabel("foodVibe", addaProfile.foodVibe)} ·{" "}
                    {getOptionLabel("workoutStyle", addaProfile.workoutStyle)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-terracotta-ink">
                    {match.stranger.codename}
                  </p>
                  <p className="mt-1 text-xs font-bold text-ink">
                    {match.stranger.goalSummary}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-badge">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    <span>Mutually shared</span>
                  </p>
                </div>
              </div>
            ) : null}

            {/* Messages scroll area */}
            <div className="flex max-h-[380px] min-h-[260px] flex-col gap-2.5 overflow-y-auto p-4">
              {reportedToast ? (
                <p className="rounded-xl bg-danger-soft px-3 py-2 text-center text-xs font-bold text-danger">
                  Reported &amp; skipped. Pairing someone new…
                </p>
              ) : null}

              {messages.map((msg) =>
                msg.sender === "system" ? (
                  <p
                    key={msg.id}
                    className="mx-auto max-w-[90%] rounded-full bg-subtle px-3 py-1 text-center text-[11px] font-medium text-ink-secondary"
                  >
                    {msg.text}
                  </p>
                ) : (
                  <div
                    key={msg.id}
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.sender === "me"
                        ? "ml-auto bg-emerald-brand text-white"
                        : "mr-auto border border-hairline bg-canvas text-ink"
                    }`}
                  >
                    {msg.text}
                  </div>
                )
              )}
              <div ref={messagesEndRef} />
            </div>

            {warning ? (
              <p
                role="alert"
                className="mx-4 mb-2 rounded-xl bg-apricot-soft px-3 py-2 text-xs font-bold text-terracotta-ink"
              >
                {warning}
              </p>
            ) : null}

            {/* Input bar */}
            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-2 border-t border-hairline bg-canvas/70 p-3"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Say hi, share what you ate today…"
                aria-label="Message"
                className="min-h-[44px] flex-1 rounded-full border border-hairline bg-surface px-4 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-brand text-white transition-colors hover:bg-emerald-deep disabled:opacity-40"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </m.section>
        ) : null}
      </AnimatePresence>

      {/* ================= FULL PROFILE AT ONCE SHEET ================= */}
      <GlassSheet
        isOpen={fullProfileOpen}
        onClose={() => setFullProfileOpen(false)}
        title="Full Adda Profile"
        description="Update everything at once to boost your HealthBuddy match %."
      >
        <div className="space-y-4">
          {ADDA_QUESTIONS.map((q) => (
            <div key={q.key} className="space-y-2">
              <p className="text-xs font-extrabold text-ink">{q.prompt}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {q.options.map((opt) => {
                  const active = addaProfile[q.key] === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateAnswer(q.key, opt.value)}
                      className={`min-h-[42px] rounded-xl border px-3 py-1.5 text-left text-xs font-bold transition-colors ${
                        active
                          ? "border-emerald-brand bg-mint-soft text-emerald-badge"
                          : "border-hairline bg-canvas text-ink hover:bg-subtle"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <p className="text-center text-[11px] text-ink-secondary">
            Saved locally on this device for matching ({ojonProfile.weightKg} kg Ojon profile stays private).
          </p>

          <button
            type="button"
            onClick={() => {
              setFullProfileOpen(false);
              startMatch(addaProfile, match?.stranger.id);
            }}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-bold text-white hover:bg-emerald-deep"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Save &amp; Find HealthBuddy</span>
          </button>
        </div>
      </GlassSheet>
    </div>
  );
}
