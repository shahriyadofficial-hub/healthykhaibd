/**
 * Plain Dhaka Banglish habit nudge generator (`T-30`).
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
      body: `Apni aj ${todayTotals.proteinG}g protein peyechen. Darun, target-er kache pouchhe gechen.`,
      href: "/calories",
    });
  } else {
    // Check if protein_era has been missed 3+ days
    // Only for people who have logged protein before; new users never see a "missed" message.
    const lastProtein = streaks.items.protein_era.lastDate;
    const proteinGap = lastProtein ? diffCalendarDays(lastProtein, dateDhaka) : 0;
    if (lastProtein && proteinGap >= 3) {
      nudges.push({
        id: "protein-miss-brutal",
        tone: "brutal",
        title: "Protein Check",
        body: "Koyekdin protein log kora hoyni. Aj 2ta dim ba ekta chicken box add korle target-er kache jete parben.",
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
      title: "Keep Your Plate Streak",
      body: `Apnar ${plateStreak} din-er Plate streak ache. Dinner-er photo diye aj-o continue korte paren, na korleo kono somossa nei.`,
      href: "/ojon",
    });
  }

  // 3. Zero meals logged after 2 PM Dhaka time
  if (todayTotals.kcal === 0 && hour >= 14) {
    nudges.push({
      id: "ghosting-calorie-log",
      tone: "brutal",
      title: "Zero Meals Logged Today",
      body: "Ajker lunch ekhono log hoyni. 10 second-e Calorie-te ta add kore nin.",
      href: "/calories",
    });
  } else if (todayTotals.kcal > 0 && proteinRatio < 0.5) {
    const remainingP = Math.max(0, Math.round(targets.proteinTargetG - todayTotals.proteinG));
    nudges.push({
      id: "protein-gap-helpful",
      tone: "helpful",
      title: "Easy Protein Catch-Up",
      body: `Ajk aro ~${remainingP}g protein baki. Bikel-e tok doi ba dinner-e homemade fish ba chicken box nile target-er kache jaben.`,
      href: "/",
    });
  }

  // 4. Weekly scale check reminder if > 7 days old (never for brand-new visitors)
  const lastScale = streaks.items.scale_check.lastDate;
  const scaleGap = lastScale ? diffCalendarDays(lastScale, dateDhaka) : 0;
  if (lastScale && scaleGap >= 7) {
    nudges.push({
      id: "weekly-scale-check",
      tone: "helpful",
      title: "Weekly Weight Check",
      body: "7 din hoye geche. Ojon Profile-e weight update korle daily target thik thakbe.",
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
      body: `${logStreak} din dhore daily log korchhen. Chaliye jan.`,
      href: "/ojon",
    });
  }

  // Always guarantee at least 1 helpful discovery nudge
  if (nudges.length < 2) {
    nudges.push({
      id: "khao-demo-box-nudge",
      tone: "helpful",
      title: "Try a Home Kitchen Tonight",
      body: "Khawa-te apnar area-r home kitchen-er menu dekhun. Kom teler plate pabe.",
      href: "/",
    });
  }

  return nudges.slice(0, 6);
}
