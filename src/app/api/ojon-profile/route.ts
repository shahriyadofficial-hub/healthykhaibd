/**
 * `/api/ojon-profile` — Authenticated Ojon Weight & Habit Profile CRUD (`GET`, `PUT`, `POST`).
 * Syncs signed-in users' weight, goal, macro targets, 5-habit answers, and 0-100 Ojon Score
 * against `public.ojon_profiles` while enforcing session-only ownership (zero IDOR),
 * Zod validation aligned with Postgres CHECK constraints (`001_initial_schema.sql`),
 * sliding-window rate limiting, and fail-closed production guards.
 *
 * Implements docs/02-PRD.md (Story 1.2), docs/03-TRD.md (§4), and AGENTS.md (§4.2–§4.3).
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  RATE_LIMIT_PRESETS,
  checkRateLimit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database, Json, OjonGoalType } from "@/lib/supabase/types";
import { getSessionUser } from "@/modules/auth/session";
import {
  CHA_CUPS_VALUES,
  PUSHUPS_VALUES,
  SCREEN_TIME_VALUES,
  SLEEP_HOURS_VALUES,
  WATER_GLASSES_VALUES,
  calculateOjonScore,
  isCompleteHabitAnswers,
} from "@/modules/ojon-profile/score";

type OjonProfileRow = Database["public"]["Tables"]["ojon_profiles"]["Row"];

export interface OjonProfileDTO {
  readonly weight_kg: number | null;
  readonly height_cm: number | null;
  readonly goal_type: OjonGoalType | null;
  readonly daily_calorie_target: number | null;
  readonly daily_protein_g: number | null;
  readonly habits_json: Json;
  readonly ojon_score: number | null;
  readonly updated_at: string;
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

const habitsJsonSchema = z
  .object({
    screenTime: z.enum(SCREEN_TIME_VALUES).optional(),
    pushups: z.enum(PUSHUPS_VALUES).optional(),
    chaCups: z.enum(CHA_CUPS_VALUES).optional(),
    sleepHours: z.enum(SLEEP_HOURS_VALUES).optional(),
    waterGlasses: z.enum(WATER_GLASSES_VALUES).optional(),
    areaSlug: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-z0-9-]+$/, "Invalid area slug.")
      .optional(),
  })
  .strict();

// Ranges mirror `public.ojon_profiles` CHECK constraints in `001_initial_schema.sql`.
const upsertOjonProfileSchema = z.object({
  weight_kg: z
    .number()
    .finite()
    .min(30, "Weight must be at least 30 kg.")
    .max(200, "Weight cannot exceed 200 kg.")
    .nullable()
    .optional(),
  height_cm: z
    .number()
    .finite()
    .min(100, "Height must be at least 100 cm.")
    .max(230, "Height cannot exceed 230 cm.")
    .nullable()
    .optional(),
  goal_type: z
    .enum(["fat_loss", "muscle_gain", "budget_clean", "everyday_fit"])
    .nullable()
    .optional(),
  daily_calorie_target: z
    .number()
    .int("Daily calorie target must be a whole number.")
    .min(1000, "Daily calorie target must be at least 1000 kcal.")
    .max(5500, "Daily calorie target cannot exceed 5500 kcal.")
    .nullable()
    .optional(),
  daily_protein_g: z
    .number()
    .int("Daily protein target must be a whole number.")
    .min(30, "Daily protein target must be at least 30g.")
    .max(300, "Daily protein target cannot exceed 300g.")
    .nullable()
    .optional(),
  habits_json: habitsJsonSchema.optional(),
  ojon_score: z
    .number()
    .int("Ojon score must be an integer.")
    .min(0, "Ojon score must be between 0 and 100.")
    .max(100, "Ojon score must be between 0 and 100.")
    .nullable()
    .optional(),
});

const globalForOfflineOjonProfiles = globalThis as typeof globalThis & {
  __hkOfflineOjonProfiles?: Map<string, OjonProfileRow>;
};

function getOfflineOjonProfileStore(): Map<string, OjonProfileRow> {
  if (!globalForOfflineOjonProfiles.__hkOfflineOjonProfiles) {
    globalForOfflineOjonProfiles.__hkOfflineOjonProfiles = new Map<
      string,
      OjonProfileRow
    >();
  }
  return globalForOfflineOjonProfiles.__hkOfflineOjonProfiles;
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function toOjonProfileDTO(row: OjonProfileRow): OjonProfileDTO {
  return {
    weight_kg: row.weight_kg !== null ? Number(row.weight_kg) : null,
    height_cm: row.height_cm !== null ? Number(row.height_cm) : null,
    goal_type: row.goal_type,
    daily_calorie_target: row.daily_calorie_target,
    daily_protein_g: row.daily_protein_g,
    habits_json: row.habits_json,
    ojon_score: row.ojon_score,
    updated_at: row.updated_at,
  };
}

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Sign in with WhatsApp to sync your Ojon profile across devices.",
      },
    },
    { status: 401, headers: NO_STORE_HEADERS }
  );
}

function serviceUnavailableResponse(): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Ojon profile storage is temporarily unavailable.",
      },
    },
    { status: 503, headers: NO_STORE_HEADERS }
  );
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * `GET /api/ojon-profile`
 * Fetches the authenticated user's own `ojon_profiles` record (`null` when not yet saved).
 */
export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (!user) {
    return unauthorizedResponse();
  }

  // Fail closed on Vercel production if Supabase credentials are missing.
  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      return serviceUnavailableResponse();
    }

    const offlineRow = getOfflineOjonProfileStore().get(user.id) ?? null;
    return NextResponse.json(
      {
        ok: true,
        data: {
          profile: offlineRow ? toOjonProfileDTO(offlineRow) : null,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("ojon_profiles")
      .select(
        "user_id, weight_kg, height_cm, goal_type, daily_calorie_target, daily_protein_g, habits_json, ojon_score, updated_at"
      )
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      console.error("[api/ojon-profile][GET] Supabase query failed:", error.message);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Could not load your Ojon profile right now.",
          },
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          profile: data ? toOjonProfileDTO(data) : null,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected database error";
    console.error("[api/ojon-profile][GET] Unexpected failure:", message);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not load your Ojon profile right now.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

/**
 * Shared handler for `PUT` and `POST /api/ojon-profile`.
 * Upserts the caller's `ojon_profiles` row strictly scoped to `session.user.id` (zero IDOR).
 */
async function handleUpsert(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (!user) {
    return unauthorizedResponse();
  }

  const rateLimit = await checkRateLimit(RATE_LIMIT_PRESETS.ojonProfileSave, user.id);
  const rlHeaders = rateLimitHeaders(rateLimit);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many profile updates in a short time. Please try again shortly.",
        },
      },
      { status: 429, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }

  const parsed = upsertOjonProfileSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid Ojon profile payload.",
        },
      },
      { status: 400, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }

  const input = parsed.data;

  // Offline dev/CI parity guard: fail closed on Vercel production if DB env vars are missing.
  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      return serviceUnavailableResponse();
    }

    const store = getOfflineOjonProfileStore();
    const existing = store.get(user.id);

    const nextHabits: Json =
      input.habits_json !== undefined
        ? (input.habits_json as Json)
        : (existing?.habits_json ?? {});

    const nextWeightKg =
      input.weight_kg !== undefined
        ? input.weight_kg === null
          ? null
          : roundOneDecimal(input.weight_kg)
        : (existing?.weight_kg ?? null);

    const nextGoalType =
      input.goal_type !== undefined ? input.goal_type : (existing?.goal_type ?? null);

    let nextOjonScore =
      input.ojon_score !== undefined ? input.ojon_score : (existing?.ojon_score ?? null);

    if (
      input.ojon_score === undefined &&
      input.habits_json &&
      isCompleteHabitAnswers(input.habits_json)
    ) {
      nextOjonScore = calculateOjonScore(input.habits_json, {
        weightKg: nextWeightKg,
        goal: nextGoalType,
      }).score;
    }

    const row: OjonProfileRow = {
      user_id: user.id,
      weight_kg: nextWeightKg,
      height_cm:
        input.height_cm !== undefined
          ? input.height_cm === null
            ? null
            : roundOneDecimal(input.height_cm)
          : (existing?.height_cm ?? null),
      goal_type: nextGoalType,
      daily_calorie_target:
        input.daily_calorie_target !== undefined
          ? input.daily_calorie_target
          : (existing?.daily_calorie_target ?? null),
      daily_protein_g:
        input.daily_protein_g !== undefined
          ? input.daily_protein_g
          : (existing?.daily_protein_g ?? null),
      habits_json: nextHabits,
      ojon_score: nextOjonScore,
      updated_at: new Date().toISOString(),
    };

    store.set(user.id, row);

    return NextResponse.json(
      {
        ok: true,
        data: {
          profile: toOjonProfileDTO(row),
        },
      },
      { status: 200, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: existing, error: readError } = await supabase
      .from("ojon_profiles")
      .select(
        "user_id, weight_kg, height_cm, goal_type, daily_calorie_target, daily_protein_g, habits_json, ojon_score, updated_at"
      )
      .eq("user_id", user.id)
      .maybeSingle();

    if (readError) {
      console.error("[api/ojon-profile][UPSERT] Pre-read failed:", readError.message);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Could not save your Ojon profile right now.",
          },
        },
        { status: 500, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
      );
    }

    const nextHabits: Json =
      input.habits_json !== undefined
        ? (input.habits_json as Json)
        : (existing?.habits_json ?? {});

    const nextWeightKg =
      input.weight_kg !== undefined
        ? input.weight_kg === null
          ? null
          : roundOneDecimal(input.weight_kg)
        : (existing?.weight_kg ?? null);

    const nextGoalType =
      input.goal_type !== undefined ? input.goal_type : (existing?.goal_type ?? null);

    let nextOjonScore =
      input.ojon_score !== undefined ? input.ojon_score : (existing?.ojon_score ?? null);

    if (
      input.ojon_score === undefined &&
      input.habits_json &&
      isCompleteHabitAnswers(input.habits_json)
    ) {
      nextOjonScore = calculateOjonScore(input.habits_json, {
        weightKg: nextWeightKg,
        goal: nextGoalType,
      }).score;
    }

    const upsertRow: Database["public"]["Tables"]["ojon_profiles"]["Insert"] = {
      // Always derive ownership from the verified session UUID so client-supplied IDs are ignored.
      user_id: user.id,
      weight_kg: nextWeightKg,
      height_cm:
        input.height_cm !== undefined
          ? input.height_cm === null
            ? null
            : roundOneDecimal(input.height_cm)
          : (existing?.height_cm ?? null),
      goal_type: nextGoalType,
      daily_calorie_target:
        input.daily_calorie_target !== undefined
          ? input.daily_calorie_target
          : (existing?.daily_calorie_target ?? null),
      daily_protein_g:
        input.daily_protein_g !== undefined
          ? input.daily_protein_g
          : (existing?.daily_protein_g ?? null),
      habits_json: nextHabits,
      ojon_score: nextOjonScore,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("ojon_profiles")
      .upsert(upsertRow, { onConflict: "user_id" })
      .select(
        "user_id, weight_kg, height_cm, goal_type, daily_calorie_target, daily_protein_g, habits_json, ojon_score, updated_at"
      )
      .single();

    if (error || !data) {
      console.error("[api/ojon-profile][UPSERT] Supabase upsert failed:", error?.message);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Could not save your Ojon profile right now.",
          },
        },
        { status: 500, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          profile: toOjonProfileDTO(data),
        },
      },
      { status: 200, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected database error";
    console.error("[api/ojon-profile][UPSERT] Unexpected failure:", message);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not save your Ojon profile right now.",
        },
      },
      { status: 500, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }
}

/**
 * `PUT /api/ojon-profile` — Idempotent upsert of the signed-in user's Ojon profile.
 */
export async function PUT(request: Request): Promise<NextResponse> {
  return handleUpsert(request);
}

/**
 * `POST /api/ojon-profile` — Upsert alias for clients using POST semantics.
 */
export async function POST(request: Request): Promise<NextResponse> {
  return handleUpsert(request);
}
