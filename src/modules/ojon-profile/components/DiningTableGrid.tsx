/**
 * Dining Table UI for `My Ojon` (`/ojon`).
 * Organizes Update Profile, Diet Plan (locked preview), Calorie Track (locked preview),
 * Wallet (locked preview), Streaks, Join / Account, and Settings & More as tactile
 * ceramic bowls and tiffin dishes on a warm Dhaka dining table.
 * Tapping any dish opens a pop-up Dish Box (`GlassSheet`) before launching its sheet or route.
 */
"use client";

import { m } from "framer-motion";
import {
  ArrowRight,
  ChefHat,
  Flame,
  Gamepad2,
  Lock,
  Settings2,
  TicketCheck,
  TrendingUp,
  UserCheck,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wallet,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SPRING_SNAPPY, TAP_SCALE } from "@/lib/motion";

export type DiningDishId =
  | "profile"
  | "diet"
  | "calorie"
  | "games"
  | "wallet"
  | "streaks"
  | "join"
  | "settings";

export interface DiningTableGridProps {
  readonly weightKg: number;
  readonly goalLabel: string;
  readonly areaLabel: string;
  readonly completenessPct: number;
  readonly topStreak: number;
  readonly auraPoints: number;
  readonly isSignedIn: boolean;
  readonly soundMuted: boolean;
  readonly onToggleSound: () => void;
  readonly onOpenProfileSheet: (target: "body" | "goals" | "food" | "habits") => void;
  readonly onOpenWeightEdit: () => void;
  readonly onOpenStreaksSheet: () => void;
  readonly onOpenJourneySheet: () => void;
  readonly onOpenStorySheet: () => void;
  readonly onOpenInstallSheet: () => void;
  readonly onOpenSyncSheet: () => void;
  readonly onOpenRegister: () => void;
  readonly onOpenAboutSheet: () => void;
}

interface DishMeta {
  readonly id: DiningDishId;
  readonly name: string;
  readonly banglaLabel: string;
  readonly subtitle: string;
  readonly badge?: string;
  readonly locked?: boolean;
  readonly href?: string;
  readonly ctaLabel: string;
  readonly boxDescription: string;
  readonly boxHighlights: readonly string[];
  readonly imageSrc?: string;
  readonly iconKind?: "games" | "wallet" | "streaks" | "join" | "settings";
  readonly accentBg: string;
  readonly plateRing: string;
}

export function DiningTableGrid({
  weightKg,
  goalLabel,
  areaLabel,
  completenessPct,
  topStreak,
  auraPoints,
  isSignedIn,
  soundMuted,
  onToggleSound,
  onOpenProfileSheet,
  onOpenWeightEdit,
  onOpenStreaksSheet,
  onOpenJourneySheet,
  onOpenStorySheet,
  onOpenInstallSheet,
  onOpenSyncSheet,
  onOpenRegister,
  onOpenAboutSheet,
}: DiningTableGridProps) {
  const [openDishId, setOpenDishId] = useState<DiningDishId | null>(null);

  const dishes: readonly DishMeta[] = [
    {
      id: "profile",
      name: "Update Profile",
      banglaLabel: "প্রোফাইল",
      subtitle: `${weightKg} kg · ${completenessPct}% set`,
      badge: `${completenessPct}%`,
      ctaLabel: "Open Profile Editor",
      boxDescription:
        "Tune your weight, target, height, area, and food preferences — one quick question at a time or all at once.",
      boxHighlights: [
        `Current: ${weightKg} kg · ${goalLabel}`,
        `Dhaka Area: ${areaLabel}`,
        "Used to match calories & HealthBuddy %",
      ],
      imageSrc: "/images/mindmap/ojon-bowl.webp",
      accentBg: "bg-mint-soft",
      plateRing: "ring-[rgba(15,118,110,0.22)]",
    },
    {
      id: "diet",
      name: "Diet Plan",
      banglaLabel: "ডায়েট প্ল্যান",
      subtitle: "Deshi meal plan",
      badge: "Preview",
      locked: true,
      href: "/diet",
      ctaLabel: "Look Inside Diet Plan",
      boxDescription:
        "Locked while we finish live coach plans — but you can open the tiffin box and peek at the sample daily Deshi meal blueprint right now.",
      boxHighlights: [
        "Morning to dinner Bangla meal slots",
        "Macro split matched to your Ojon target",
        "Cute Fit Guide waiting inside",
      ],
      imageSrc: "/images/mindmap/khao-plate.webp",
      accentBg: "bg-apricot-soft/75",
      plateRing: "ring-[rgba(234,88,12,0.22)]",
    },
    {
      id: "calorie",
      name: "Calorie Track",
      banglaLabel: "ক্যালোরি",
      subtitle: "85+ Deshi foods",
      badge: "Preview",
      locked: true,
      href: "/calories",
      ctaLabel: "Look Inside Calorie Track",
      boxDescription:
        "Auto-sync and cloud history are locked for now — tap inside to explore the 85+ Bangladeshi food lookup, rings, and meal slots freely.",
      boxHighlights: [
        "Bhat, dal, ruti, dim, singara & dudh cha",
        "Quick-type natural meal parser",
        "Preview mode with Fit Guide in the corner",
      ],
      imageSrc: "/images/mindmap/calorie-dumbbell.webp",
      accentBg: "bg-emerald-tint",
      plateRing: "ring-[rgba(15,118,110,0.2)]",
    },
    {
      id: "streaks",
      name: "Streaks",
      banglaLabel: "স্ট্রিকস",
      subtitle: `${topStreak}d · ${auraPoints} Aura`,
      badge: topStreak > 0 ? `${topStreak}d` : "Start",
      ctaLabel: "Open Streaks Bowl",
      boxDescription:
        "Build gentle daily momentum with 5 zero-shame habits — plate drops, protein hits, scale checks, and 1 weekly gym freeze.",
      boxHighlights: [
        `Active top streak: ${topStreak} day${topStreak === 1 ? "" : "s"}`,
        `Earned Aura: ${auraPoints} points`,
        "100% local thumbnails — zero public upload",
      ],
      iconKind: "streaks",
      accentBg: "bg-apricot-soft",
      plateRing: "ring-[rgba(234,88,12,0.25)]",
    },
    {
      id: "games",
      name: "Games",
      banglaLabel: "গেমস",
      subtitle: "Nutrition mini-games",
      badge: "Soon",
      locked: true,
      ctaLabel: "Coming Soon",
      boxDescription:
        "Fun nutrition & Dhaka food mini-games are cooking! Guess calories in singara vs ruti, build the highest-protein plate under ৳150, and earn Aura.",
      boxHighlights: [
        "Deshi food calorie guessing quiz",
        "Under-৳150 protein plate challenge",
        "Friendly weekly leaderboards (coming soon)",
      ],
      iconKind: "games",
      accentBg: "bg-warn-soft",
      plateRing: "ring-[rgba(194,120,14,0.22)]",
    },
    {
      id: "wallet",
      name: "Wallet",
      banglaLabel: "ওয়ালেট",
      subtitle: "Rewards & payouts",
      badge: "Soon",
      locked: true,
      href: "/wallet",
      ctaLabel: "Look Inside Wallet",
      boxDescription:
        "Verified review rewards and bKash/Nagad payouts unlock in Phase 2. Open this bowl to preview how HealthyWallet will work.",
      boxHighlights: [
        "Append-only ledger protection",
        "Earn rewards from real photo reviews",
        "Direct vouchers & payouts coming soon",
      ],
      iconKind: "wallet",
      accentBg: "bg-subtle",
      plateRing: "ring-hairline",
    },
    {
      id: "join",
      name: isSignedIn ? "Account" : "Join",
      banglaLabel: isSignedIn ? "অ্যাকাউন্ট" : "জয়েন",
      subtitle: isSignedIn ? "WhatsApp linked" : "Save & sync",
      badge: isSignedIn ? "Active" : "Free",
      ctaLabel: isSignedIn ? "Open Account Sheet" : "Join via WhatsApp",
      boxDescription:
        "HealthyKhai stays open without login for browsing and Adda. Join anytime to sync your Ojon profile, review meals, or list a home kitchen.",
      boxHighlights: [
        "Zero-cost WhatsApp verification",
        "Required only for cloud sync & reviews",
        "Never needed to browse Khawa or Adda",
      ],
      iconKind: "join",
      accentBg: "bg-mint-soft",
      plateRing: "ring-[rgba(15,118,110,0.22)]",
    },
    {
      id: "settings",
      name: "Settings & More",
      banglaLabel: "সেটিংস",
      subtitle: "Theme, app & tools",
      ctaLabel: "Done",
      boxDescription:
        "Fine-tune your table — switch light/dark theme, mute the sonic chime, install the app, check your weight journey, or share your Ojon Story Card.",
      boxHighlights: [
        "Appearance & sound controls",
        "Weight Journey & Habit Quiz",
        "9:16 Story PNG & List Your Kitchen",
      ],
      iconKind: "settings",
      accentBg: "bg-subtle",
      plateRing: "ring-hairline",
    },
  ];

  const activeDish = dishes.find((d) => d.id === openDishId) ?? null;

  const renderDishArtwork = (dish: DishMeta, size: "sm" | "lg") => {
    const dim = size === "lg" ? "h-20 w-20" : "h-16 w-16 sm:h-[72px] sm:w-[72px]";
    const iconDim = size === "lg" ? "h-8 w-8" : "h-7 w-7";

    return (
      <div
        className={`relative flex ${dim} shrink-0 items-center justify-center rounded-full border-2 border-white/90 ${dish.accentBg} shadow-[0_6px_18px_rgba(17,24,21,0.08)] ring-4 ${dish.plateRing} dark:border-white/10`}
      >
        {/* Subtle inner ceramic rim */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-1.5 rounded-full border border-hairline/70"
        />

        {dish.imageSrc ? (
          <Image
            src={dish.imageSrc}
            alt=""
            width={80}
            height={80}
            className="h-full w-full rounded-full object-cover p-1"
          />
        ) : dish.iconKind === "games" ? (
          <Gamepad2 className={`${iconDim} text-turmeric`} aria-hidden="true" />
        ) : dish.iconKind === "streaks" ? (
          <Flame className={`${iconDim} text-terracotta`} aria-hidden="true" />
        ) : dish.iconKind === "wallet" ? (
          <Wallet className={`${iconDim} text-ink-secondary`} aria-hidden="true" />
        ) : dish.iconKind === "join" ? (
          <TicketCheck className={`${iconDim} text-emerald-brand`} aria-hidden="true" />
        ) : (
          <Settings2 className={`${iconDim} text-ink-secondary`} aria-hidden="true" />
        )}

        {dish.locked ? (
          <span
            aria-label="Locked preview"
            className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-white bg-surface text-terracotta-ink shadow-xs dark:border-hairline"
          >
            <Lock className="h-3 w-3" aria-hidden="true" />
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <section aria-label="My Ojon Dining Table" data-testid="ojon-dining-table" className="mt-6">
      <div className="mb-5 flex items-baseline justify-between px-0.5">
        <div className="flex items-center gap-2">
          <UtensilsCrossed className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
          <h2 className="font-phunky text-xl font-semibold text-ink">
            Your Dining Table
          </h2>
        </div>
        <span className="text-xs font-medium text-ink-muted">
          Tap any bowl to open
        </span>
      </div>

      {/* Open-canvas circular bowls (zero outer or inner square boxes) */}
      <div>
        {/* Centerpiece: Update Profile Bowl */}
        <div className="flex justify-center pb-6 pt-1">
          {dishes
            .filter((d) => d.id === "profile")
            .map((dish) => (
              <m.button
                key={dish.id}
                type="button"
                whileTap={TAP_SCALE}
                whileHover={{ y: -2 }}
                transition={SPRING_SNAPPY}
                onClick={() => setOpenDishId(dish.id)}
                data-testid={`dining-dish-${dish.id}`}
                className="group relative flex flex-col items-center justify-center gap-2.5 text-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <div className="relative">
                  {renderDishArtwork(dish, "sm")}
                  <span className="tnum absolute -right-1 -top-1 rounded-full bg-emerald-brand px-2 py-0.5 text-[10px] font-semibold text-white">
                    {dish.badge}
                  </span>
                </div>
                <div>
                  <p className="font-phunky text-lg font-semibold text-ink group-hover:text-emerald-badge">
                    {dish.name}
                  </p>
                  <p className="bangla-safe text-xs font-medium text-emerald-badge">
                    {dish.banglaLabel} · {dish.subtitle}
                  </p>
                </div>
              </m.button>
            ))}
        </div>

        {/* Surrounding Open-Canvas Bowls Grid */}
        <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-6 sm:gap-y-7">
          {dishes
            .filter((d) => d.id !== "profile")
            .map((dish) => (
              <m.button
                key={dish.id}
                type="button"
                whileTap={TAP_SCALE}
                whileHover={{ y: -2 }}
                transition={SPRING_SNAPPY}
                onClick={() => setOpenDishId(dish.id)}
                data-testid={`dining-dish-${dish.id}`}
                className="group relative flex flex-col items-center justify-start gap-2 text-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <div className="relative">
                  {renderDishArtwork(dish, "sm")}
                  {dish.badge && !dish.locked ? (
                    <span
                      className={`tnum absolute -right-1 -top-1 inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                        dish.id === "streaks"
                          ? "bg-terracotta text-white"
                          : "bg-mint-soft text-emerald-badge"
                      }`}
                    >
                      {dish.badge}
                    </span>
                  ) : null}
                </div>

                <div className="min-w-0">
                  <p className="font-display text-xs font-semibold text-ink group-hover:text-emerald-badge sm:text-sm">
                    {dish.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    {dish.locked ? "Preview" : dish.subtitle}
                  </p>
                </div>
              </m.button>
            ))}
        </div>

        {/* Clean open hairline link strip for Adda */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Image
              src="/images/mindmap/healthy-buddy.webp"
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-full object-cover"
            />
            <p className="min-w-0 truncate text-xs font-semibold text-ink">
              Want a Dhaka HealthBuddy? Try anonymous Adda
            </p>
          </div>
          <Link
            href="/adda"
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-emerald-brand px-3.5 text-xs font-bold text-white transition-colors hover:bg-emerald-deep"
          >
            <span>Open Adda</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* ================= DISH BOX POP-UP MODAL (`GlassSheet`) ================= */}
      <GlassSheet
        isOpen={activeDish !== null}
        onClose={() => setOpenDishId(null)}
        title={activeDish?.name ?? ""}
        description={activeDish?.banglaLabel}
      >
        {activeDish ? (
          <div className="space-y-4" data-testid={`dish-box-${activeDish.id}`}>
            <div className="flex flex-col items-center rounded-3xl border border-hairline bg-canvas p-5 text-center">
              {renderDishArtwork(activeDish, "lg")}
              {activeDish.locked ? (
                <span className="mt-3 inline-flex items-center gap-1 rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-3 py-1 text-[11px] font-bold text-terracotta-ink">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>Locked · Open Preview</span>
                </span>
              ) : null}
              <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                {activeDish.boxDescription}
              </p>
              <ul className="mt-3 w-full space-y-1.5 text-left">
                {activeDish.boxHighlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-center gap-2 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-brand"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Dish-specific actions */}
            {activeDish.id === "profile" ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpenDishId(null);
                    onOpenWeightEdit();
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-2xl bg-emerald-brand px-4 text-xs font-bold text-white hover:bg-emerald-deep"
                >
                  Edit Weight &amp; Goal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenDishId(null);
                    onOpenProfileSheet("body");
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-hairline bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
                >
                  Body Details
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenDishId(null);
                    onOpenProfileSheet("food");
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-hairline bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
                >
                  Food Preferences
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenDishId(null);
                    onOpenProfileSheet("habits");
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-hairline bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
                >
                  5-Tap Habit Quiz
                </button>
              </div>
            ) : activeDish.href ? (
              <Link
                href={activeDish.href}
                onClick={() => setOpenDishId(null)}
                data-testid={`dish-box-enter-${activeDish.id}`}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-deep"
              >
                <span>{activeDish.ctaLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : activeDish.id === "streaks" ? (
              <button
                type="button"
                onClick={() => {
                  setOpenDishId(null);
                  onOpenStreaksSheet();
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-terracotta px-6 text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-95"
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                <span>{activeDish.ctaLabel}</span>
              </button>
            ) : activeDish.id === "games" ? (
              <button
                type="button"
                onClick={() => setOpenDishId(null)}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-hairline bg-subtle px-6 text-sm font-semibold text-ink-secondary transition-colors hover:text-ink"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>Locked · Mini-games coming soon</span>
              </button>
            ) : activeDish.id === "join" ? (
              <button
                type="button"
                onClick={() => {
                  setOpenDishId(null);
                  onOpenRegister();
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-deep"
              >
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                <span>{activeDish.ctaLabel}</span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-2xl border border-hairline bg-surface px-4 py-2.5">
                  <span className="text-xs font-bold text-ink">Theme</span>
                  <ThemeToggle />
                </div>
                <button
                  type="button"
                  onClick={onToggleSound}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-hairline bg-surface px-4 text-xs font-bold text-ink hover:bg-subtle"
                >
                  <span className="flex items-center gap-2">
                    {soundMuted ? (
                      <VolumeX className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                    )}
                    <span>Sonic Logo Chime</span>
                  </span>
                  <span className="text-ink-secondary">{soundMuted ? "Muted" : "On"}</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDishId(null);
                      onOpenJourneySheet();
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-hairline bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                    <span>Weight Journey</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDishId(null);
                      onOpenStorySheet();
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-hairline bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    <span>9:16 Story Card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDishId(null);
                      onOpenSyncSheet();
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-hairline bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    Cloud Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDishId(null);
                      onOpenInstallSheet();
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-hairline bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    Install App
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/list-your-kitchen"
                    onClick={() => setOpenDishId(null)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-hairline bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    <ChefHat className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
                    <span>List Kitchen</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDishId(null);
                      onOpenAboutSheet();
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-hairline bg-surface px-3 text-xs font-bold text-ink hover:bg-subtle"
                  >
                    How Ojon Works
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </GlassSheet>
    </section>
  );
}
