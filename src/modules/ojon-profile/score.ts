/**
 * Pure, deterministic Ojon Habit Profile scoring engine (0-100) and Dhaka archetype mapper.
 * Implements Story 1.2 (docs/02-PRD.md) and the zero-body-shaming Dhaka Banglish voice
 * from docs/01-BRANDING-DESIGN.md (§2.2, §5.2).
 */
import type { OjonGoalType } from "@/lib/supabase/types";
import { normalizeOjonGoal, type OjonGoalInput } from "./calculations";

export type ScreenTimeTier = "under_3" | "3_to_5" | "5_to_8" | "8_plus";
export type PushupsTier = "30_plus" | "16_to_30" | "6_to_15" | "0_to_5";
export type ChaCupsTier = "0_to_1" | "2_to_3" | "4_to_5" | "6_plus";
export type SleepHoursTier = "7_to_8" | "6_to_7" | "9_plus" | "under_6";
export type WaterGlassesTier = "8_plus" | "5_to_7" | "3_to_4" | "under_3";

export type HabitQuestionId =
  | "screenTime"
  | "pushups"
  | "chaCups"
  | "sleepHours"
  | "waterGlasses";

export interface HabitAnswers {
  readonly screenTime: ScreenTimeTier;
  readonly pushups: PushupsTier;
  readonly chaCups: ChaCupsTier;
  readonly sleepHours: SleepHoursTier;
  readonly waterGlasses: WaterGlassesTier;
}

export type PartialHabitAnswers = Partial<HabitAnswers>;

export interface HabitOptionMeta<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly sublabel: string;
  readonly shortStat: string;
  readonly points: number;
}

export interface HabitQuestionMeta<K extends HabitQuestionId = HabitQuestionId> {
  readonly id: K;
  readonly stepNumber: number;
  readonly title: string;
  readonly subtitleBn: string;
  readonly categoryLabel: string;
  readonly options: readonly HabitOptionMeta<HabitAnswers[K]>[];
}

export type OjonArchetypeId =
  | "midnight_biryani_scholar"
  | "hostel_hustler"
  | "cha_break_philosopher"
  | "rickshaw_sprinter"
  | "balanced_dhanmondi_soul"
  | "gulshan_gym_regular";

export type ScoreArchetypeTone = "mint" | "emerald" | "terracotta" | "amber";

export interface OjonArchetypeMeta {
  readonly id: OjonArchetypeId;
  readonly minScore: number;
  readonly maxScore: number;
  readonly name: string;
  readonly nameBn: string;
  readonly badge: string;
  readonly blurb: string;
  readonly tone: ScoreArchetypeTone;
}

export interface ScoreBreakdownItem {
  readonly id: HabitQuestionId;
  readonly label: string;
  readonly selectedValue: string;
  readonly selectedLabel: string;
  readonly shortStat: string;
  readonly points: number;
  readonly maxPoints: 20;
  readonly status: "strong" | "steady" | "needs_boost";
}

export interface OjonScoreContext {
  readonly weightKg?: number | null;
  readonly goal?: OjonGoalInput | null;
}

export interface OjonScoreResult {
  readonly score: number;
  readonly archetypeId: OjonArchetypeId;
  readonly archetype: string;
  readonly archetypeBn: string;
  readonly badge: string;
  readonly blurb: string;
  readonly goalTip: string;
  readonly tone: ScoreArchetypeTone;
  readonly breakdown: readonly ScoreBreakdownItem[];
}

export const SCREEN_TIME_VALUES = ["under_3", "3_to_5", "5_to_8", "8_plus"] as const;
export const PUSHUPS_VALUES = ["30_plus", "16_to_30", "6_to_15", "0_to_5"] as const;
export const CHA_CUPS_VALUES = ["0_to_1", "2_to_3", "4_to_5", "6_plus"] as const;
export const SLEEP_HOURS_VALUES = ["7_to_8", "6_to_7", "9_plus", "under_6"] as const;
export const WATER_GLASSES_VALUES = ["8_plus", "5_to_7", "3_to_4", "under_3"] as const;

export const MAX_POINTS_PER_HABIT = 20 as const;

/**
 * 5 Gen-Z Dhaka Banglish habit cards rendered one step at a time in `HabitQuiz`.
 * Each question contributes 0-20 points for an exact 0-100 deterministic score.
 */
export const HABIT_QUESTIONS: readonly [
  HabitQuestionMeta<"screenTime">,
  HabitQuestionMeta<"pushups">,
  HabitQuestionMeta<"chaCups">,
  HabitQuestionMeta<"sleepHours">,
  HabitQuestionMeta<"waterGlasses">,
] = [
  {
    id: "screenTime",
    stepNumber: 1,
    title: "Daily Phone / Reel Screen Time?",
    subtitleBn: "Instagram Reels, YouTube ar scrolling shob miliye din-e koto ghonta?",
    categoryLabel: "Screen Time",
    options: [
      {
        value: "under_3",
        label: "Under 3 hours",
        sublabel: "Phone-theke chhuti, real life active",
        shortStat: "< 3h Screen",
        points: 20,
      },
      {
        value: "3_to_5",
        label: "3 – 5 hours",
        sublabel: "Work/study + mild evening scrolling",
        shortStat: "3–5h Screen",
        points: 14,
      },
      {
        value: "5_to_8",
        label: "5 – 8 hours",
        sublabel: "Jam-e ar raat-e besh kichukhon scroll hoy",
        shortStat: "5–8h Screen",
        points: 7,
      },
      {
        value: "8_plus",
        label: "8+ hours",
        sublabel: "Screen-er sathe full-time relationship",
        shortStat: "8h+ Screen",
        points: 0,
      },
    ],
  },
  {
    id: "pushups",
    stepNumber: 2,
    title: "Ek Din-e Koto-gulo Push-ups?",
    subtitleBn: "Bench, wall, knee ba standard — jekono style count hobe!",
    categoryLabel: "Movement",
    options: [
      {
        value: "30_plus",
        label: "30+ push-ups",
        sublabel: "Solid upper-body & gym-ready routine",
        shortStat: "30+ Push-ups",
        points: 20,
      },
      {
        value: "16_to_30",
        label: "16 – 30 push-ups",
        sublabel: "Consistent daily strength check",
        shortStat: "16–30 Push-ups",
        points: 14,
      },
      {
        value: "6_to_15",
        label: "6 – 15 push-ups",
        sublabel: "Warm-up cholche, aste aste barche",
        shortStat: "6–15 Push-ups",
        points: 7,
      },
      {
        value: "0_to_5",
        label: "0 – 5 push-ups",
        sublabel: "Desk life heavy — ajk thekei shuru kora jay",
        shortStat: "0–5 Push-ups",
        points: 0,
      },
    ],
  },
  {
    id: "chaCups",
    stepNumber: 3,
    title: "Din-e Koy Cup Cha / Sweet Drink?",
    subtitleBn: "Tong-er dudh cha, office coffee, ba cold drinks miliye daily average.",
    categoryLabel: "Cha & Sugar",
    options: [
      {
        value: "0_to_1",
        label: "0 – 1 cup / day",
        sublabel: "Black/lal cha ba zero-sugar champion",
        shortStat: "0–1 Cha/Day",
        points: 20,
      },
      {
        value: "2_to_3",
        label: "2 – 3 cups / day",
        sublabel: "Classic Dhaka work & adda balance",
        shortStat: "2–3 Cha/Day",
        points: 14,
      },
      {
        value: "4_to_5",
        label: "4 – 5 cups / day",
        sublabel: "Tong-er mama-r VIP regular customer",
        shortStat: "4–5 Cha/Day",
        points: 7,
      },
      {
        value: "6_plus",
        label: "6+ cups / day",
        sublabel: "Cha chara focus-i ashe na!",
        shortStat: "6+ Cha/Day",
        points: 0,
      },
    ],
  },
  {
    id: "sleepHours",
    stepNumber: 4,
    title: "Raat-e Avg Koto Ghonta Ghum Hoy?",
    subtitleBn: "Proper recovery-i healthy ojon ar fresh mood-er main fuel.",
    categoryLabel: "Sleep",
    options: [
      {
        value: "7_to_8",
        label: "7 – 8 hours",
        sublabel: "Sweet spot recovery — brain & body fresh",
        shortStat: "7–8h Sleep",
        points: 20,
      },
      {
        value: "6_to_7",
        label: "6 – 7 hours",
        sublabel: "Dhaka commute routine-e decent sleep",
        shortStat: "6–7h Sleep",
        points: 14,
      },
      {
        value: "9_plus",
        label: "9+ hours",
        sublabel: "Extra rest — daytime walk add korle darun",
        shortStat: "9h+ Sleep",
        points: 10,
      },
      {
        value: "under_6",
        label: "Under 6 hours",
        sublabel: "Night owl hustle — 30 min age ghumalei magic",
        shortStat: "< 6h Sleep",
        points: 0,
      },
    ],
  },
  {
    id: "waterGlasses",
    stepNumber: 5,
    title: "Din-e Koto Glass Pani Khawa Hoy?",
    subtitleBn: "1 glass ≈ 250ml. Dhaka-r gorom-e hydration game strong rakha lagbe.",
    categoryLabel: "Hydration",
    options: [
      {
        value: "8_plus",
        label: "8+ glasses (2L+)",
        sublabel: "Bottle pashe rakha pro habit",
        shortStat: "8+ Water",
        points: 20,
      },
      {
        value: "5_to_7",
        label: "5 – 7 glasses (1.5L)",
        sublabel: "Good base, just 2 glass baralei perfect",
        shortStat: "5–7 Water",
        points: 14,
      },
      {
        value: "3_to_4",
        label: "3 – 4 glasses (1L)",
        sublabel: "Kaj-er chape pani khaoa bhule jai",
        shortStat: "3–4 Water",
        points: 7,
      },
      {
        value: "under_3",
        label: "Under 3 glasses",
        sublabel: "Cha beshi, pani kom — reminder lagbe!",
        shortStat: "< 3 Water",
        points: 0,
      },
    ],
  },
] as const;

/**
 * 6 non-shaming Dhaka lifestyle archetypes spanning `[0, 100]` contiguously with zero gaps.
 */
export const OJON_ARCHETYPES: readonly OjonArchetypeMeta[] = [
  {
    id: "midnight_biryani_scholar",
    minScore: 0,
    maxScore: 29,
    name: "Midnight Biryani Scholar",
    nameBn: "রাতের বিরিয়ানি স্কলার",
    badge: "Night-Owl Mode",
    blurb:
      "Midnight reel ar heavy dinner-e raat par — tension nei! Ajk 2 glass pani ar tel-kom homemade lunch diyei momentum flip korun.",
    tone: "terracotta",
  },
  {
    id: "hostel_hustler",
    minScore: 30,
    maxScore: 49,
    name: "Hostel Hustler",
    nameBn: "হোস্টেল হাসলার",
    badge: "Grind Mode",
    blurb:
      "Class, deadline ba traffic hustle-e routine ulta-palta — ekta budget clean meal ar 10 ta push-up-ei energy wapas ashbe!",
    tone: "amber",
  },
  {
    id: "cha_break_philosopher",
    minScore: 50,
    maxScore: 64,
    name: "Cha-Break Philosopher",
    nameBn: "চা-ব্রেক ফিলোসফার",
    badge: "Steady Mover",
    blurb:
      "Tong-er adda ar kaj duitai balanced — ekta cha-e chini komiye ar protein-packed deshi tiffin nilei instant level up.",
    tone: "amber",
  },
  {
    id: "rickshaw_sprinter",
    minScore: 65,
    maxScore: 79,
    name: "Rickshaw Sprinter",
    nameBn: "রিকশা স্প্রিন্টার",
    badge: "Active Dhaka",
    blurb:
      "Dhaka traffic-er moddheo apnar routine solid! Clean sleep ar high-protein homemade meal rakhle score 85+ kachei.",
    tone: "emerald",
  },
  {
    id: "balanced_dhanmondi_soul",
    minScore: 80,
    maxScore: 91,
    name: "Balanced Dhanmondi Soul",
    nameBn: "ব্যালেন্সড ধানমন্ডি সোল",
    badge: "Lake-Walk Calm",
    blurb:
      "Bhorer Dhanmondi Lake walk-er moto calm ar consistent! Ei sustainable rhythm-tai long-term fit thakar ashol secret.",
    tone: "emerald",
  },
  {
    id: "gulshan_gym_regular",
    minScore: 92,
    maxScore: 100,
    name: "Gulshan Gym Regular",
    nameBn: "গুলশান জিম রেগুলার",
    badge: "Peak Consistency",
    blurb:
      "Sleep, pani, movement shob on point! High-protein low-oil homemade meal diyei ei clean streak dhore rakhun.",
    tone: "mint",
  },
] as const;

function buildGoalTip(
  goal: OjonGoalType,
  breakdown: readonly ScoreBreakdownItem[]
): string {
  const weakest = [...breakdown].sort((a, b) => a.points - b.points)[0];

  switch (goal) {
    case "fat_loss":
      return weakest?.id === "chaCups"
        ? "Fat Loss tip: Milk cha-er chini half korlei daily ~120 kcal free-te save hobe."
        : "Fat Loss tip: Tel-kom homemade lunch + 2 glass extra pani rakhle cravings kom thakbe.";
    case "muscle_gain":
      return weakest?.id === "sleepHours"
        ? "Muscle tip: 7+ hr ghum chara protein absorb slow hoy — ajk 30 min age ghum try korun."
        : "Muscle tip: Daily push-up streak-er sathe protidin 2 ta boiled dim ba grilled chicken add korun.";
    case "budget_clean":
      return "Budget Clean tip: Dal-bhat-er sathe boiled dim + shosha add korle kom khoroch-ei clean protein paben.";
    case "everyday_fit":
    default:
      return "Everyday Fit tip: Lunch ar dinner fixed slot-e homemade rakhlei Dhaka rush-e fitness effortless hoy.";
  }
}

/**
 * Type guard verifying all 5 habit questions have valid selections.
 */
export function isCompleteHabitAnswers(
  answers: PartialHabitAnswers | null | undefined
): answers is HabitAnswers {
  if (!answers) return false;
  return (
    SCREEN_TIME_VALUES.includes(answers.screenTime as ScreenTimeTier) &&
    PUSHUPS_VALUES.includes(answers.pushups as PushupsTier) &&
    CHA_CUPS_VALUES.includes(answers.chaCups as ChaCupsTier) &&
    SLEEP_HOURS_VALUES.includes(answers.sleepHours as SleepHoursTier) &&
    WATER_GLASSES_VALUES.includes(answers.waterGlasses as WaterGlassesTier)
  );
}

/**
 * Maps any integer score (clamped to `[0, 100]`) to one of the 6 Dhaka archetypes.
 * Pure & contiguous across 0..100 so no score can ever fall into an undefined gap.
 */
export function getArchetypeForScore(score: number): OjonArchetypeMeta {
  const safeScore = Number.isFinite(score)
    ? Math.max(0, Math.min(100, Math.round(score)))
    : 50;

  return (
    OJON_ARCHETYPES.find(
      (item) => safeScore >= item.minScore && safeScore <= item.maxScore
    ) ?? OJON_ARCHETYPES[2]
  );
}

/**
 * Computes a deterministic 0-100 Ojon Score, Dhaka archetype, and per-habit breakdown
 * from the 5 lifestyle answers plus optional goal context.
 *
 * Note: `weightKg` never penalizes the score—zero body-shaming is an invariant.
 *
 * @param answers - Complete 5-habit answers.
 * @param context - Optional weight & goal metadata for contextual guidance.
 * @returns Deterministic `OjonScoreResult` (`score` strictly within `[0, 100]`).
 */
export function calculateOjonScore(
  answers: HabitAnswers,
  context?: OjonScoreContext
): OjonScoreResult {
  const breakdown: ScoreBreakdownItem[] = HABIT_QUESTIONS.map((question) => {
    const selectedValue = answers[question.id];
    const matchedOption =
      question.options.find((opt) => opt.value === selectedValue) ??
      question.options[question.options.length - 1];

    const status: ScoreBreakdownItem["status"] =
      matchedOption.points >= 18
        ? "strong"
        : matchedOption.points >= 10
          ? "steady"
          : "needs_boost";

    return {
      id: question.id,
      label: question.categoryLabel,
      selectedValue: matchedOption.value,
      selectedLabel: matchedOption.label,
      shortStat: matchedOption.shortStat,
      points: matchedOption.points,
      maxPoints: MAX_POINTS_PER_HABIT,
      status,
    };
  });

  const rawSum = breakdown.reduce((total, item) => total + item.points, 0);
  const score = Math.max(0, Math.min(100, Math.round(rawSum)));
  const archetypeMeta = getArchetypeForScore(score);
  const normalizedGoal = normalizeOjonGoal(context?.goal);

  return {
    score,
    archetypeId: archetypeMeta.id,
    archetype: archetypeMeta.name,
    archetypeBn: archetypeMeta.nameBn,
    badge: archetypeMeta.badge,
    blurb: archetypeMeta.blurb,
    goalTip: buildGoalTip(normalizedGoal, breakdown),
    tone: archetypeMeta.tone,
    breakdown,
  };
}
