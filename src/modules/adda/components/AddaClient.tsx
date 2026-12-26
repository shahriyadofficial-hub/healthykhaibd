/**
 * Ephemeral Dhaka health/food/fitness stranger chat (`Adda`).
 * Inspired by `twostrangers.bd`:
 * - Zero login required, zero persisted chat history (in-memory only).
 * - Uses Supabase Realtime Presence (`adda:lobby`) + Broadcast (`adda:room:${roomId}`).
 * - Deterministic lexicographically-smaller `peerId` tie-breaking prevents double pairing.
 * - Falls back gracefully to `ADDA_STRANGER_POOL` if nobody is waiting after ~9s.
 * - Top-right `Find HealthBuddy` button, gradual 1-by-1 questions OR full profile at once.
 */
"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { AnimatePresence, m } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Flag,
  HeartHandshake,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Target,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { SPRING_SNAPPY, TAP_SCALE } from "@/lib/motion";
import { getRealtimeBrowserClient } from "@/lib/supabase/client";
import { containsBdPhonePattern, containsUrlPattern } from "@/modules/buddy/schemas";
import { useOjonProfile } from "@/modules/ojon-profile/store";
import {
  ADDA_PROFILE_STORAGE_KEY,
  ADDA_QUESTIONS,
  computeMatchScore,
  getOptionLabel,
  getProfileCompleteness,
  pickBestStranger,
  type AddaProfile,
  type AddaQuestionKey,
  type AddaStranger,
  type MatchResult,
} from "../profile-matcher";

type AddaStage = "lobby" | "question" | "matching" | "chat";
type RoomMode = "live" | "preview";

interface EphemeralMessage {
  readonly id: string;
  readonly sender: "me" | "stranger" | "system";
  readonly text: string;
}

interface LobbyPresencePayload {
  readonly peerId: string;
  readonly codename: string;
  readonly addaProfile: AddaProfile;
  readonly status: "waiting" | "paired";
}

interface MatchInvitePayload {
  readonly targetPeerId: string;
  readonly fromPeerId: string;
  readonly roomId: string;
  readonly peerCodename: string;
  readonly peerBio: string;
  readonly scorePercent: number;
  readonly sharedReasons: readonly string[];
}

interface BroadcastChatPayload {
  readonly id: string;
  readonly senderId: string;
  readonly text: string;
  readonly ts: number;
}

interface BroadcastGoalPayload {
  readonly senderId: string;
  readonly summary: string;
}

function generateEphemeralCodename(): string {
  const prefixes = ["RongCha", "FitBhat", "CholaVibe", "LemonH2O", "DalPower", "WalkDhaka"];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)] ?? "DhakaFit";
  const suffix = Math.floor(100 + Math.random() * 900);
  return `${prefix}_${suffix}`;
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

const ADDA_AGE_STORAGE_KEY = "hk_adda_age_verified_v1";

/**
 * Detects minor-age disclosures, starvation/eating-disorder signals, or self-harm language
 * so Adda never answers a vulnerable message with a cheerful scripted demo reply.
 */
function detectAddaSafetyConcern(text: string): "minor" | "wellbeing" | null {
  const lower = text.toLowerCase();
  const wellbeingRegex =
    /\b(ate\s+nothing|haven'?t\s+eaten|didn'?t\s+eat|not\s+eating|starv(?:e|ing)|skip(?:ped)?\s+all\s+meals|purge|purging|vomit\s+after|anorexi(?:a|c)|bulimi(?:a|c)|hurt\s+myself|self[\s-]*harm|kill\s+myself|suicid(?:e|al)|don'?t\s+want\s+to\s+live)\b|(?:কিছু\s+খাই\s*নি|খাইনি|না\s+খেয়ে|না\s+খেয়ে)/i;
  if (wellbeingRegex.test(lower)) {
    return "wellbeing";
  }

  const minorRegex =
    /\b(?:i'?m|i\s+am|age|boyosh)\s*(?:1[0-7]|[5-9])\b|\b(?:1[0-7])\s*(?:yrs?|years?\s*old|yo)\b|\bunder\s*18\b|\bminor\b/i;
  if (minorRegex.test(lower)) {
    return "minor";
  }

  return null;
}

function readLocalAgeVerified(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ADDA_AGE_STORAGE_KEY) === "18plus";
  } catch {
    return false;
  }
}

export function AddaClient() {
  const { profile: ojonProfile, targets } = useOjonProfile();

  const [ageVerified, setAgeVerified] = useState(false);
  const [underageBlocked, setUnderageBlocked] = useState(false);
  const [addaProfile, setAddaProfile] = useState<AddaProfile>({});
  const [stage, setStage] = useState<AddaStage>("lobby");
  const [activeQuestionKey, setActiveQuestionKey] = useState<AddaQuestionKey>("goal");
  const [fullProfileOpen, setFullProfileOpen] = useState(false);

  // Ephemeral session-only state (never persisted anywhere).
  const [roomMode, setRoomMode] = useState<RoomMode>("preview");
  const [waitingFallbackReady, setWaitingFallbackReady] = useState(false);
  const [peerConnected, setPeerConnected] = useState(true);
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [messages, setMessages] = useState<EphemeralMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [isBuddy, setIsBuddy] = useState(false);
  const [myBuddyOffer, setMyBuddyOffer] = useState(false);
  const [peerBuddyOffer, setPeerBuddyOffer] = useState(false);
  const [myGoalShared, setMyGoalShared] = useState(false);
  const [peerGoalShared, setPeerGoalShared] = useState(false);
  const [peerGoalSummary, setPeerGoalSummary] = useState<string | null>(null);
  const [reportedToast, setReportedToast] = useState(false);

  const peerIdRef = useRef<string>("");
  const codenameRef = useRef<string>("");
  const lobbyChannelRef = useRef<RealtimeChannel | null>(null);
  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const waitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pairedRef = useRef(false);
  const replyCursorRef = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const cleanupChannels = useCallback((notifyLeft: boolean) => {
    if (waitTimerRef.current) {
      clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }

    const supabase = getRealtimeBrowserClient();
    const roomChannel = roomChannelRef.current;
    if (roomChannel) {
      if (notifyLeft && peerIdRef.current) {
        void roomChannel.send({
          type: "broadcast",
          event: "peer_left",
          payload: { senderId: peerIdRef.current },
        });
      }
      if (supabase) {
        void supabase.removeChannel(roomChannel);
      }
      roomChannelRef.current = null;
    }

    const lobbyChannel = lobbyChannelRef.current;
    if (lobbyChannel) {
      if (supabase) {
        void supabase.removeChannel(lobbyChannel);
      }
      lobbyChannelRef.current = null;
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setAddaProfile(readLocalAddaProfile());
      setAgeVerified(readLocalAgeVerified());
    });
    if (!peerIdRef.current) {
      peerIdRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `peer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    if (!codenameRef.current) {
      codenameRef.current = generateEphemeralCodename();
    }

    const onBeforeUnload = () => {
      cleanupChannels(true);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      cleanupChannels(true);
    };
  }, [cleanupChannels]);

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

  const resetEphemeralChat = useCallback(() => {
    setMessages([]);
    setDraft("");
    setWarning(null);
    setIsBuddy(false);
    setMyBuddyOffer(false);
    setPeerBuddyOffer(false);
    setMyGoalShared(false);
    setPeerGoalShared(false);
    setPeerGoalSummary(null);
    setReportedToast(false);
    setPeerConnected(true);
    setWaitingFallbackReady(false);
    pairedRef.current = false;
    replyCursorRef.current = 0;
  }, []);

  const enterPreviewMatch = useCallback(
    (profileSnapshot: AddaProfile, excludeId?: string) => {
      cleanupChannels(false);
      resetEphemeralChat();
      setRoomMode("preview");
      const result = pickBestStranger(profileSnapshot, excludeId);
      setMatch(result);
      setPeerGoalSummary(result.stranger.goalSummary);
      setMessages([
        {
          id: "sys-start-preview",
          sender: "system",
          text: "Demo chat (scripted bot). No live person is connected — leaving clears this conversation completely.",
        },
        {
          id: `stranger-open-${result.stranger.id}`,
          sender: "stranger",
          text: result.stranger.opener,
        },
      ]);
      setStage("chat");
    },
    [cleanupChannels, resetEphemeralChat]
  );

  const joinLiveRoom = useCallback(
    (
      roomId: string,
      peerCodename: string,
      peerBio: string,
      scorePercent: number,
      sharedReasons: readonly string[]
    ) => {
      const supabase = getRealtimeBrowserClient();
      if (!supabase) return;

      pairedRef.current = true;
      if (waitTimerRef.current) {
        clearTimeout(waitTimerRef.current);
        waitTimerRef.current = null;
      }

      if (lobbyChannelRef.current) {
        void supabase.removeChannel(lobbyChannelRef.current);
        lobbyChannelRef.current = null;
      }

      const syntheticStranger: AddaStranger = {
        id: `live-${roomId}`,
        codename: peerCodename,
        badge: "Live Dhaka Match",
        bio: peerBio,
        profile: {
          goal: addaProfile.goal ?? "clean_eating",
          foodVibe: addaProfile.foodVibe ?? "deshi_home",
          workoutStyle: addaProfile.workoutStyle ?? "morning_walk",
          chaiHabit: addaProfile.chaiHabit ?? "no_sugar_cha",
          areaZone: addaProfile.areaZone ?? "anywhere_dhaka",
        },
        goalSummary: "",
        opener: "",
        replyHints: [],
      };

      resetEphemeralChat();
      setRoomMode("live");
      setMatch({
        stranger: syntheticStranger,
        scorePercent,
        sharedReasons,
      });
      setMessages([
        {
          id: `sys-live-${roomId}`,
          sender: "system",
          text: `Live match (${scorePercent}%). Zero history stored — leaving wipes this room.`,
        },
      ]);
      setStage("chat");

      const roomChannel = supabase.channel(`adda:room:${roomId}`, {
        config: { broadcast: { self: false } },
      });

      roomChannel
        .on("broadcast", { event: "chat_msg" }, ({ payload }) => {
          const data = payload as Partial<BroadcastChatPayload>;
          if (!data || typeof data.text !== "string" || data.senderId === peerIdRef.current) {
            return;
          }
          // Enforce phone & URL guards on receive as well as send.
          if (containsBdPhonePattern(data.text) || containsUrlPattern(data.text)) {
            return;
          }
          setMessages((prev) => [
            ...prev,
            {
              id: typeof data.id === "string" ? data.id : `rx-${Date.now()}`,
              sender: "stranger",
              text: data.text!.slice(0, 600),
            },
          ]);
        })
        .on("broadcast", { event: "buddy_offer" }, ({ payload }) => {
          const data = payload as { senderId?: string };
          if (data?.senderId === peerIdRef.current) return;
          setPeerBuddyOffer(true);
          setMessages((prev) => [
            ...prev,
            {
              id: `sys-peer-buddy-${Date.now()}`,
              sender: "system",
              text: `${peerCodename} wants to be Buddies! Tap "Be Buddy" to accept.`,
            },
          ]);
        })
        .on("broadcast", { event: "goal_share_offer" }, ({ payload }) => {
          const data = payload as Partial<BroadcastGoalPayload>;
          if (!data || data.senderId === peerIdRef.current || typeof data.summary !== "string") {
            return;
          }
          if (containsBdPhonePattern(data.summary) || containsUrlPattern(data.summary)) {
            return;
          }
          setPeerGoalSummary(data.summary.slice(0, 180));
          setPeerGoalShared(true);
          setMessages((prev) => [
            ...prev,
            {
              id: `sys-peer-goal-${Date.now()}`,
              sender: "system",
              text: `${peerCodename} opted in to share their health goal.`,
            },
          ]);
        })
        .on("broadcast", { event: "peer_left" }, ({ payload }) => {
          const data = payload as { senderId?: string };
          if (data?.senderId === peerIdRef.current) return;
          setPeerConnected(false);
          setMessages((prev) => [
            ...prev,
            {
              id: `sys-left-${Date.now()}`,
              sender: "system",
              text: `${peerCodename} left the chat. Tap "Next" to meet someone new.`,
            },
          ]);
        })
        .subscribe();

      roomChannelRef.current = roomChannel;
    },
    [addaProfile, resetEphemeralChat]
  );

  // Flip `isBuddy` only after BOTH peers send `buddy_offer` in live mode.
  useEffect(() => {
    if (roomMode === "live" && myBuddyOffer && peerBuddyOffer && !isBuddy) {
      queueMicrotask(() => {
        setIsBuddy(true);
        setMessages((prev) => [
          ...prev,
          {
            id: `sys-buddy-live-${Date.now()}`,
            sender: "system",
            text: `You're now Buddies! Both can opt in to share health goals.`,
          },
        ]);
      });
    }
  }, [roomMode, myBuddyOffer, peerBuddyOffer, isBuddy]);

  const startMatch = useCallback(
    (profileSnapshot: AddaProfile, excludeId?: string) => {
      cleanupChannels(true);
      resetEphemeralChat();
      setStage("matching");

      const supabase = getRealtimeBrowserClient();
      if (!supabase) {
        window.setTimeout(() => {
          enterPreviewMatch(profileSnapshot, excludeId);
        }, 600);
        return;
      }

      const myPeerId = peerIdRef.current;
      const myCodename = codenameRef.current;

      const lobbyChannel = supabase.channel("adda:lobby", {
        config: {
          presence: { key: myPeerId },
          broadcast: { self: false },
        },
      });

      lobbyChannel
        .on("broadcast", { event: "match_invite" }, ({ payload }) => {
          if (pairedRef.current) return;
          const inv = payload as Partial<MatchInvitePayload>;
          if (inv?.targetPeerId !== myPeerId || !inv.roomId || !inv.peerCodename) {
            return;
          }
          joinLiveRoom(
            inv.roomId,
            inv.peerCodename,
            inv.peerBio ?? "Live Dhaka health, food & fitness enthusiast.",
            typeof inv.scorePercent === "number" ? inv.scorePercent : 72,
            Array.isArray(inv.sharedReasons) ? inv.sharedReasons : ["Dhaka Health Adda"]
          );
        })
        .on("presence", { event: "sync" }, () => {
          if (pairedRef.current) return;
          const state = lobbyChannel.presenceState<LobbyPresencePayload>();
          const waitingPeers: LobbyPresencePayload[] = [];
          for (const entries of Object.values(state)) {
            const first = entries?.[0];
            if (
              first &&
              first.peerId &&
              first.peerId !== myPeerId &&
              first.status === "waiting"
            ) {
              waitingPeers.push(first);
            }
          }
          if (waitingPeers.length === 0) return;

          // Score waiting peers using computeMatchScore().
          let bestPeer: LobbyPresencePayload | null = null;
          let bestScore = -1;
          let bestReasons: readonly string[] = ["Dhaka Health Adda"];

          for (const peer of waitingPeers) {
            const tempStranger: AddaStranger = {
              id: peer.peerId,
              codename: peer.codename,
              badge: "Live Match",
              bio: "Dhaka health, food & fitness enthusiast.",
              profile: {
                goal: peer.addaProfile?.goal ?? "clean_eating",
                foodVibe: peer.addaProfile?.foodVibe ?? "deshi_home",
                workoutStyle: peer.addaProfile?.workoutStyle ?? "morning_walk",
                chaiHabit: peer.addaProfile?.chaiHabit ?? "no_sugar_cha",
                areaZone: peer.addaProfile?.areaZone ?? "anywhere_dhaka",
              },
              goalSummary: "",
              opener: "",
              replyHints: [],
            };
            const scored = computeMatchScore(profileSnapshot, tempStranger);
            if (scored.scorePercent > bestScore) {
              bestScore = scored.scorePercent;
              bestPeer = peer;
              bestReasons = scored.sharedReasons;
            }
          }

          if (!bestPeer) return;

          // Deterministic tie-breaking: lexicographically smaller peerId initiates room invite.
          if (myPeerId < bestPeer.peerId) {
            const roomId =
              typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `rm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

            void lobbyChannel.send({
              type: "broadcast",
              event: "match_invite",
              payload: {
                targetPeerId: bestPeer.peerId,
                fromPeerId: myPeerId,
                roomId,
                peerCodename: myCodename,
                peerBio: "Dhaka health, food & fitness enthusiast.",
                scorePercent: bestScore,
                sharedReasons: bestReasons,
              } satisfies MatchInvitePayload,
            });

            joinLiveRoom(
              roomId,
              bestPeer.codename,
              "Dhaka health, food & fitness enthusiast.",
              bestScore,
              bestReasons
            );
          }
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void lobbyChannel.track({
              peerId: myPeerId,
              codename: myCodename,
              addaProfile: profileSnapshot,
              status: "waiting",
            } satisfies LobbyPresencePayload);
          }
        });

      lobbyChannelRef.current = lobbyChannel;

      // Show clean fallback option after 9s if no real peer is waiting.
      waitTimerRef.current = setTimeout(() => {
        if (!pairedRef.current) {
          setWaitingFallbackReady(true);
        }
      }, 9000);
    },
    [cleanupChannels, enterPreviewMatch, joinLiveRoom, resetEphemeralChat]
  );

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
    if (nextStatus.answered < 2 && nextStatus.nextMissingKey) {
      setActiveQuestionKey(nextStatus.nextMissingKey);
      return;
    }
    startMatch(next, match?.stranger.id);
  };

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !match || !peerConnected) return;

    if (containsBdPhonePattern(trimmed)) {
      setWarning("For your safety, please don't share phone numbers in anonymous Adda.");
      return;
    }
    if (containsUrlPattern(trimmed)) {
      setWarning("External links are paused inside Adda to keep chats safe.");
      return;
    }

    setWarning(null);
    const msgId = `me-${Date.now()}`;
    setMessages((prev) => [...prev, { id: msgId, sender: "me", text: trimmed }]);
    setDraft("");

    const safetyConcern = detectAddaSafetyConcern(trimmed);
    if (safetyConcern) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-safety-${Date.now()}`,
          sender: "system",
          text:
            safetyConcern === "wellbeing"
              ? "Please take care of yourself — skipping meals or starving isn't safe for your body. If you're struggling with eating or stress, consider talking to a trusted adult, doctor, or Kaan Pete Roi helpline (09612-119911, Bangladesh). Adda is a peer chat and can't give health advice."
              : "Adda is only for adults aged 18 and older. For nutrition or weight advice as a teen, please talk with a parent, guardian, or qualified doctor rather than anonymous chat.",
        },
      ]);
      return;
    }

    if (roomMode === "live" && roomChannelRef.current) {
      void roomChannelRef.current.send({
        type: "broadcast",
        event: "chat_msg",
        payload: {
          id: msgId,
          senderId: peerIdRef.current,
          text: trimmed.slice(0, 600),
          ts: Date.now(),
        } satisfies BroadcastChatPayload,
      });
      return;
    }

    // Preview fallback mode reply.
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

    if (roomMode === "live" && roomChannelRef.current) {
      setMyBuddyOffer(true);
      void roomChannelRef.current.send({
        type: "broadcast",
        event: "buddy_offer",
        payload: { senderId: peerIdRef.current },
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-buddy-offer-${Date.now()}`,
          sender: "system",
          text: peerBuddyOffer
            ? "Buddy request accepted!"
            : `Sent buddy request to ${match.stranger.codename}...`,
        },
      ]);
      return;
    }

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

    const mySummary = `${targets.goalMeta.shortLabel} · ${targets.kcalTarget} kcal / ${targets.proteinTargetG}g P`;

    if (roomMode === "live" && roomChannelRef.current) {
      void roomChannelRef.current.send({
        type: "broadcast",
        event: "goal_share_offer",
        payload: {
          senderId: peerIdRef.current,
          summary: mySummary,
        } satisfies BroadcastGoalPayload,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-goal-req-${Date.now()}`,
          sender: "system",
          text: peerGoalShared
            ? "Shared Health Goals unlocked below!"
            : `You offered to share your health goal. Waiting for ${match.stranger.codename}...`,
        },
      ]);
      return;
    }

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
    void fetch("/api/adda/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reason: "user_report",
        peerRef: match?.stranger.id,
      }),
    }).catch(() => {
      // Non-blocking report cooldown.
    });
    window.setTimeout(() => {
      startMatch(addaProfile, match?.stranger.id);
    }, 900);
  };

  const currentQuestion =
    ADDA_QUESTIONS.find((q) => q.key === activeQuestionKey) ?? ADDA_QUESTIONS[0]!;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      {/* ================= OPEN HEADER ================= */}
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="font-phunky text-3xl font-semibold text-ink">
              Adda
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-semibold text-emerald-badge">
              <EyeOff className="h-3 w-3" aria-hidden="true" />
              <span>Private</span>
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary sm:text-sm">
            Anonymous chat with people across Bangladesh who care about eating well
          </p>
        </div>

        <m.button
          type="button"
          whileTap={TAP_SCALE}
          transition={SPRING_SNAPPY}
          onClick={handleFindHealthBuddy}
          data-testid="adda-find-buddy-btn"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-emerald-brand px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand sm:text-sm"
        >
          <span>Find a buddy</span>
        </m.button>
      </header>

      <AnimatePresence mode="wait">
        {/* ================= 18+ AGE GATE ================= */}
        {!ageVerified ? (
          <m.section
            key="age-gate"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            data-testid="adda-age-gate"
            className="mx-auto my-6 max-w-md rounded-[28px] border border-hairline bg-surface p-6 text-center shadow-[0_8px_28px_rgba(17,24,21,0.04)] sm:p-8"
          >
            {underageBlocked ? (
              <>
                <h2 className="font-phunky text-2xl font-semibold text-ink">
                  Adda is for adults (18+)
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  To keep anonymous chat safe, Adda is only open to visitors aged 18 or older. For nutrition or health questions, please talk with a parent, guardian, or qualified doctor.
                </p>
                <a
                  href="/calories"
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-deep"
                >
                  Explore Deshi Food Guide
                </a>
              </>
            ) : (
              <>
                <h2 className="font-phunky text-2xl font-semibold text-ink">
                  Confirm you are 18+
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
                  Adda connects anonymous adults across Bangladesh to talk about everyday healthy food and habits. Never share your phone number or personal details.
                </p>
                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    data-testid="adda-age-confirm-btn"
                    onClick={() => {
                      setAgeVerified(true);
                      try {
                        window.localStorage.setItem(ADDA_AGE_STORAGE_KEY, "18plus");
                      } catch {
                        // Ignore private browsing storage blocks.
                      }
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-deep"
                  >
                    Yes, I&rsquo;m 18 or older
                  </button>
                  <button
                    type="button"
                    data-testid="adda-age-decline-btn"
                    onClick={() => setUnderageBlocked(true)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-canvas px-6 text-sm font-semibold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
                  >
                    I&rsquo;m under 18
                  </button>
                </div>
              </>
            )}
          </m.section>
        ) : null}

        {/* ================= OPEN-CANVAS LOBBY VIEW ================= */}
        {ageVerified && stage === "lobby" ? (
          <m.section
            key="lobby"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="py-6 sm:py-10"
          >
            <div className="mx-auto max-w-xl text-center">
              <h2 className="font-phunky text-[30px] font-semibold leading-[1.15] text-ink sm:text-[38px]">
                Cholo, Adda dei
              </h2>

              <p className="mt-1 text-sm font-medium text-ink-secondary sm:text-base">
                Talk food &amp; habits with someone in Bangladesh
              </p>

              <p className="mt-2.5 text-xs leading-relaxed text-ink-muted sm:text-sm">
                Answer a couple of quick questions to see how closely you match.
                Chats stay in memory and disappear when you leave.
              </p>

              <div className="card-organic mx-auto mt-7 max-w-md rounded-[20px] p-5 text-left">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-ink">Match profile</span>
                  <span className="tnum text-emerald-badge">
                    {completeness.answered}/{completeness.total} · {completeness.percent}%
                  </span>
                </div>
                <div
                  className="mt-3 grid grid-cols-5 gap-1.5"
                  role="progressbar"
                  aria-valuenow={completeness.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Match profile completion"
                >
                  {ADDA_QUESTIONS.map((q) => (
                    <span
                      key={q.key}
                      className={`h-1.5 rounded-full transition-colors duration-200 ${
                        addaProfile[q.key] ? "bg-emerald-brand" : "bg-subtle"
                      }`}
                    />
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <EyeOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                    <span>No login · nothing saved</span>
                  </span>
                  <span className="tnum">Bangladesh rooms</span>
                </div>
              </div>

              <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuestionKey(completeness.nextMissingKey ?? "goal");
                    setStage("question");
                  }}
                  data-testid="adda-start-gradual-btn"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-emerald-deep sm:w-auto"
                >
                  <span>
                    {completeness.answered === 0
                      ? "Answer 1 quick question"
                      : completeness.nextMissingKey
                        ? "Answer next question"
                        : "Start matching"}
                  </span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setFullProfileOpen(true)}
                  data-testid="adda-full-profile-btn"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-hairline bg-surface/95 px-5 text-sm font-medium text-ink transition-colors hover:bg-subtle sm:w-auto"
                >
                  <SlidersHorizontal className="h-4 w-4 text-ink-secondary" strokeWidth={1.6} aria-hidden="true" />
                  <span>Edit full profile</span>
                </button>
              </div>
            </div>
          </m.section>
        ) : null}

        {/* ================= GRADUAL 1-BY-1 QUESTION CARD ================= */}
        {ageVerified && stage === "question" ? (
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
                    className={`h-2 rounded-full transition-colors ${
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
        {ageVerified && stage === "matching" ? (
          <m.section
            key="matching"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[260px] flex-col items-center justify-center rounded-[28px] border border-hairline bg-surface p-8 text-center"
          >
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-[12px] border border-hairline bg-mint-soft text-emerald-brand">
              <HeartHandshake className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="font-phunky mt-4 text-xl font-bold text-ink">
              {waitingFallbackReady
                ? "No one in the lobby right now"
                : "Finding your Dhaka HealthBuddy"}
            </h2>
            <p className="mt-1 max-w-sm text-xs font-medium text-ink-secondary">
              {waitingFallbackReady
                ? "Keep waiting for a live stranger, or try a scripted demo chat right now."
                : "Matching via live ephemeral lobby · zero chat history stored."}
            </p>

            {waitingFallbackReady ? (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => enterPreviewMatch(addaProfile, match?.stranger.id)}
                  data-testid="adda-preview-fallback-btn"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-xs font-bold text-white hover:bg-emerald-deep"
                >
                  Try Demo Chat (Scripted)
                </button>
                <button
                  type="button"
                  onClick={() => setWaitingFallbackReady(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
                >
                  Keep Waiting
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  cleanupChannels(false);
                  setStage("lobby");
                }}
                className="mt-5 text-xs font-bold text-ink-secondary hover:text-ink"
              >
                Cancel
              </button>
            )}
          </m.section>
        ) : null}

        {/* ================= EPHEMERAL CHAT ROOM ================= */}
        {ageVerified && stage === "chat" && match ? (
          <m.section
            key={`chat-${match.stranger.id}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            data-testid="adda-chat-room"
            className="overflow-hidden rounded-[28px] border border-hairline bg-surface shadow-[0_12px_34px_rgba(17,24,21,0.06)]"
          >
            <div className="border-b border-hairline bg-canvas/90 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-extrabold text-ink">
                      {match.stranger.codename}
                    </h2>
                    {roomMode === "live" ? (
                      <span
                        data-testid="adda-match-percent"
                        className="tnum inline-flex items-center gap-1 rounded-full bg-emerald-brand px-2.5 py-0.5 text-[11px] font-extrabold text-white"
                      >
                        {match.scorePercent}% Match
                      </span>
                    ) : null}
                    <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-bold text-ink-secondary">
                      {roomMode === "live" ? "Live" : "Demo Chat · Scripted"}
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

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
                {!isBuddy ? (
                  <button
                    type="button"
                    onClick={handleBecomeBuddy}
                    data-testid="adda-be-buddy-btn"
                    disabled={myBuddyOffer && roomMode === "live"}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-emerald-tint px-3.5 text-xs font-bold text-emerald-badge hover:bg-emerald-brand hover:text-white disabled:opacity-60"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {myBuddyOffer && roomMode === "live"
                        ? "Waiting for Buddy…"
                        : peerBuddyOffer
                          ? "Accept Buddy"
                          : "Be Buddy"}
                    </span>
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

            {myGoalShared && peerGoalShared ? (
              <div
                data-testid="adda-shared-goals-card"
                className="mx-4 mt-3 grid grid-cols-1 gap-2.5 rounded-2xl border border-[rgba(15,118,110,0.22)] bg-mint-soft/70 p-3.5 sm:grid-cols-2"
              >
                <div className="rounded-xl bg-surface p-3">
                  <p className="text-[11px] font-semibold text-emerald-badge">
                    Your Goal
                  </p>
                  <p className="mt-1 text-xs font-bold text-ink">
                    {targets.goalMeta.shortLabel} ·{" "}
                    <span className="tnum">
                      {targets.kcalTarget} kcal / {targets.proteinTargetG}g P
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-secondary">
                    {getOptionLabel("foodVibe", addaProfile.foodVibe)} ·{" "}
                    {getOptionLabel("workoutStyle", addaProfile.workoutStyle)}
                  </p>
                </div>
                <div className="rounded-xl bg-surface p-3">
                  <p className="text-[11px] font-semibold text-terracotta-ink">
                    {match.stranger.codename}
                  </p>
                  <p className="mt-1 text-xs font-bold text-ink">
                    {peerGoalSummary || match.stranger.goalSummary || "Focused on healthy consistency"}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-badge">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    <span>Mutually shared</span>
                  </p>
                </div>
              </div>
            ) : null}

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

            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-2 border-t border-hairline bg-canvas/70 p-3"
            >
              <input
                type="text"
                value={draft}
                disabled={!peerConnected}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  peerConnected ? "Say hi, share what you ate today…" : "Stranger left the chat"
                }
                aria-label="Message"
                className="min-h-[44px] flex-1 rounded-full border border-hairline bg-surface px-4 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!draft.trim() || !peerConnected}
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
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-semibold text-white hover:bg-emerald-deep"
          >
            <span>Save &amp; find a buddy</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </GlassSheet>
    </div>
  );
}
