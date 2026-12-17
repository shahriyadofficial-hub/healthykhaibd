/**
 * Client shell for `/diet` featuring the Apple-inspired 3-tab segmented control
 * (`Upload Plan`, `Build Free Plan`, `Expert Coaches`) with Framer Motion `layoutId`
 * active pill, synced Ojon macro context, Option 1 (`UploadDietTab`), and clean
 * slot placeholders ready for T-17 (`SmartDietBuilder`) and T-18 (`CoachDirectory`).
 * Implements docs/01-BRANDING-DESIGN.md (§3, §5.1–§5.2, §6), docs/02-PRD.md (Epic 5),
 * and AGENTS.md (§1.2, §3).
 */
"use client";

import { LazyMotion, domMax, m } from "framer-motion";
import {
  ArrowLeft,
  ClipboardList,
  FileUp,
  Scale,
  UserCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { SPRING_SNAPPY } from "@/lib/motion";
import type { PublicKitchenDTO } from "@/lib/supabase/types";
import { UploadDietTab } from "@/modules/diet-engine/components/UploadDietTab";
import type { PublicAreaDTO } from "@/modules/kitchens/service";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export type DietTabId = "upload" | "builder" | "coaches";

export interface DietPageClientProps {
  /** Strictly public active Dhaka kitchens loaded via ISR on `/diet`. */
  readonly initialKitchens: readonly PublicKitchenDTO[];
  /** Active Dhaka neighborhoods loaded via ISR on `/diet`. */
  readonly areas: readonly PublicAreaDTO[];
  /** Optional initial active tab (defaults to `"upload"`). */
  readonly defaultTab?: DietTabId;
  /** Optional slot for T-17 (`SmartDietBuilder`) to drop directly into Tab 2. */
  readonly builderSlot?: ReactNode;
  /** Optional slot for T-18 (`CoachDirectory`) to drop directly into Tab 3. */
  readonly coachesSlot?: ReactNode;
}

interface DietTabDefinition {
  readonly id: DietTabId;
  readonly label: string;
  readonly mobileLabel: string;
  readonly icon: LucideIcon;
}

const DIET_TABS: readonly DietTabDefinition[] = [
  {
    id: "upload",
    label: "Upload Plan",
    mobileLabel: "Upload Plan",
    icon: FileUp,
  },
  {
    id: "builder",
    label: "Build Free Plan",
    mobileLabel: "Free Plan",
    icon: ClipboardList,
  },
  {
    id: "coaches",
    label: "Expert Coaches",
    mobileLabel: "Coaches",
    icon: UserCheck,
  },
] as const;

/**
 * Interactive 3-mode Diet Engine shell with zero-wall discovery and >= 44px touch targets.
 */
export function DietPageClient({
  initialKitchens,
  areas,
  defaultTab = "upload",
  builderSlot,
  coachesSlot,
}: DietPageClientProps) {
  const [activeTab, setActiveTab] = useState<DietTabId>(defaultTab);
  const { profile, targets } = useOjonProfile();

  return (
    <div className="w-full overflow-x-clip">
      {/* Daylight Editorial Header */}
      <section
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="border-b border-[rgba(17,24,21,0.08)] pb-6 pt-6 sm:pb-8 sm:pt-10"
      >
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h1 className="font-display text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-ink sm:text-4xl">
                <span className="text-ojon-gradient">Diet Plan</span>{" "}
                &amp; Kitchen Matcher
              </h1>
              <p className="mt-2.5 bangla-safe text-sm text-ink-secondary sm:text-base">
                Doctor ba coach-er chart upload korun, free Deshi meal blueprint banan,
                ba vetted coach khujun — Dhaka homemade kitchens-er shathe instant match.
              </p>
            </div>

            {/* Live Ojon Context Pill (SSR-safe via useOjonProfile defaults) */}
            <div className="inline-flex w-fit items-center gap-2.5 self-start rounded-full border border-[rgba(17,24,21,0.08)] bg-surface/90 px-3.5 py-2 text-xs font-semibold text-ink shadow-[0_2px_12px_rgba(17,24,21,0.04)] md:self-auto">
              <Scale
                className="h-4 w-4 shrink-0 text-emerald-brand"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span className="tnum">
                {profile.weightKg} kg · ~{targets.kcalTarget} kcal ·{" "}
                {targets.proteinTargetG}g protein/day
              </span>
            </div>
          </div>

          {/* Apple Segmented Control — scoped domMax enables layoutId under strict LazyMotion */}
          <LazyMotion features={domMax} strict>
            <div
              role="tablist"
              aria-label="Diet plan modes"
              className="mt-6 grid grid-cols-3 gap-1 rounded-full border border-[rgba(17,24,21,0.08)] bg-subtle p-1 sm:max-w-xl"
            >
              {DIET_TABS.map((tab) => {
                const isSelected = activeTab === tab.id;
                const Icon = tab.icon;

                return (
                  <button
                    key={tab.id}
                    id={`diet-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`diet-panel-${tab.id}`}
                    data-testid={`diet-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-full px-2.5 py-2 text-xs font-semibold tracking-tight transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-subtle sm:px-4 sm:text-sm ${
                      isSelected
                        ? "text-emerald-deep"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {isSelected ? (
                      <m.span
                        layoutId="diet-active-tab-pill"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full border border-[rgba(17,24,21,0.08)] bg-surface shadow-[0_2px_8px_rgba(17,24,21,0.06)]"
                      />
                    ) : null}
                    <Icon
                      className={`relative z-10 h-4 w-4 shrink-0 ${
                        isSelected ? "text-emerald-brand" : "text-ink-muted"
                      }`}
                      strokeWidth={isSelected ? 2 : 1.75}
                      aria-hidden="true"
                    />
                    <span className="relative z-10 truncate sm:hidden">
                      {tab.mobileLabel}
                    </span>
                    <span className="relative z-10 hidden truncate sm:inline">
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </LazyMotion>
        </div>
      </section>

      {/* Active Tab Panel */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        {activeTab === "upload" ? (
          <div
            id="diet-panel-upload"
            role="tabpanel"
            aria-labelledby="diet-tab-upload"
          >
            <UploadDietTab kitchens={initialKitchens} areas={areas} />
          </div>
        ) : null}

        {activeTab === "builder" ? (
          <div
            id="diet-panel-builder"
            role="tabpanel"
            aria-labelledby="diet-tab-builder"
            data-testid="diet-panel-builder"
          >
            {builderSlot ?? (
              <section className="mx-auto max-w-2xl rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 sm:p-8">
                <span className="inline-flex items-center rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-deep">
                  Zero-Cost Deshi Blueprint
                </span>
                <h2 className="mt-3 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
                  Build Your Free Dhaka Diet Plan
                </h2>
                <p className="mt-2 bangla-safe text-sm leading-relaxed text-ink-secondary">
                  Daily BDT budget, weight ar Deshi khabar preference diye instant
                  breakfast-to-dinner blueprint + 1-click Master AI Prompt ready hocche.
                </p>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("upload")}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep touch-manipulation"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Match Kitchens via Upload Plan</span>
                  </button>
                </div>
              </section>
            )}
          </div>
        ) : null}

        {activeTab === "coaches" ? (
          <div
            id="diet-panel-coaches"
            role="tabpanel"
            aria-labelledby="diet-tab-coaches"
            data-testid="diet-panel-coaches"
          >
            {coachesSlot ?? (
              <section className="mx-auto max-w-2xl rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 sm:p-8">
                <span className="inline-flex items-center rounded-full bg-apricot-soft px-3 py-1 text-xs font-semibold text-[#9A3412]">
                  Vetted Bangladeshi Coaches
                </span>
                <h2 className="mt-3 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
                  1-on-1 Online Nutrition &amp; Fitness Coaches
                </h2>
                <p className="mt-2 bangla-safe text-sm leading-relaxed text-ink-secondary">
                  Dhaka lifestyle, hostel routine ar home-cooked Deshi meals bujhe emon
                  vetted coaches-der directory khub shighroi ekhane add hobe.
                </p>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("upload")}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep touch-manipulation"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Match Kitchens via Upload Plan</span>
                  </button>
                </div>
              </section>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
