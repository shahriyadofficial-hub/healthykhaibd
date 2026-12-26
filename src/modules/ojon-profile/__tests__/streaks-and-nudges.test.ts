/**
 * Unit tests for `streaks.ts` and `nudges.ts` (`T-30`), including weekly gym freeze,
 * 7-day `+50` Aura milestones, and strict zero-body-shaming vocabulary verification.
 */
import { describe, expect, it } from "vitest";

import { buildNudges } from "@/modules/calories/nudges";
import {
  applyStreakCheckIn,
  createEmptyStreaksState,
  getTopActiveStreak,
} from "@/modules/ojon-profile/streaks";

const BANNED_BODY_SHAMING_WORDS = [
  "fat",
  "ugly",
  "moti",
  "mota",
  "chubby",
  "obese",
  "skinny",
  "gross",
  "disgusting",
  "shame",
  "loser",
] as const;

describe("Ojon Streaks & Brutal-but-Kind Habit Nudges", () => {
  it("increments daily streaks, stays idempotent same-day, and awards +50 milestone aura on day 7", () => {
    let state = createEmptyStreaksState();
    for (let day = 1; day <= 7; day += 1) {
      const date = `2026-12-0${day}`;
      const res = applyStreakCheckIn(state, "plate_drop", date);
      expect(res.incremented).toBe(true);
      expect(res.auraEarned).toBe(day === 7 ? 60 : 10);
      state = res.nextState;
    }

    expect(state.items.plate_drop.current).toBe(7);
    expect(state.auraPoints).toBe(120); // 7 * 10 + 50 milestone

    // Same-day repeat is idempotent
    const sameDay = applyStreakCheckIn(state, "plate_drop", "2026-12-07");
    expect(sameDay.incremented).toBe(false);
    expect(sameDay.auraEarned).toBe(0);
    expect(getTopActiveStreak(state, "2026-12-08")).toBe(7);
  });

  it("allows 1 rest-day freeze per ISO week on gym_receipt and resets on a 2nd missed day that week", () => {
    let state = createEmptyStreaksState();
    // Monday Dec 7 -> Wednesday Dec 9 (skipped Tuesday Dec 8 -> consumes weekly freeze!)
    state = applyStreakCheckIn(state, "gym_receipt", "2026-12-07").nextState;
    const wed = applyStreakCheckIn(state, "gym_receipt", "2026-12-09");
    expect(wed.nextState.items.gym_receipt.current).toBe(2);

    // Skipping Thursday Dec 10 in the SAME ISO week -> Friday Dec 11 resets to 1
    const fri = applyStreakCheckIn(wed.nextState, "gym_receipt", "2026-12-11");
    expect(fri.nextState.items.gym_receipt.current).toBe(1);
  });

  it("generates brutal, helpful, and hype nudges with zero banned body-shaming words", () => {
    let state = createEmptyStreaksState();
    state = applyStreakCheckIn(state, "plate_drop", "2026-12-16").nextState;
    state = applyStreakCheckIn(state, "plate_drop", "2026-12-17").nextState;

    const scenarios = [
      buildNudges({
        dateDhaka: "2026-12-18",
        hourDhaka: 21,
        streaks: state,
        todayTotals: { kcal: 0, proteinG: 0 },
        targets: { kcalTarget: 1750, proteinTargetG: 120 },
        profile: { weightKg: 70, goal: "fat_loss", areaSlug: "dhanmondi" },
      }),
      buildNudges({
        dateDhaka: "2026-12-18",
        hourDhaka: 19,
        streaks: state,
        todayTotals: { kcal: 1500, proteinG: 115 },
        targets: { kcalTarget: 1750, proteinTargetG: 120 },
        profile: { weightKg: 70, goal: "muscle_gain", areaSlug: "mirpur-10" },
      }),
    ];

    for (const list of scenarios) {
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(6);
      for (const item of list) {
        const text = `${item.title} ${item.body}`.toLowerCase();
        for (const banned of BANNED_BODY_SHAMING_WORDS) {
          expect(text).not.toMatch(new RegExp(`\\b${banned}\\b`, "i"));
        }
      }
    }
  });

  it("never shows '7 din hoye geche' to brand-new visitors with no logged scale check", () => {
    const emptyState = createEmptyStreaksState();
    const nudges = buildNudges({
      dateDhaka: "2026-12-26",
      hourDhaka: 10,
      streaks: emptyState,
      todayTotals: { kcal: 0, proteinG: 0 },
      targets: { kcalTarget: 1750, proteinTargetG: 120 },
      profile: { weightKg: 68, goal: "fat_loss", areaSlug: "all" },
    });
    expect(nudges.some((n) => n.id === "weekly-scale-check")).toBe(false);
    expect(nudges.some((n) => /7 din hoye geche/i.test(n.body))).toBe(false);
  });
});
