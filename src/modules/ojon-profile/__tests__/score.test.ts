/**
 * Vitest unit & API security tests for T-20: Ojon Habit Score, Dhaka Archetypes,
 * and `/api/ojon-profile` CRUD + owner isolation.
 *
 * Verifies:
 * 1. Exact 0-100 score bounds across minimum, maximum, and mixed habit answers.
 * 2. Contiguous archetype boundary mapping across all 6 Dhaka archetypes.
 * 3. Determinism and zero body-shaming (`weightKg` never penalizes score).
 * 4. `/api/ojon-profile` returns `401` with `Cache-Control: no-store` for guests.
 * 5. Authenticated `PUT`/`POST` upsert + `GET` read + cross-user IDOR isolation.
 * 6. Zod validation aligned with Postgres CHECK constraints + fail-closed `503` on Vercel prod.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetInMemoryRateLimiter } from "@/lib/rate-limit";
import type { PublicUserDTO } from "@/lib/supabase/types";

const userA: PublicUserDTO = {
  id: "11111111-1111-4111-8111-111111111111",
  display_name: "Tanvir Mirpur",
  area_slug: "mirpur-10",
  role: "user",
};

const userB: PublicUserDTO = {
  id: "22222222-2222-4222-8222-222222222222",
  display_name: "Sadia Dhanmondi",
  area_slug: "dhanmondi",
  role: "user",
};

const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();

vi.mock("server-only", () => ({}));

vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
}));

import {
  GET as getOjonProfileRoute,
  POST as postOjonProfileRoute,
  PUT as putOjonProfileRoute,
} from "@/app/api/ojon-profile/route";
import {
  HABIT_QUESTIONS,
  OJON_ARCHETYPES,
  calculateOjonScore,
  getArchetypeForScore,
  isCompleteHabitAnswers,
  type HabitAnswers,
} from "../score";

function clearOfflineOjonStore(): void {
  const g = globalThis as typeof globalThis & {
    __hkOfflineOjonProfiles?: Map<string, unknown>;
  };
  g.__hkOfflineOjonProfiles?.clear();
}

const MAX_HABITS: HabitAnswers = {
  screenTime: "under_3",
  pushups: "30_plus",
  chaCups: "0_to_1",
  sleepHours: "7_to_8",
  waterGlasses: "8_plus",
};

const MIN_HABITS: HabitAnswers = {
  screenTime: "8_plus",
  pushups: "0_to_5",
  chaCups: "6_plus",
  sleepHours: "under_6",
  waterGlasses: "under_3",
};

const MID_HABITS: HabitAnswers = {
  screenTime: "3_to_5",
  pushups: "16_to_30",
  chaCups: "2_to_3",
  sleepHours: "6_to_7",
  waterGlasses: "5_to_7",
};

describe("Ojon Habit Scoring & Archetypes", () => {
  it("computes bounded 0-100 scores across minimum, maximum, and mixed habit answers", () => {
    expect(HABIT_QUESTIONS).toHaveLength(5);

    const minResult = calculateOjonScore(MIN_HABITS);
    expect(minResult.score).toBe(0);
    expect(minResult.breakdown).toHaveLength(5);
    expect(minResult.archetype).toBe("Midnight Biryani Scholar");

    const maxResult = calculateOjonScore(MAX_HABITS);
    expect(maxResult.score).toBe(100);
    expect(maxResult.breakdown).toHaveLength(5);
    expect(maxResult.archetype).toBe("Gulshan Gym Regular");

    const midResult = calculateOjonScore(MID_HABITS);
    expect(midResult.score).toBeGreaterThanOrEqual(0);
    expect(midResult.score).toBeLessThanOrEqual(100);
    expect(midResult.score).toBe(70);
    expect(midResult.archetype).toBe("Rickshaw Sprinter");
  });

  it("maps every archetype boundary contiguously from 0 to 100 without gaps", () => {
    expect(OJON_ARCHETYPES).toHaveLength(6);

    const boundaryExpectations: Array<[number, string]> = [
      [0, "Midnight Biryani Scholar"],
      [29, "Midnight Biryani Scholar"],
      [30, "Hostel Hustler"],
      [49, "Hostel Hustler"],
      [50, "Cha-Break Philosopher"],
      [64, "Cha-Break Philosopher"],
      [65, "Rickshaw Sprinter"],
      [79, "Rickshaw Sprinter"],
      [80, "Balanced Dhanmondi Soul"],
      [91, "Balanced Dhanmondi Soul"],
      [92, "Gulshan Gym Regular"],
      [100, "Gulshan Gym Regular"],
    ];

    for (const [score, expectedName] of boundaryExpectations) {
      expect(getArchetypeForScore(score).name).toBe(expectedName);
    }

    // Out-of-range inputs clamp safely into [0, 100].
    expect(getArchetypeForScore(-10).name).toBe("Midnight Biryani Scholar");
    expect(getArchetypeForScore(150).name).toBe("Gulshan Gym Regular");
    expect(getArchetypeForScore(Number.NaN).name).toBe("Cha-Break Philosopher");
  });

  it("is strictly deterministic and never penalizes score by body weight", () => {
    const first = calculateOjonScore(MID_HABITS, { weightKg: 45, goal: "fat_loss" });
    const second = calculateOjonScore(MID_HABITS, { weightKg: 118, goal: "fat_loss" });

    expect(first.score).toBe(second.score);
    expect(first.archetypeId).toBe(second.archetypeId);
    expect(first.breakdown).toEqual(second.breakdown);

    expect(isCompleteHabitAnswers(MID_HABITS)).toBe(true);
    expect(isCompleteHabitAnswers({ screenTime: "under_3" })).toBe(false);
    expect(isCompleteHabitAnswers(null)).toBe(false);
  });
});

describe("/api/ojon-profile Security & Persistence", () => {
  const originalSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.VERCEL;
    clearOfflineOjonStore();
    resetInMemoryRateLimiter();
    getSessionUserMock.mockReset();
  });

  afterEach(() => {
    if (originalSupabaseUrl !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    }
    if (originalServiceKey !== undefined) {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;
    } else {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    }
    if (originalVercel !== undefined) {
      process.env.VERCEL = originalVercel;
    } else {
      delete process.env.VERCEL;
    }
  });

  it("returns 401 UNAUTHORIZED with Cache-Control: no-store for guests on GET, PUT, and POST", async () => {
    getSessionUserMock.mockResolvedValue(null);

    const getRes = await getOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile")
    );
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("cache-control")).toBe("no-store");

    const putRes = await putOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weight_kg: 70, ojon_score: 70 }),
      })
    );
    expect(putRes.status).toBe(401);
    expect(putRes.headers.get("cache-control")).toBe("no-store");

    const postRes = await postOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weight_kg: 70, ojon_score: 70 }),
      })
    );
    expect(postRes.status).toBe(401);
    expect(postRes.headers.get("cache-control")).toBe("no-store");
  });

  it("allows authenticated upsert (PUT & POST) and owner-scoped read", async () => {
    getSessionUserMock.mockResolvedValue(userA);

    const putRes = await putOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weight_kg: 72.4,
          goal_type: "fat_loss",
          daily_calorie_target: 1850,
          daily_protein_g: 130,
          habits_json: MID_HABITS,
        }),
      })
    );

    expect(putRes.status).toBe(200);
    expect(putRes.headers.get("cache-control")).toBe("no-store");
    const putJson = (await putRes.json()) as {
      ok: boolean;
      data: {
        profile: {
          weight_kg: number;
          goal_type: string;
          daily_calorie_target: number;
          daily_protein_g: number;
          ojon_score: number;
        };
      };
    };
    expect(putJson.ok).toBe(true);
    expect(putJson.data.profile.weight_kg).toBe(72.4);
    expect(putJson.data.profile.goal_type).toBe("fat_loss");
    // Server auto-computes canonical 70 score when all 5 habits are provided and score omitted.
    expect(putJson.data.profile.ojon_score).toBe(70);

    const getRes = await getOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile")
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      ok: boolean;
      data: { profile: { ojon_score: number; daily_protein_g: number } | null };
    };
    expect(getJson.ok).toBe(true);
    expect(getJson.data.profile?.ojon_score).toBe(70);
    expect(getJson.data.profile?.daily_protein_g).toBe(130);

    // Partial POST update preserves previously saved habits_json and weight_kg.
    const postRes = await postOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ojon_score: 84,
        }),
      })
    );
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as {
      data: { profile: { weight_kg: number; ojon_score: number } };
    };
    expect(postJson.data.profile.weight_kg).toBe(72.4);
    expect(postJson.data.profile.ojon_score).toBe(84);
  });

  it("enforces zero-IDOR isolation between User A and User B", async () => {
    // User A saves their profile.
    getSessionUserMock.mockResolvedValue(userA);
    const saveARes = await putOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weight_kg: 75,
          goal_type: "muscle_gain",
          habits_json: MAX_HABITS,
          ojon_score: 100,
        }),
      })
    );
    expect(saveARes.status).toBe(200);

    // Switch session to User B; User B must see null (never User A's profile).
    getSessionUserMock.mockResolvedValue(userB);
    const getBRes = await getOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile")
    );
    expect(getBRes.status).toBe(200);
    const getBJson = (await getBRes.json()) as {
      data: { profile: unknown };
    };
    expect(getBJson.data.profile).toBeNull();

    // Even if User B attempts to spoof `user_id: userA.id`, server scopes strictly to User B.
    const spoofRes = await putOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userA.id,
          weight_kg: 54,
          ojon_score: 40,
        }),
      })
    );
    expect(spoofRes.status).toBe(200);

    // Verify User A's record remains completely untouched.
    getSessionUserMock.mockResolvedValue(userA);
    const verifyARes = await getOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile")
    );
    const verifyAJson = (await verifyARes.json()) as {
      data: { profile: { weight_kg: number; ojon_score: number } };
    };
    expect(verifyAJson.data.profile.weight_kg).toBe(75);
    expect(verifyAJson.data.profile.ojon_score).toBe(100);
  });

  it("rejects out-of-range DB constraints with 400 and fails closed (503) on Vercel prod", async () => {
    getSessionUserMock.mockResolvedValue(userA);

    const invalidWeight = await putOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weight_kg: 15 }),
      })
    );
    expect(invalidWeight.status).toBe(400);

    const invalidScore = await putOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ojon_score: 105 }),
      })
    );
    expect(invalidScore.status).toBe(400);

    const invalidHabits = await putOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ habits_json: { screenTime: "invalid_tier" } }),
      })
    );
    expect(invalidHabits.status).toBe(400);

    process.env.VERCEL = "1";
    const prodRes = await getOjonProfileRoute(
      new Request("http://localhost:3000/api/ojon-profile")
    );
    expect(prodRes.status).toBe(503);
  });
});
