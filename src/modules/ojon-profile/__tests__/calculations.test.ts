/**
 * Vitest unit tests for Ojon weight-zone micro-reactions, 38-130 kg clamping,
 * goal alias normalization, and deterministic Mifflin-St Jeor macro targets.
 */
import { describe, expect, it } from "vitest";

import {
  DEFAULT_AREA_SLUG,
  DEFAULT_WEIGHT_KG,
  DHAKA_AREAS,
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
  OJON_GOALS,
  calculateOjonTargets,
  clampWeightKg,
  getWeightZone,
  normalizeAreaSlug,
  normalizeOjonGoal,
  toMacroRingProps,
} from "../calculations";

describe("clampWeightKg", () => {
  it("clamps below 38 kg up to 38 kg and above 130 kg down to 130 kg", () => {
    expect(clampWeightKg(20)).toBe(MIN_WEIGHT_KG);
    expect(clampWeightKg(37.9)).toBe(MIN_WEIGHT_KG);
    expect(clampWeightKg(130.4)).toBe(MAX_WEIGHT_KG);
    expect(clampWeightKg(220)).toBe(MAX_WEIGHT_KG);
  });

  it("rounds fractional weights and falls back to 68 kg on non-finite inputs", () => {
    expect(clampWeightKg(68.4)).toBe(68);
    expect(clampWeightKg(68.6)).toBe(69);
    expect(clampWeightKg(Number.NaN)).toBe(DEFAULT_WEIGHT_KG);
    expect(clampWeightKg(Number.POSITIVE_INFINITY)).toBe(DEFAULT_WEIGHT_KG);
  });
});

describe("getWeightZone (all 6 Banglish zones)", () => {
  it("maps every weight boundary cleanly with zero gaps or overlaps", () => {
    const under50Low = getWeightZone(38);
    const under50High = getWeightZone(49);
    expect(under50Low.id).toBe("under_50");
    expect(under50High.id).toBe("under_50");
    expect(under50High.reaction).toBe(
      "Featherweight mode! Clean bulking + high-protein deshi meal lagbe naki?"
    );

    expect(getWeightZone(50).id).toBe("50_to_62");
    expect(getWeightZone(62).id).toBe("50_to_62");
    expect(getWeightZone(62).reaction).toBe(
      "Solid base! Lean muscle rakhben naki everyday clean eating?"
    );

    expect(getWeightZone(63).id).toBe("63_to_75");
    expect(getWeightZone(75).id).toBe("63_to_75");
    expect(getWeightZone(75).reaction).toBe(
      "Dhaka classic zone. Clean protein ar balanced portion rakhlei game change!"
    );

    expect(getWeightZone(76).id).toBe("76_to_88");
    expect(getWeightZone(88).id).toBe("76_to_88");
    expect(getWeightZone(88).reaction).toBe(
      "Power build! Fat cut korben naki strength er jonno clean fuel?"
    );

    expect(getWeightZone(89).id).toBe("89_to_105");
    expect(getWeightZone(105).id).toBe("89_to_105");
    expect(getWeightZone(105).reaction).toBe(
      "Respect for starting today. Ekta tasty low-oil demo meal diyei shuru hok!"
    );

    expect(getWeightZone(106).id).toBe("105_plus");
    expect(getWeightZone(130).id).toBe("105_plus");
    expect(getWeightZone(130).reaction).toBe(
      "Big goals start with one clean lunch. Amra apnar nearest kitchen khuje dichi."
    );
  });
});

describe("goal & area normalization", () => {
  it("normalizes canonical goals and shorthand aliases (cut, maintain, gain)", () => {
    expect(normalizeOjonGoal("cut")).toBe("fat_loss");
    expect(normalizeOjonGoal("fat_loss")).toBe("fat_loss");
    expect(normalizeOjonGoal("gain")).toBe("muscle_gain");
    expect(normalizeOjonGoal("muscle_gain")).toBe("muscle_gain");
    expect(normalizeOjonGoal("maintain")).toBe("everyday_fit");
    expect(normalizeOjonGoal("everyday_fit")).toBe("everyday_fit");
    expect(normalizeOjonGoal("budget_clean")).toBe("budget_clean");
    expect(normalizeOjonGoal("unknown_goal")).toBe("fat_loss");
  });

  it("validates all 29 Dhaka & Bangladesh areas and falls back to 'all' for unknown slugs", () => {
    expect(DHAKA_AREAS).toHaveLength(29);
    expect(normalizeAreaSlug("mirpur-10")).toBe("mirpur-10");
    expect(normalizeAreaSlug("dhanmondi")).toBe("dhanmondi");
    expect(normalizeAreaSlug("not-a-dhaka-area")).toBe(DEFAULT_AREA_SLUG);
    expect(normalizeAreaSlug(undefined)).toBe(DEFAULT_AREA_SLUG);
  });
});

describe("calculateOjonTargets & toMacroRingProps", () => {
  it("produces deterministic macro targets across all canonical goals", () => {
    const results = OJON_GOALS.map((goal) =>
      calculateOjonTargets({
        weightKg: 72,
        goal: goal.id,
        areaSlug: "mirpur-10",
      })
    );

    const byGoal = Object.fromEntries(results.map((item) => [item.goal, item]));

    expect(byGoal.fat_loss.kcalTarget).toBeLessThan(byGoal.everyday_fit.kcalTarget);
    expect(byGoal.everyday_fit.kcalTarget).toBeLessThan(byGoal.muscle_gain.kcalTarget);
    expect(byGoal.muscle_gain.proteinTargetG).toBeGreaterThan(byGoal.fat_loss.proteinTargetG);
    expect(byGoal.budget_clean.budgetTier).toBe("under_150");
    expect(byGoal.fat_loss.area?.nameEn).toBe("Mirpur 10");
  });

  it("clamps out-of-range weights before computing macros and matches goal aliases", () => {
    const clampedLow = calculateOjonTargets({ weightKg: 10, goal: "cut" });
    const exactLow = calculateOjonTargets({ weightKg: 38, goal: "fat_loss" });
    expect(clampedLow).toEqual(exactLow);

    const clampedHigh = calculateOjonTargets({ weightKg: 250, goal: "gain" });
    const exactHigh = calculateOjonTargets({ weightKg: 130, goal: "muscle_gain" });
    expect(clampedHigh).toEqual(exactHigh);

    const maintain = calculateOjonTargets({ weightKg: 70, goal: "maintain" });
    const everyday = calculateOjonTargets({ weightKg: 70, goal: "everyday_fit" });
    expect(maintain).toEqual(everyday);

    expect(exactLow.lowWeightCaution).toBe(true);
    expect(exactLow.lowWeightWarning).toBeTruthy();
    expect(exactLow.kcalTarget).toBeGreaterThanOrEqual(1500);
  });

  it("adapts targets into MacroRing props for both 0-logged and 1-meal preview modes", () => {
    const targets = calculateOjonTargets({
      weightKg: 68,
      goal: "fat_loss",
      areaSlug: "dhanmondi",
    });

    const zeroLogged = toMacroRingProps(targets);
    expect(zeroLogged.kcal).toBe(0);
    expect(zeroLogged.protein).toBe(0);
    expect(zeroLogged.kcalTarget).toBe(targets.kcalTarget);
    expect(zeroLogged.proteinTarget).toBe(targets.proteinTargetG);

    const preview = toMacroRingProps(targets, { previewOneMeal: true });
    expect(preview.kcal).toBe(targets.sampleMealKcal);
    expect(preview.protein).toBe(targets.sampleMealProteinG);
    expect(preview.subtitle).toContain("Dhanmondi");
  });

  it("uses personalized Mifflin-St Jeor × activity factor when heightCm, ageYears, and sex are provided", () => {
    const maleActive = calculateOjonTargets({
      weightKg: 75,
      goal: "muscle_gain",
      heightCm: 180,
      ageYears: 24,
      sex: "male",
      activityLevel: "active",
    });
    const femaleSedentary = calculateOjonTargets({
      weightKg: 75,
      goal: "muscle_gain",
      heightCm: 158,
      ageYears: 34,
      sex: "female",
      activityLevel: "sedentary",
    });

    expect(maleActive.bmrKcal).toBeGreaterThan(femaleSedentary.bmrKcal);
    expect(maleActive.tdeeKcal).toBeGreaterThan(femaleSedentary.tdeeKcal);
    expect(maleActive.kcalTarget).toBeGreaterThan(femaleSedentary.kcalTarget);
  });
});
