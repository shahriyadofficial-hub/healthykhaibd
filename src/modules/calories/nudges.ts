/**
 * Pure Gen-Z / Gen-Alpha Dhaka Banglish habit nudge generator (`T-30`).
 * Produces `brutal` (strictly about habits, NEVER body appearance), `helpful`, and
 * `hype` nudges capped at 6 items.
 */
import type { OjonMacroTargets } from "@/modules/ojon-profile/calculations";
import type { OjonProfileState } from "@/modules/ojon-profile/store";
import {
  diffCalendarDays,
  getEffectiveStreakCount,
  type StreaksState,
} from "@/modules/ojon-profile/streaks";

export type NudgeTone = "brutal" | "helpful" | "hype";

export interface HabitNudge {
  readonly id: string;
  readonly tone: NudgeTone;
  /** Clean English title per brand voice rules. */
  readonly title: string;
  /** Supportive or brutally honest habit-focused Dhaka Banglish microcopy. */
  readonly body: string;
  readonly href: string;
}

export interface BuildNudgesInput {
  readonly dateDhaka: string;
  /** Optional 0–23 Dhaka local hour (`Asia/Dhaka`). Defaults to current Dhaka hour. */
  readonly hourDhaka?: number;
  readonly streaks: StreaksState;
  readonly todayTotals: {
    readonly kcal: number;
    readonly proteinG: number;
  };
  readonly targets: Pick<OjonMacroTargets, "kcalTarget" | "proteinTargetG">;
  readonly profile: Pick<OjonProfileState, "weightKg" | "goal" | "areaSlug">;
}

export function getDhakaHour(referenceDate: Date = new Date()): number {
  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      hour: "2-digit",
      hour12: false,
    }).format(referenceDate);
    const parsed = Number(formatted);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 23) {
      return parsed;
    }
  } catch {
    // Fallback to UTC+6
  }
  return new Date(referenceDate.getTime() + 6 * 3600 * 1000).getUTCHours();
}

export function buildNudges(input: BuildNudgesInput): HabitNudge[] {
  const { dateDhaka, streaks, todayTotals, targets } = input;
  const hour = input.hourDhaka ?? getDhakaHour();
  const nudges: HabitNudge[] = [];

  const proteinRatio =
    targets.proteinTargetG > 0 ? todayTotals.proteinG / targets.proteinTargetG : 0;

  // 1. Hype nudge when protein target hit (>= 85%)
  if (proteinRatio >= 0.85) {
    nudges.push({
      id: "protein-w",
      tone: "hype",
      title: "Protein Target Locked In",
      body: `Protein W (${todayTotals.proteinG}g hit)! Main character discipline era — Aura +10 secured, no cap.`,
      href: "/calories",
    });
  } else {
    // Check if protein_era has been missed 3+ days
    const lastProtein = streaks.items.protein_era.lastDate;
    const proteinGap = lastProtein ? diffCalendarDays(lastProtein, dateDhaka) : 4;
    if (proteinGap >= 3) {
      nudges.push({
        id: "protein-miss-brutal",
        tone: "brutal",
        title: "Protein Streak Slipping",
        body: "Protein target miss 3 din in a row. Only bhat-alu won't lock in those gains — add 2 dim ba grilled chicken box today.",
        href: "/calories",
      });
    }
  }

  // 2. Late-evening streak expiry warning (after 20:00 Dhaka time)
  const plateStreak = getEffectiveStreakCount(
    streaks.items.plate_drop,
    "plate_drop",
    dateDhaka
  );
  const checkedPlateToday = streaks.items.plate_drop.lastDate === dateDhaka;
  if (hour >= 20 && plateStreak >= 2 && !checkedPlateToday) {
    nudges.push({
      id: "plate-drop-midnight",
      tone: "brutal",
      title: "Plate Drop Dies at Midnight",
      body: `Your ${plateStreak}-day Plate Drop streak resets at 12:00 AM. Dinner-er photo drop kore save it — don't fumble the aura.`,
      href: "/ojon",
    });
  }

  // 3. Zero meals logged after 2 PM Dhaka time
  if (todayTotals.kcal === 0 && hour >= 14) {
    nudges.push({
      id: "ghosting-calorie-log",
      tone: "brutal",
      title: "Zero Meals Logged Today",
      body: "Dupur par hoye gelo ar Calorie log 0? Delulu guessing bondho kore 10 second-e lunch-ta log koro.",
      href: "/calories",
    });
  } else if (todayTotals.kcal > 0 && proteinRatio < 0.5) {
    const remainingP = Math.max(0, Math.round(targets.proteinTargetG - todayTotals.proteinG));
    nudges.push({
      id: "protein-gap-helpful",
      tone: "helpful",
      title: "Easy Protein Catch-Up",
      body: `Ajk aro ~${remainingP}g protein baki. Bikel-e chola-tok doi ba dinner-e homemade fish/chicken box nilei clean W.`,
      href: "/",
    });
  }

  // 4. Weekly scale check reminder if > 7 days old
  const lastScale = streaks.items.scale_check.lastDate;
  const scaleGap = lastScale ? diffCalendarDays(lastScale, dateDhaka) : 9;
  if (scaleGap >= 7) {
    nudges.push({
      id: "weekly-scale-check",
      tone: "helpful",
      title: "Weekly Scale Check Ready",
      body: "7 din hoye geche — Ojon Profile-e quick weight update dile daily macro target sharp thakbe (+10 aura).",
      href: "/ojon",
    });
  }

  // 5. Hype milestone if any active streak >= 3
  const logStreak = getEffectiveStreakCount(
    streaks.items.log_lock_in,
    "log_lock_in",
    dateDhaka
  );
  if (logStreak >= 3) {
    nudges.push({
      id: "log-streak-hype",
      tone: "hype",
      title: `${logStreak}-Day Log Lock-In`,
      body: `It's giving pure consistency! ${logStreak} din dhore daily tracking cholche — keep cooking.`,
      href: "/ojon",
    });
  }

  // Always guarantee at least 1 helpful discovery nudge
  if (nudges.length < 2) {
    nudges.push({
      id: "khao-demo-box-nudge",
      tone: "helpful",
      title: "Skip Hotel Oil Tonight",
      body: "Baire heavy teler bhuna skip kore Khao feed theke pasher home kitchen-er low-oil plate check korun.",
      href: "/",
    });
  }

  return nudges.slice(0, 6);
}
