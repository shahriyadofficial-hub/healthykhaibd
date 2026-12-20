/**
 * Ephemeral Adda HealthBuddy profile questions, compatibility percentage matcher,
 * and Dhaka health-stranger conversational pool (no login, no persisted chat history).
 * Inspired by the viral `twostrangers.bd` format, focused on health, food, and fitness.
 */

export type AddaGoalId = "fat_loss" | "muscle_gain" | "clean_eating" | "energy_sleep";
export type AddaFoodVibeId = "deshi_home" | "high_protein" | "budget_student" | "low_oil";
export type AddaWorkoutStyleId = "morning_walk" | "gym_lifter" | "home_yoga" | "just_starting";
export type AddaChaiHabitId = "no_sugar_cha" | "dudh_cha_lover" | "black_coffee" | "water_first";
export type AddaAreaZoneId = "mirpur_uttara" | "dhanmondi_mohammadpur" | "banani_gulshan" | "anywhere_dhaka";

export interface AddaProfile {
  readonly goal?: AddaGoalId;
  readonly foodVibe?: AddaFoodVibeId;
  readonly workoutStyle?: AddaWorkoutStyleId;
  readonly chaiHabit?: AddaChaiHabitId;
  readonly areaZone?: AddaAreaZoneId;
}

export type AddaQuestionKey = keyof AddaProfile;

export interface AddaOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly sublabel: string;
}

export interface AddaQuestion {
  readonly key: AddaQuestionKey;
  readonly prompt: string;
  readonly helper: string;
  readonly options: readonly AddaOption[];
}

export const ADDA_QUESTIONS: readonly AddaQuestion[] = [
  {
    key: "goal",
    prompt: "What's your main health vibe right now?",
    helper: "Helps us match you with someone walking the same path.",
    options: [
      { value: "fat_loss", label: "Cut / Fat Loss", sublabel: "Lighter, steady energy" },
      { value: "muscle_gain", label: "Build Muscle", sublabel: "More protein & strength" },
      { value: "clean_eating", label: "Clean Eating", sublabel: "Less oily outside food" },
      { value: "energy_sleep", label: "Better Energy", sublabel: "Fix sleep & habits" },
    ],
  },
  {
    key: "foodVibe",
    prompt: "Pick your usual plate style",
    helper: "Your everyday Dhaka food preference.",
    options: [
      { value: "deshi_home", label: "Deshi Homemade", sublabel: "Dal, bhat, machh, sabzi" },
      { value: "high_protein", label: "High Protein", sublabel: "Egg, chicken, chola" },
      { value: "budget_student", label: "Budget Friendly", sublabel: "Clean food under ৳180" },
      { value: "low_oil", label: "Light & Low Oil", sublabel: "Simple, easy digestion" },
    ],
  },
  {
    key: "workoutStyle",
    prompt: "How do you like to move?",
    helper: "Zero pressure — even a short walk counts.",
    options: [
      { value: "morning_walk", label: "Morning Walk", sublabel: "Park / rooftop rounds" },
      { value: "gym_lifter", label: "Gym / Lifting", sublabel: "Dumbbells & progressive sets" },
      { value: "home_yoga", label: "Home Workout", sublabel: "Bodyweight / stretching" },
      { value: "just_starting", label: "Just Starting", sublabel: "Building the habit slowly" },
    ],
  },
  {
    key: "chaiHabit",
    prompt: "Be honest about your afternoon cup",
    helper: "The real Dhaka compatibility test.",
    options: [
      { value: "no_sugar_cha", label: "Rong Cha (No Sugar)", sublabel: "Clean & sharp" },
      { value: "dudh_cha_lover", label: "Dudh Cha (Cutting Back)", sublabel: "Work in progress" },
      { value: "black_coffee", label: "Black Coffee", sublabel: "Pre-workout fuel" },
      { value: "water_first", label: "Water & Lemon", sublabel: "Hydration squad" },
    ],
  },
  {
    key: "areaZone",
    prompt: "Which side of Dhaka?",
    helper: "Optional — never shares your exact location.",
    options: [
      { value: "mirpur_uttara", label: "Mirpur / Uttara", sublabel: "North zone" },
      { value: "dhanmondi_mohammadpur", label: "Dhanmondi / Mohammadpur", sublabel: "West / Central" },
      { value: "banani_gulshan", label: "Banani / Gulshan / Badda", sublabel: "East / Central" },
      { value: "anywhere_dhaka", label: "Anywhere in Dhaka", sublabel: "Happy to match all" },
    ],
  },
];

export const ADDA_PROFILE_STORAGE_KEY = "hk_adda_profile_v1";

export function getOptionLabel(key: AddaQuestionKey, value: string | undefined): string {
  if (!value) return "Not set";
  const q = ADDA_QUESTIONS.find((item) => item.key === key);
  return q?.options.find((o) => o.value === value)?.label ?? value;
}

export function getProfileCompleteness(profile: AddaProfile): {
  answered: number;
  total: number;
  percent: number;
  nextMissingKey: AddaQuestionKey | null;
} {
  const total = ADDA_QUESTIONS.length;
  let answered = 0;
  let nextMissingKey: AddaQuestionKey | null = null;
  for (const q of ADDA_QUESTIONS) {
    if (profile[q.key]) {
      answered += 1;
    } else if (!nextMissingKey) {
      nextMissingKey = q.key;
    }
  }
  return {
    answered,
    total,
    percent: Math.round((answered / total) * 100),
    nextMissingKey,
  };
}

export interface AddaStranger {
  readonly id: string;
  readonly codename: string;
  readonly badge: string;
  readonly bio: string;
  readonly profile: Required<AddaProfile>;
  readonly goalSummary: string;
  readonly opener: string;
  readonly replyHints: readonly string[];
}

export const ADDA_STRANGER_POOL: readonly AddaStranger[] = [
  {
    id: "stranger-rongcha",
    codename: "RongCha_Mirpur",
    badge: "Warm Morning Walker",
    bio: "Swapping late-night singara for roasted chola & boiled eggs.",
    profile: {
      goal: "fat_loss",
      foodVibe: "deshi_home",
      workoutStyle: "morning_walk",
      chaiHabit: "no_sugar_cha",
      areaZone: "mirpur_uttara",
    },
    goalSummary: "Lose 4 kg steadily with homemade dal-sabzi & 30 min morning walks",
    opener: "Hey! Saw our health match — ajke lunch e ki khaila? Homemade na bahirer?",
    replyHints: [
      "Solid choice! Ami ajke 2 ta boiled dim + lal chaler bhat diye try korsi.",
      "Honestly Dhaka te oily food avoid kora hard, but rong cha without sugar changed the game for me.",
      "Ami morning walk kori 6:30 ta dike — even 25 min makes the whole day lighter.",
      "If you want, we can become buddies and share our actual goal cards!",
    ],
  },
  {
    id: "stranger-protein",
    codename: "ProteinBhat_Dhan",
    badge: "Consistent Lifter",
    bio: "Trying to hit 100g protein daily without breaking a Dhaka student budget.",
    profile: {
      goal: "muscle_gain",
      foodVibe: "high_protein",
      workoutStyle: "gym_lifter",
      chaiHabit: "black_coffee",
      areaZone: "dhanmondi_mohammadpur",
    },
    goalSummary: "Hit 100g protein/day & lift 4x/week on a realistic home-food budget",
    opener: "Salam! Protein target hit kora ki Dhaka food diye tough lagtese, na manageable?",
    replyHints: [
      "Bro boiled egg, chicken breast r musur dal combo is honestly unbeatable.",
      "Black coffee before gym gives me crazy focus without extra sugar calories.",
      "Sleep fix korle recovery onek fast hoy — trying to shut down phone before 12.",
      "Tumi chaile buddy hoye goal share korte pari, zero pressure!",
    ],
  },
  {
    id: "stranger-chola",
    codename: "CholaVibes_Badda",
    badge: "Budget Clean Eater",
    bio: "Keeping meals under ৳180 and cutting down dudh cha one cup at a time.",
    profile: {
      goal: "clean_eating",
      foodVibe: "budget_student",
      workoutStyle: "home_yoga",
      chaiHabit: "dudh_cha_lover",
      areaZone: "banani_gulshan",
    },
    goalSummary: "Eat clean under ৳180/meal & reduce dudh cha to 1 cup/day",
    opener: "Hi! Dudh cha chhara bikel ta kemon jeno khali lage — tumi ki substitute koro?",
    replyHints: [
      "Same! Ami ekhon 2 cup theke 1 cup e namaisi, progress is progress.",
      "Home workout e 20 min bodyweight + stretching korlei mood ekdom fresh hoy.",
      "Roasted chola + lebu + shosha is my absolute favorite evening snack.",
      "Let's keep chatting as long as you want — or tap Be Buddy whenever you're ready!",
    ],
  },
  {
    id: "stranger-lemon",
    codename: "LemonWater_Uttara",
    badge: "Fresh Start Energy",
    bio: "Just starting my fitness era — fixing sleep, hydration, and light dinners.",
    profile: {
      goal: "energy_sleep",
      foodVibe: "low_oil",
      workoutStyle: "just_starting",
      chaiHabit: "water_first",
      areaZone: "mirpur_uttara",
    },
    goalSummary: "Sleep 7.5 hrs/night, drink 8 glasses of water & eat lighter dinners",
    opener: "Hey there! Just starting my health reset this week — ki ekta small habit tumar help korse?",
    replyHints: [
      "Drinking water right after waking up weirdly boosts energy way better than scrolling.",
      "Light oil dinner (fish or egg + ruti) makes mornings feel ten times easier.",
      "Zero body-shaming, just showing up a little better than yesterday.",
      "Happy to be your accountability buddy if you want to share goals!",
    ],
  },
];

export interface MatchResult {
  readonly stranger: AddaStranger;
  readonly scorePercent: number;
  readonly sharedReasons: readonly string[];
}

const WEIGHTS: Record<AddaQuestionKey, number> = {
  goal: 32,
  foodVibe: 22,
  workoutStyle: 20,
  chaiHabit: 14,
  areaZone: 12,
};

/**
 * Computes a deterministic 0–100% health profile compatibility score between
 * the user's answered Adda profile and a stranger.
 */
export function computeMatchScore(
  user: AddaProfile,
  stranger: AddaStranger
): MatchResult {
  let earned = 0;
  let maxPossible = 0;
  const sharedReasons: string[] = [];

  for (const q of ADDA_QUESTIONS) {
    const key = q.key;
    const uVal = user[key];
    const sVal = stranger.profile[key];
    const weight = WEIGHTS[key];

    if (!uVal) continue;
    maxPossible += weight;

    if (uVal === sVal) {
      earned += weight;
      sharedReasons.push(getOptionLabel(key, uVal));
    } else if (key === "areaZone" && (uVal === "anywhere_dhaka" || sVal === "anywhere_dhaka")) {
      earned += Math.round(weight * 0.75);
      sharedReasons.push("Open Dhaka Zone");
    } else if (key === "goal" && ((uVal === "fat_loss" && sVal === "clean_eating") || (uVal === "clean_eating" && sVal === "fat_loss"))) {
      earned += Math.round(weight * 0.65);
      sharedReasons.push("Clean Calorie Focus");
    } else if (key === "workoutStyle" && ((uVal === "morning_walk" && sVal === "just_starting") || (uVal === "just_starting" && sVal === "morning_walk"))) {
      earned += Math.round(weight * 0.6);
      sharedReasons.push("Gentle Pace");
    } else {
      earned += Math.round(weight * 0.25);
    }
  }

  // Fallback warm score when user answered only 1 question.
  const rawPct = maxPossible > 0 ? Math.round((earned / maxPossible) * 100) : 55;
  const scorePercent = Math.max(42, Math.min(98, rawPct));

  return {
    stranger,
    scorePercent,
    sharedReasons: sharedReasons.length > 0 ? sharedReasons : ["Dhaka Health Adda"],
  };
}

/**
 * Picks the best matching stranger (excluding `excludeId` when user skips to next stranger).
 */
export function pickBestStranger(
  user: AddaProfile,
  excludeId?: string
): MatchResult {
  const candidates = ADDA_STRANGER_POOL.filter((s) => s.id !== excludeId);
  const scored = candidates.map((s) => computeMatchScore(user, s));
  scored.sort((a, b) => b.scorePercent - a.scorePercent);
  return scored[0] ?? computeMatchScore(user, ADDA_STRANGER_POOL[0]!);
}
