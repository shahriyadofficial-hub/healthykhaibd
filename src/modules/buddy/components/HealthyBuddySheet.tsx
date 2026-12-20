/**
 * HealthyBuddy interactive bottom sheet (`GlassSheet`) with 2-step pseudonymous
 * onboarding, 3 discovery/connection tabs (`Best Matches`, `Explore People`, `My Buddies`),
 * 1-tap cheers, safety controls (Remove/Block/Report), and lightweight polling chat.
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.A, §3.B).
 */
"use client";

import {
  ArrowLeft,
  Check,
  Coffee,
  Dumbbell,
  Egg,
  Footprints,
  MessageCircle,
  MoreVertical,
  Send,
  ShieldAlert,
  Soup,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlassSheet } from "@/components/GlassSheet";
import type {
  BuddyAvatarId,
  OjonGoalType,
  PublicBuddyDTO,
} from "@/lib/supabase/types";
import {
  BUDDY_AVATAR_IDS,
  BUDDY_AVATAR_LABELS,
  BUDDY_CHEERS,
  BUDDY_GOAL_LABELS,
  BUDDY_MAX_ACCEPTED_CONNECTIONS,
  bucketWeightZone,
} from "../schemas";

export interface HealthyBuddySheetProps {
  /** Controls whether the HealthyBuddy GlassSheet is open. */
  isOpen: boolean;
  /** Called when the user closes or dismisses the sheet. */
  onClose: () => void;
  /** Whether the user currently has a verified HealthyKhai session. */
  isAuthenticated: boolean;
  /** Optional callback to open the WhatsApp Join/Register sheet when a signed-out user taps Join HealthyBuddy. */
  onRequireAuth?: () => void;
  /** Optional user goal type from My Ojon profile to prefill onboarding. */
  defaultGoalType?: OjonGoalType | null;
  /** Optional user weight in kg from My Ojon profile to prefill bucketed weight_zone. */
  defaultWeightKg?: number | null;
  /** Optional user area slug from session/profile to prefill Dhaka area. */
  defaultAreaSlug?: string | null;
  /** Optional user streak count from My Ojon streak store. */
  defaultStreakCount?: number;
  /** Optional user Ojon Score (0-100) from My Ojon profile. */
  defaultOjonScore?: number | null;
  /** Optional initial tab when opening the sheet (defaults to "matches"). */
  initialTab?: "matches" | "explore" | "buddies";
}

interface BuddyProfileData {
  user_id: string;
  handle: string;
  avatar_id: BuddyAvatarId;
  goal_type: OjonGoalType;
  weight_zone: string;
  area_slug: string | null;
  bio_short: string | null;
  streak_count: number;
  ojon_score: number | null;
  is_discoverable: boolean;
}

interface BuddyMessageItem {
  id: string;
  sender_id: string;
  receiver_id: string;
  message_type: "text" | "cheer";
  body: string;
  created_at: string;
}

type ActiveTab = "matches" | "explore" | "buddies";

const REPORT_REASONS = [
  "Spam or promotion",
  "Harassment or rude message",
  "Asking for phone number or link",
  "Impersonation",
] as const;

function AvatarBadge({
  avatarId,
  size = "md",
}: {
  avatarId: BuddyAvatarId;
  size?: "sm" | "md" | "lg";
}) {
  const iconClass =
    size === "lg" ? "h-6 w-6" : size === "sm" ? "h-4 w-4" : "h-5 w-5";
  const boxClass =
    size === "lg"
      ? "h-12 w-12 rounded-2xl"
      : size === "sm"
      ? "h-8 w-8 rounded-xl"
      : "h-10 w-10 rounded-xl";

  const icon = (() => {
    switch (avatarId) {
      case "dumbbell":
        return <Dumbbell className={iconClass} />;
      case "tea_cup":
        return <Coffee className={iconClass} />;
      case "boiled_egg":
        return <Egg className={iconClass} />;
      case "running_shoe":
        return <Footprints className={iconClass} />;
      case "bowl":
      default:
        return <Soup className={iconClass} />;
    }
  })();

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-emerald-tint text-emerald-badge ${boxClass}`}
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}

export function HealthyBuddySheet({
  isOpen,
  onClose,
  isAuthenticated,
  onRequireAuth,
  defaultGoalType,
  defaultWeightKg,
  defaultAreaSlug,
  defaultStreakCount = 0,
  defaultOjonScore = null,
  initialTab = "matches",
}: HealthyBuddySheetProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [profile, setProfile] = useState<BuddyProfileData | null>(null);

  // 2-step onboarding state
  const [setupStep, setSetupStep] = useState<1 | 2>(1);
  const [handleInput, setHandleInput] = useState("");
  const [avatarInput, setAvatarInput] = useState<BuddyAvatarId>("bowl");
  const [bioInput, setBioInput] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Tabs & data state
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
  const [matches, setMatches] = useState<PublicBuddyDTO[]>([]);
  const [people, setPeople] = useState<PublicBuddyDTO[]>([]);
  const [buddies, setBuddies] = useState<PublicBuddyDTO[]>([]);
  const [incoming, setIncoming] = useState<PublicBuddyDTO[]>([]);
  const [outgoing, setOutgoing] = useState<PublicBuddyDTO[]>([]);
  const [busyPeerId, setBusyPeerId] = useState<string | null>(null);

  // Safety menu & report state
  const [openMenuPeerId, setOpenMenuPeerId] = useState<string | null>(null);
  const [reportingPeer, setReportingPeer] = useState<PublicBuddyDTO | null>(null);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);

  // Chat state
  const [activeChatPeer, setActiveChatPeer] = useState<PublicBuddyDTO | null>(null);
  const [messages, setMessages] = useState<BuddyMessageItem[]>([]);
  const [remainingIntro, setRemainingIntro] = useState<number | null>(null);
  const [chatDraft, setChatDraft] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const prefilledWeightZone = useMemo(
    () => bucketWeightZone(defaultWeightKg),
    [defaultWeightKg]
  );

  const loadBuddyState = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const profRes = await fetch("/api/buddy/profile", { cache: "no-store" });
      if (profRes.status === 401) {
        setProfile(null);
        return;
      }
      const profJson = (await profRes.json()) as {
        ok: boolean;
        data?: { profile: BuddyProfileData | null };
        error?: { message: string };
      };
      if (!profRes.ok || !profJson.ok) {
        setErrorMsg(profJson.error?.message ?? "Could not load HealthyBuddy.");
        return;
      }

      const loadedProfile = profJson.data?.profile ?? null;
      setProfile(loadedProfile);
      if (!loadedProfile) return;

      const [discoverRes, connRes] = await Promise.all([
        fetch("/api/buddy/discover", { cache: "no-store" }),
        fetch("/api/buddy/connections", { cache: "no-store" }),
      ]);

      if (discoverRes.ok) {
        const dJson = (await discoverRes.json()) as {
          ok: boolean;
          data?: { matches: PublicBuddyDTO[]; people: PublicBuddyDTO[] };
        };
        if (dJson.ok && dJson.data) {
          setMatches(dJson.data.matches);
          setPeople(dJson.data.people);
        }
      }

      if (connRes.ok) {
        const cJson = (await connRes.json()) as {
          ok: boolean;
          data?: {
            buddies: PublicBuddyDTO[];
            incoming: PublicBuddyDTO[];
            outgoing: PublicBuddyDTO[];
          };
        };
        if (cJson.ok && cJson.data) {
          setBuddies(cJson.data.buddies);
          setIncoming(cJson.data.incoming);
          setOutgoing(cJson.data.outgoing);
        }
      }
    } catch {
      setErrorMsg("Network issue while loading HealthyBuddy.");
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isOpen) {
        setActiveTab(initialTab);
        if (isAuthenticated) {
          void loadBuddyState();
        }
      } else {
        setActiveChatPeer(null);
        setOpenMenuPeerId(null);
        setReportingPeer(null);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, isAuthenticated, initialTab, loadBuddyState]);

  const fetchMessages = useCallback(async (peerId: string) => {
    try {
      const res = await fetch(
        `/api/buddy/messages?peerId=${encodeURIComponent(peerId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          messages: BuddyMessageItem[];
          remainingPreAcceptMessages: number | null;
        };
        error?: { message: string };
      };
      if (res.ok && json.ok && json.data) {
        setMessages(json.data.messages);
        setRemainingIntro(json.data.remainingPreAcceptMessages);
      } else if (!res.ok) {
        setErrorMsg(json.error?.message ?? "Could not load messages.");
      }
    } catch {
      // Keep existing thread visible on transient Dhaka 4G blips.
    }
  }, []);

  // Lightweight 6s polling while viewing an active chat thread.
  useEffect(() => {
    if (!isOpen || !activeChatPeer) return;
    const peerId = activeChatPeer.user_id;
    const initialTimer = window.setTimeout(() => {
      void fetchMessages(peerId);
    }, 0);
    const interval = window.setInterval(() => {
      void fetchMessages(peerId);
    }, 6000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [isOpen, activeChatPeer, fetchMessages]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleCreateProfile = async () => {
    setSavingProfile(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/buddy/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle: handleInput.trim(),
          avatar_id: avatarInput,
          goal_type: defaultGoalType ?? "everyday_fit",
          weight_zone: prefilledWeightZone,
          area_slug: defaultAreaSlug ?? null,
          bio_short: bioInput.trim() ? bioInput.trim() : null,
          streak_count: Math.max(0, Math.round(defaultStreakCount)),
          ojon_score: defaultOjonScore ?? null,
          is_discoverable: true,
          age_confirmed: ageConfirmed,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { profile: BuddyProfileData };
        error?: { message: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setErrorMsg(json.error?.message ?? "Could not save your buddy profile.");
        return;
      }
      setProfile(json.data.profile);
      await loadBuddyState();
    } catch {
      setErrorMsg("Could not reach the server. Please try again.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddBuddy = async (peerId: string) => {
    setBusyPeerId(peerId);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/buddy/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addresseeId: peerId }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error?.message ?? "Could not send request.");
        return;
      }
      await loadBuddyState();
    } catch {
      setErrorMsg("Network issue sending buddy request.");
    } finally {
      setBusyPeerId(null);
    }
  };

  const handleConnectionAction = async (
    peerId: string,
    action: "accept" | "decline" | "remove" | "block"
  ) => {
    setBusyPeerId(peerId);
    setOpenMenuPeerId(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/buddy/connections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerId, action }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error?.message ?? "Could not update buddy status.");
        return;
      }
      if (
        (action === "block" || action === "remove") &&
        activeChatPeer?.user_id === peerId
      ) {
        setActiveChatPeer(null);
      }
      await loadBuddyState();
    } catch {
      setErrorMsg("Network issue updating buddy status.");
    } finally {
      setBusyPeerId(null);
    }
  };

  const handleReportSubmit = async () => {
    if (!reportingPeer) return;
    setBusyPeerId(reportingPeer.user_id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/buddy/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportedUserId: reportingPeer.user_id,
          reason: reportReason,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error?.message ?? "Could not submit report.");
        return;
      }
      if (activeChatPeer?.user_id === reportingPeer.user_id) {
        setActiveChatPeer(null);
      }
      setReportingPeer(null);
      await loadBuddyState();
    } catch {
      setErrorMsg("Network issue submitting report.");
    } finally {
      setBusyPeerId(null);
    }
  };

  const handleSendMessage = async (
    body: string,
    messageType: "text" | "cheer"
  ) => {
    if (!activeChatPeer || !body.trim()) return;
    setSendingMsg(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/buddy/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverId: activeChatPeer.user_id,
          message_type: messageType,
          body: body.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error?.message ?? "Could not send message.");
        return;
      }
      if (messageType === "text") setChatDraft("");
      await fetchMessages(activeChatPeer.user_id);
    } catch {
      setErrorMsg("Network issue sending message.");
    } finally {
      setSendingMsg(false);
    }
  };

  const renderPersonCard = (person: PublicBuddyDTO) => {
    const isBusy = busyPeerId === person.user_id;
    const isMenuOpen = openMenuPeerId === person.user_id;
    const isAccepted = person.connection_status === "accepted";
    const isPending = person.connection_status === "pending";

    return (
      <div
        key={person.user_id}
        className="relative rounded-2xl border border-hairline bg-surface p-3.5"
      >
        <div className="flex items-start gap-3">
          <AvatarBadge avatarId={person.avatar_id} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-ink">
                {person.handle}
              </p>
              <button
                type="button"
                onClick={() =>
                  setOpenMenuPeerId(isMenuOpen ? null : person.user_id)
                }
                className="inline-flex h-11 w-11 -mr-2 -mt-2 items-center justify-center rounded-full text-ink-muted hover:bg-subtle hover:text-ink"
                aria-label={`Safety options for ${person.handle}`}
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <span>{BUDDY_GOAL_LABELS[person.goal_type]}</span>
              <span aria-hidden="true">·</span>
              <span className="tnum">{person.weight_zone}</span>
              {person.area_slug && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{person.area_slug}</span>
                </>
              )}
            </div>

            {person.bio_short && (
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                {person.bio_short}
              </p>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="tnum rounded-full bg-subtle px-2.5 py-1 font-medium text-ink">
                {person.streak_count}d streak
              </span>
              {person.ojon_score !== null && (
                <span className="tnum rounded-full bg-emerald-tint px-2.5 py-1 font-medium text-emerald-badge">
                  Ojon {person.ojon_score}
                </span>
              )}
              {person.match_reasons.slice(0, 2).map((reason) => (
                <span
                  key={reason}
                  className="rounded-full border border-hairline px-2 py-0.5 text-[11px] text-ink-muted"
                >
                  {reason}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Action row */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveChatPeer(person)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-hairline bg-subtle px-3 text-xs font-medium text-ink transition hover:bg-surface"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{isAccepted ? "Chat & Cheer" : "Say Hi"}</span>
          </button>

          {isAccepted ? (
            <span className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-tint px-3 text-xs font-semibold text-emerald-badge">
              <Check className="h-3.5 w-3.5" />
              Buddy
            </span>
          ) : isPending && person.is_incoming_request ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleConnectionAction(person.user_id, "accept")
                }
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-brand px-3 text-xs font-semibold text-white transition hover:bg-emerald-deep disabled:opacity-60"
              >
                Accept
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleConnectionAction(person.user_id, "decline")
                }
                className="inline-flex min-h-[44px] items-center rounded-xl border border-hairline px-2.5 text-xs text-ink-muted hover:text-ink"
              >
                Decline
              </button>
            </div>
          ) : isPending ? (
            <span className="inline-flex min-h-[44px] items-center rounded-xl bg-subtle px-3 text-xs font-medium text-ink-muted">
              Request sent
            </span>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleAddBuddy(person.user_id)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-brand px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-deep disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add Buddy</span>
            </button>
          )}
        </div>

        {/* 1-tap Safety Menu */}
        {isMenuOpen && (
          <div className="absolute right-3 top-12 z-20 w-44 rounded-xl border border-hairline bg-surface p-1.5 shadow-lg">
            {(isAccepted || isPending) && (
              <button
                type="button"
                onClick={() =>
                  void handleConnectionAction(person.user_id, "remove")
                }
                className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-ink hover:bg-subtle"
              >
                <UserMinus className="h-3.5 w-3.5" />
                Remove Buddy
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                void handleConnectionAction(person.user_id, "block")
              }
              className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-ink hover:bg-subtle"
            >
              <X className="h-3.5 w-3.5" />
              Block
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenuPeerId(null);
                setReportingPeer(person);
              }}
              className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-terracotta hover:bg-subtle"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Report
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <GlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title={activeChatPeer ? activeChatPeer.handle : "HealthyBuddy"}
      description={
        activeChatPeer
          ? `${BUDDY_GOAL_LABELS[activeChatPeer.goal_type]} · ${activeChatPeer.streak_count}d streak`
          : "Private accountability partners across Dhaka. No phone numbers or real names shared."
      }
      maxWidthClassName="max-w-lg"
    >
      <div className="space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-terracotta/30 bg-terracotta/10 px-3 py-2.5 text-xs font-medium text-terracotta"
          >
            {errorMsg}
          </div>
        )}

        {/* Report Confirmation View */}
        {reportingPeer ? (
          <div className="space-y-3 rounded-2xl border border-hairline bg-subtle p-4">
            <p className="text-sm font-semibold text-ink">
              Report {reportingPeer.handle}
            </p>
            <p className="text-xs text-ink-muted">
              Reporting also blocks this person right away so neither of you sees
              the other in discovery or chat.
            </p>
            <div className="space-y-1.5">
              {REPORT_REASONS.map((reason) => (
                <label
                  key={reason}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-hairline bg-surface px-3 text-xs text-ink"
                >
                  <input
                    type="radio"
                    name="buddy-report-reason"
                    checked={reportReason === reason}
                    onChange={() => setReportReason(reason)}
                    className="accent-[#0F766E]"
                  />
                  <span>{reason}</span>
                </label>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReportingPeer(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-hairline bg-surface text-xs font-medium text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyPeerId === reportingPeer.user_id}
                onClick={() => void handleReportSubmit()}
                className="min-h-[44px] flex-1 rounded-xl bg-terracotta text-xs font-semibold text-white disabled:opacity-60"
              >
                Report &amp; Block
              </button>
            </div>
          </div>
        ) : !isAuthenticated ? (
          /* Signed-out preview */
          <div className="space-y-4 rounded-2xl border border-hairline bg-subtle p-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-tint text-emerald-badge">
              <Users className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-ink">
                Stay consistent with a buddy
              </h3>
              <p className="text-xs leading-relaxed text-ink-muted">
                Pick a nickname and a small icon. Compare streaks, send quick
                cheers, and cheer each other on without sharing your phone number.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {BUDDY_CHEERS.slice(0, 3).map((cheer) => (
                <span
                  key={cheer}
                  className="rounded-full border border-hairline bg-surface px-2.5 py-1 text-[11px] text-ink-muted"
                >
                  {cheer}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequireAuth?.();
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-brand px-4 text-sm font-semibold text-white transition hover:bg-emerald-deep"
            >
              Sign in with WhatsApp to Join
            </button>
          </div>
        ) : loading && !profile ? (
          <div className="py-10 text-center text-xs text-ink-muted">
            Loading HealthyBuddy...
          </div>
        ) : !profile ? (
          /* 2-step pseudonymous setup */
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
              <span
                className={`rounded-full px-2.5 py-1 ${
                  setupStep === 1
                    ? "bg-emerald-brand text-white"
                    : "bg-subtle text-ink"
                }`}
              >
                Step 1 of 2
              </span>
              <span
                className={`rounded-full px-2.5 py-1 ${
                  setupStep === 2
                    ? "bg-emerald-brand text-white"
                    : "bg-subtle text-ink"
                }`}
              >
                Step 2 of 2
              </span>
            </div>

            {setupStep === 1 ? (
              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-ink">
                    Pick a nickname
                  </span>
                  <input
                    type="text"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    placeholder="e.g. MirpurRunner, ChaLover_24"
                    maxLength={24}
                    className="min-h-[44px] w-full rounded-xl border border-hairline bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-emerald-brand focus:outline-none"
                  />
                  <span className="block text-xs text-ink-muted">
                    3 to 24 characters. Letters, numbers, and underscores only.
                    Avoid phone numbers or links.
                  </span>
                </label>

                <button
                  type="button"
                  disabled={handleInput.trim().length < 3}
                  onClick={() => {
                    setErrorMsg(null);
                    setSetupStep(2);
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-brand px-4 text-sm font-semibold text-white transition hover:bg-emerald-deep disabled:opacity-50"
                >
                  Next: Choose Avatar
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-sm font-semibold text-ink">
                    Pick your icon
                  </p>
                  <div className="grid grid-cols-5 gap-2">
                    {BUDDY_AVATAR_IDS.map((id) => {
                      const selected = avatarInput === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setAvatarInput(id)}
                          aria-pressed={selected}
                          className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-xl border p-1.5 text-[10px] font-medium transition ${
                            selected
                              ? "border-emerald-brand bg-emerald-tint text-emerald-badge"
                              : "border-hairline bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          <AvatarBadge avatarId={id} size="sm" />
                          <span className="truncate max-w-full">
                            {BUDDY_AVATAR_LABELS[id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-ink">
                    Short goal note (optional)
                  </span>
                  <input
                    type="text"
                    value={bioInput}
                    onChange={(e) => setBioInput(e.target.value)}
                    placeholder="Cutting 5 kg before Eid, lunch under 180 taka"
                    maxLength={80}
                    className="min-h-[44px] w-full rounded-xl border border-hairline bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-emerald-brand focus:outline-none"
                  />
                  <span className="tnum block text-xs text-ink-muted">
                    {bioInput.length}/80 characters · Weight zone saved as{" "}
                    {prefilledWeightZone}
                  </span>
                </label>

                <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-hairline bg-subtle px-3 py-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={ageConfirmed}
                    onChange={(e) => setAgeConfirmed(e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-[#0F766E]"
                  />
                  <span>I confirm that I am 18 years or older.</span>
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSetupStep(1)}
                    className="min-h-[44px] rounded-xl border border-hairline bg-surface px-4 text-sm font-medium text-ink"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={savingProfile || !ageConfirmed}
                    onClick={() => void handleCreateProfile()}
                    className="min-h-[44px] flex-1 rounded-xl bg-emerald-brand px-4 text-sm font-semibold text-white transition hover:bg-emerald-deep disabled:opacity-60"
                  >
                    {savingProfile ? "Saving..." : "Join HealthyBuddy"}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : activeChatPeer ? (
          /* Lightweight Polling Chat View */
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveChatPeer(null)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-xs font-medium text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => setReportingPeer(activeChatPeer)}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-terracotta hover:bg-subtle"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Report
              </button>
            </div>

            {remainingIntro !== null && (
              <p className="rounded-xl bg-subtle px-3 py-2 text-xs text-ink-muted">
                {remainingIntro > 0
                  ? `${remainingIntro} intro message${remainingIntro === 1 ? "" : "s"} left until ${activeChatPeer.handle} accepts your buddy request.`
                  : `Intro message limit reached. Wait for ${activeChatPeer.handle} to accept your request.`}
              </p>
            )}

            <div className="max-h-56 space-y-2 overflow-y-auto rounded-2xl border border-hairline bg-subtle p-3">
              {messages.length === 0 ? (
                <p className="py-6 text-center text-xs text-ink-muted">
                  Send a quick cheer to break the ice.
                </p>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.sender_id === profile.user_id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                          isMine
                            ? "bg-emerald-brand text-white"
                            : "border border-hairline bg-surface text-ink"
                        }`}
                      >
                        {msg.message_type === "cheer" && (
                          <span
                            className={`mb-0.5 block text-[10px] font-semibold uppercase tracking-wide ${
                              isMine ? "text-white/80" : "text-emerald-badge"
                            }`}
                          >
                            Cheer
                          </span>
                        )}
                        {msg.body}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* 1-tap cheers */}
            <div className="flex flex-wrap gap-1.5">
              {BUDDY_CHEERS.map((cheer) => (
                <button
                  key={cheer}
                  type="button"
                  disabled={sendingMsg || remainingIntro === 0}
                  onClick={() => void handleSendMessage(cheer, "cheer")}
                  className="min-h-[36px] rounded-full border border-hairline bg-surface px-3 text-[11px] font-medium text-ink transition hover:border-emerald-brand hover:text-emerald-badge disabled:opacity-50"
                >
                  {cheer}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage(chatDraft, "text");
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Write a quick note..."
                maxLength={280}
                disabled={remainingIntro === 0}
                className="min-h-[44px] flex-1 rounded-xl border border-hairline bg-surface px-3 text-xs text-ink placeholder:text-ink-muted/70 focus:border-emerald-brand focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={
                  sendingMsg || !chatDraft.trim() || remainingIntro === 0
                }
                className="inline-flex min-h-[44px] w-11 items-center justify-center rounded-xl bg-emerald-brand text-white transition hover:bg-emerald-deep disabled:opacity-50"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        ) : (
          /* 3 Main Tabs */
          <div className="space-y-3">
            {/* Compact user pill */}
            <div className="flex items-center justify-between rounded-2xl border border-hairline bg-subtle px-3 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarBadge avatarId={profile.avatar_id} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">
                    {profile.handle}
                  </p>
                  <p className="tnum text-[11px] text-ink-muted">
                    {profile.weight_zone} · {buddies.length}/
                    {BUDDY_MAX_ACCEPTED_CONNECTIONS} buddies
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-emerald-tint px-2.5 py-1 text-[11px] font-medium text-emerald-badge">
                Private
              </span>
            </div>

            <div
              role="tablist"
              aria-label="HealthyBuddy views"
              className="grid grid-cols-3 gap-1 rounded-2xl border border-hairline bg-subtle p-1"
            >
              {(
                [
                  { id: "matches", label: "Best Matches" },
                  { id: "explore", label: "Explore People" },
                  { id: "buddies", label: `My Buddies (${buddies.length})` },
                ] as const
              ).map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[44px] rounded-xl px-2 text-xs font-semibold transition ${
                      isSelected
                        ? "bg-surface text-ink shadow-sm"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="max-h-[52vh] space-y-2.5 overflow-y-auto pr-0.5">
              {activeTab === "matches" &&
                (matches.length === 0 ? (
                  <p className="rounded-2xl border border-hairline bg-subtle p-4 text-center text-xs text-ink-muted">
                    No close matches yet. Try the Explore People tab to meet
                    active buddies across Dhaka.
                  </p>
                ) : (
                  matches.map(renderPersonCard)
                ))}

              {activeTab === "explore" &&
                (people.length === 0 ? (
                  <p className="rounded-2xl border border-hairline bg-subtle p-4 text-center text-xs text-ink-muted">
                    No discoverable buddies right now. Check back soon.
                  </p>
                ) : (
                  people.map(renderPersonCard)
                ))}

              {activeTab === "buddies" && (
                <div className="space-y-3">
                  {incoming.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-ink">
                        Incoming requests ({incoming.length})
                      </p>
                      {incoming.map(renderPersonCard)}
                    </div>
                  )}

                  {buddies.length === 0 ? (
                    <p className="rounded-2xl border border-hairline bg-subtle p-4 text-center text-xs text-ink-muted">
                      No active buddies yet. Send a request from Best Matches or
                      Explore People.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {buddies.map(renderPersonCard)}
                    </div>
                  )}

                  {outgoing.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-ink-muted">
                        Pending sent ({outgoing.length})
                      </p>
                      {outgoing.map(renderPersonCard)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </GlassSheet>
  );
}
