/**
 * Domain types, category metadata, instant Banglish/Bangla search helpers, and
 * curated Dhaka Health Insights cards for the `/calories` tracker.
 * Implements docs/02-PRD.md (Story 5.4) and docs/01-BRANDING-DESIGN.md (§2.1, §3.1, §5.2).
 */

export type DeshiFoodCategory =
  | "staples"
  | "proteins"
  | "lentils_veg"
  | "street_snacks"
  | "drinks_cha"
  | "breakfast_oats"
  | "fruits_dairy"
  | "deshi_meals";

export interface DeshiFoodItem {
  /** Stable unique slug used for search keys, analytics (`food_slug`), and `calorie_logs.food_id`. */
  readonly id: string;
  /** Clear English + familiar Banglish display name. */
  readonly nameEn: string;
  /** Bangla script name rendered with `.bangla-safe` line-height cushioning. */
  readonly nameBn: string;
  /** Banglish, English, and Bangla search aliases for instant client lookup. */
  readonly aliases: readonly string[];
  /** Primary culinary group used by category filter pills. */
  readonly category: DeshiFoodCategory;
  /** Everyday Dhaka household/street serving anchor (e.g. `1 cup cooked (150g)`). */
  readonly servingLabel: string;
  /** Estimated calories (kcal) per 1x serving. */
  readonly kcal: number;
  /** Estimated protein (grams) per 1x serving. */
  readonly proteinG: number;
  /** Estimated carbohydrates (grams) per 1x serving. */
  readonly carbsG: number;
  /** Estimated fat (grams) per 1x serving. */
  readonly fatG: number;
  /** Warm, practical, zero-body-shaming Banglish/Bangla nutrition tip. */
  readonly healthTipBn: string;
}

export interface DeshiFoodCategoryMeta {
  readonly id: DeshiFoodCategory;
  readonly label: string;
  readonly shortLabel: string;
}

/**
 * Ordered category pill definitions matching `deshi-foods.json`.
 */
export const DESHI_FOOD_CATEGORIES: readonly DeshiFoodCategoryMeta[] = [
  { id: "staples", label: "Bhat, Ruti & Staples", shortLabel: "Staples" },
  { id: "proteins", label: "Dim, Chicken & Fish", shortLabel: "Proteins" },
  { id: "lentils_veg", label: "Dal, Shobji & Bhorta", shortLabel: "Dal & Veg" },
  { id: "street_snacks", label: "Dhaka Street Snacks", shortLabel: "Street Snacks" },
  { id: "drinks_cha", label: "Cha & Drinks", shortLabel: "Cha & Drinks" },
  { id: "breakfast_oats", label: "Oats & Clean Nasta", shortLabel: "Oats & Nasta" },
  { id: "fruits_dairy", label: "Fruits & Doi / Dairy", shortLabel: "Fruits & Dairy" },
  { id: "deshi_meals", label: "Full Deshi Meals", shortLabel: "Deshi Meals" },
] as const;

export type InsightIconKey =
  | "droplets"
  | "coffee"
  | "egg"
  | "moon"
  | "utensils"
  | "sun"
  | "flame"
  | "sunrise"
  | "dumbbell";

export type InsightTone = "emerald" | "terracotta" | "mint" | "turmeric";

export interface CalorieHealthInsight {
  readonly id: string;
  readonly tag: string;
  readonly titleBn: string;
  readonly bodyBn: string;
  readonly swapHighlight: string;
  readonly kcalImpactLabel: string;
  readonly iconKey: InsightIconKey;
  readonly tone: InsightTone;
}

/**
 * Nine evidence-backed, zero-body-shaming Bangla/Banglish health insight cards
 * crafted specifically around real Dhaka eating habits (hotel oil, tong cha, hostel budgets,
 * late-night biryani, rice balance, and humid-weather hydration).
 */
export const HEALTH_INSIGHTS: readonly CalorieHealthInsight[] = [
  {
    id: "hotel-oil-math",
    tag: "Hidden Oil Math",
    titleBn: "হোটেলের ভুনা বনাম বাসার রান্না — আসল তফাৎ তেলে",
    bodyBn:
      "Baire 1 plate hotel chicken bhuna-y prai 2–3 chamoch extra soyabean tel thake. Shudhu 1 tablespoon tel-ei 120 kcal — tai homemade low-oil jhol khele pet same bhora thake, calorie kome onek.",
    swapHighlight: "Swap: Hotel Chicken Bhuna -> Homemade Murgir Jhol",
    kcalImpactLabel: "-115 kcal / meal",
    iconKey: "droplets",
    tone: "terracotta",
  },
  {
    id: "dudh-cha-sugar-math",
    tag: "Tong Cha Reality",
    titleBn: "দিনে ৩ কাপ দুধ চা = প্রায় ১ প্লেট ভাতের ক্যালরি",
    bodyBn:
      "Dhaka adda-y 1 cup chini-shoho dudh cha ~115 kcal. Dine 3–4 cup khele 400+ liquid calorie chole ashe, kintu khida kome na! Bikel-er 2 cup cha-ke ada-lebu rong cha korlei shohoj win.",
    swapHighlight: "Swap: 2 cups Dudh Cha -> Chini-chara Rong / Lebu Cha",
    kcalImpactLabel: "-210 kcal / day",
    iconKey: "coffee",
    tone: "turmeric",
  },
  {
    id: "student-budget-protein",
    tag: "Student Budget Protein",
    titleBn: "হোস্টেল বাজেটে ৮০ টাকার মধ্যেই ২৩ গ্রাম প্রোটিন",
    bodyBn:
      "Clean protein mane expensive whey ba salmon noy. 2-ta shiddho dim (~৳28) + 1 cup ghono dal + 1 bowl shiddho chola milei prai 28–30g protein pawa jay — mess ar university budget-ei possible.",
    swapHighlight: "Combo: 2 Boiled Eggs + 1 cup Dal + Boiled Chola",
    kcalImpactLabel: "+28g protein",
    iconKey: "egg",
    tone: "emerald",
  },
  {
    id: "bhat-portion-balance",
    tag: "Deshi Carb Peace",
    titleBn: "ভাত ছাড়তে হবে না — প্লেটের ব্যালেন্স বদলান",
    bodyBn:
      "1 cup sada bhat matro 195 kcal! Shomosha bhat noy, shomosha 3 cup bhat-er shathe 1 piece mach. Plate-e 1 cup bhat + double protein + 1 bati shobji-shosha rakhlei fat loss ar energy duitai thakbe.",
    swapHighlight: "Plate Rule: 1 cup Bhat + 2x Protein + Shosha Salad",
    kcalImpactLabel: "Steady energy",
    iconKey: "utensils",
    tone: "mint",
  },
  {
    id: "late-night-biryani-swap",
    tag: "Dhaka Night Craving",
    titleBn: "রাতে বিরিয়ানি বা তেহারি খেতে ইচ্ছা করলে?",
    bodyBn:
      "Guilt niye diet chharben na. Half plate tehari ba morog polao order kore shathe 1 cup tok doi ar shosha nin — taste-o 100% paben, porer din sokale heavy ba bloated lagbe na.",
    swapHighlight: "Smart Split: Half Tehari + Tok Doi + Shosha",
    kcalImpactLabel: "-260 kcal saved",
    iconKey: "moon",
    tone: "emerald",
  },
  {
    id: "dhaka-heat-hydration",
    tag: "Dhaka Heat Hydration",
    titleBn: "গরমে কোল্ড ড্রিংক্স নয় — ডাব বা লেবু-লবণ",
    bodyBn:
      "Traffic jam-e ghamle onek shomoy trishna-ke khida mone hoy. 1 bottle sugary soda (~210 kcal) bad diye 1 glass dab-er pani (50 kcal) ba chini-chara lebu-bit-lobon khele natural electrolyte paben.",
    swapHighlight: "Swap: Soft Drink -> Dab-er Pani / Lebu-Lobon",
    kcalImpactLabel: "-160 kcal / drink",
    iconKey: "sun",
    tone: "mint",
  },
  {
    id: "paratha-vs-ruti-morning",
    tag: "Morning Swap",
    titleBn: "সকালে পরোটার বদলে ২টা আটার রুটি + ২টা ডিম",
    bodyBn:
      "Hotel-er 2-ta porota + teler dal-bhaji sokal 9-tar agei ~710 kcal diye dey. Tar bodole 2-ta atta ruti + 2-ta shiddho dim khele 366 kcal-ei pet bhora thake ar dupurer sleepiness kome.",
    swapHighlight: "Swap: Hotel Paratha Nasta -> 2 Atta Ruti + 2 Eggs",
    kcalImpactLabel: "-340 kcal / morning",
    iconKey: "sunrise",
    tone: "terracotta",
  },
  {
    id: "evening-singara-trap",
    tag: "Bikel-er Adda",
    titleBn: "বিকালের সিঙ্গারা বনাম ছোলা-পেয়ারা স্মার্ট স্ন্যাক",
    bodyBn:
      "Office ba varsity-r bikel-e 2-ta singara mane prai 490 kcal ar deep-fried oil. Tar bodole 1-ta peyara + 1 bowl chola-shosha ba jhalmuri (chanachur kom) nile crunch-o thakbe, protein-o barbe.",
    swapHighlight: "Swap: 2 Singara -> Chola Salad + 1 Peyara",
    kcalImpactLabel: "-200 kcal + fiber",
    iconKey: "flame",
    tone: "turmeric",
  },
  {
    id: "post-gym-deshi-protein",
    tag: "Gym Recovery",
    titleBn: "জিমের পর দামি সাপ্লিমেন্ট ছাড়াই ৩৫ গ্রাম প্রোটিন",
    bodyBn:
      "Workout-er 1–2 ghontar moddhe 100g grilled chicken breast (31g protein) + 1-ta kola ba 2-ta shiddho dim khele muscle recovery super fast hoy — daily homemade meal box-ei target hit kora easy.",
    swapHighlight: "Post-Gym: 100g Grilled Chicken + 1 Kola",
    kcalImpactLabel: "+32g lean protein",
    iconKey: "dumbbell",
    tone: "emerald",
  },
] as const;

/**
 * Returns the current calendar date (`YYYY-MM-DD`) in `Asia/Dhaka` (UTC+6) so late-night
 * Dhaka meals align consistently between client `localStorage` and server `calorie_logs.logged_date`.
 *
 * @param referenceDate - Optional `Date` override for deterministic tests.
 * @returns ISO calendar date string `YYYY-MM-DD` in Dhaka local time.
 */
export function getDhakaDateString(referenceDate: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const formatted = formatter.format(referenceDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback to explicit UTC+6 math on minimal JS runtimes without ICU tzdata.
  }

  const dhakaMs = referenceDate.getTime() + 6 * 60 * 60 * 1000;
  return new Date(dhakaMs).toISOString().slice(0, 10);
}

/**
 * Performs fast, forgiving client-side filtering over the Deshi food dataset.
 * Matches across English names, Bangla script (`nameBn`), and Banglish aliases
 * (`bhat`, `singara`, `cha`, `dim`, `oats`, etc.) with multi-token support.
 *
 * @param foods - Full Deshi food list.
 * @param query - Raw user search string.
 * @param category - Active category filter or `"all"`.
 * @returns Matching `DeshiFoodItem` list sorted by relevance (exact/prefix matches first).
 */
export function filterDeshiFoods(
  foods: readonly DeshiFoodItem[],
  query: string,
  category: DeshiFoodCategory | "all"
): DeshiFoodItem[] {
  const categoryFiltered =
    category === "all"
      ? [...foods]
      : foods.filter((item) => item.category === category);

  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) {
    return categoryFiltered;
  }

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

  const scored: Array<{ item: DeshiFoodItem; score: number }> = [];

  for (const item of categoryFiltered) {
    const nameEn = item.nameEn.toLowerCase();
    const nameBn = item.nameBn.toLowerCase();
    const id = item.id.toLowerCase();
    const aliases = item.aliases.map((alias) => alias.toLowerCase());
    const haystack = `${id} ${nameEn} ${nameBn} ${aliases.join(" ")}`;

    const matchesAllTokens = tokens.every((token) => haystack.includes(token));
    if (!matchesAllTokens) {
      continue;
    }

    // Rank exact alias / slug / prefix hits above loose substring matches so typing
    // `bhat`, `dim`, `singara`, or `cha` surfaces the canonical Dhaka item immediately at #1.
    let score = 10;
    if (aliases.some((alias) => alias === normalizedQuery) || id === normalizedQuery) {
      score = 100;
    } else if (
      nameEn.startsWith(normalizedQuery) ||
      nameBn.startsWith(normalizedQuery) ||
      aliases.some((alias) => alias.startsWith(normalizedQuery))
    ) {
      score = 75;
    } else if (nameEn.includes(normalizedQuery) || nameBn.includes(normalizedQuery)) {
      score = 50;
    }

    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.nameEn.localeCompare(b.item.nameEn));
  return scored.map((entry) => entry.item);
}

/**
 * Scales a food item's macros cleanly by a serving multiplier (`0.5`, `1`, `2`, etc.),
 * rounding kcal to whole integers and gram macros to 1 decimal place to match Postgres
 * `calorie_logs` column types (`INT` / `NUMERIC(5,1)`).
 *
 * @param food - Base 1x `DeshiFoodItem`.
 * @param servings - Serving multiplier (`> 0`).
 * @returns Scaled calories, protein, carbs, and fat.
 */
export function scaleFoodMacros(
  food: Pick<DeshiFoodItem, "kcal" | "proteinG" | "carbsG" | "fatG">,
  servings: number
): {
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
} {
  const safeServings = Number.isFinite(servings) && servings > 0 ? servings : 1;
  return {
    caloriesKcal: Math.max(0, Math.round(food.kcal * safeServings)),
    proteinG: Math.max(0, Math.round(food.proteinG * safeServings * 10) / 10),
    carbsG: Math.max(0, Math.round(food.carbsG * safeServings * 10) / 10),
    fatG: Math.max(0, Math.round(food.fatG * safeServings * 10) / 10),
  };
}

/**
 * Deterministically picks one daily Dhaka insight card based on the `Asia/Dhaka`
 * calendar date (`YYYY-MM-DD`) so SSR and CSR never hydrate-mismatch.
 */
export function getDailyInsight(
  dateStr: string = getDhakaDateString()
): CalorieHealthInsight {
  let hash = 0;
  for (let i = 0; i < dateStr.length; i += 1) {
    hash = (hash * 31 + dateStr.charCodeAt(i)) >>> 0;
  }
  return HEALTH_INSIGHTS[hash % HEALTH_INSIGHTS.length] ?? HEALTH_INSIGHTS[0];
}
