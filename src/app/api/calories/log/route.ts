/**
 * `/api/calories/log` — Authenticated Deshi calorie logging CRUD (`GET`, `POST`, `DELETE`).
 * Syncs signed-in users' daily meal logs against `public.calorie_logs` while enforcing
 * strict owner-only scoping (`user_id === session.id`, zero IDOR), Zod validation,
 * sliding-window rate limiting, and fail-closed production guards.
 * Implements docs/02-PRD.md (Story 5.4), docs/03-TRD.md (§4), docs/04-DATABASE-RLS.md (§3),
 * and AGENTS.md (§4.2–§4.3).
 */
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  RATE_LIMIT_PRESETS,
  checkRateLimit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { getSessionUser } from "@/modules/auth/session";
import { getDhakaDateString } from "@/modules/calories/insights-data";

type CalorieLogRow = Database["public"]["Tables"]["calorie_logs"]["Row"];

interface CalorieLogDTO {
  readonly id: string;
  readonly loggedDate: string;
  readonly foodId: string;
  readonly foodName: string;
  readonly servings: number;
  readonly caloriesKcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly createdAt: string;
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a `YYYY-MM-DD` string corresponds to a real calendar date
 * (rejecting e.g. `2027-02-30` or `2027-13-01`).
 */
function isValidCalendarDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, "Date must be a valid YYYY-MM-DD calendar date.");

const createCalorieLogSchema = z.object({
  foodId: z
    .string()
    .trim()
    .min(1, "Food ID is required.")
    .max(80, "Food ID is too long.")
    .regex(/^[a-zA-Z0-9_-]+$/, "Food ID contains invalid characters."),
  foodName: z
    .string()
    .trim()
    .min(1, "Food name is required.")
    .max(140, "Food name must be 140 characters or fewer."),
  servings: z
    .number()
    .finite()
    .min(0.25, "Servings must be at least 0.25.")
    .max(20, "Servings cannot exceed 20.")
    .default(1),
  caloriesKcal: z
    .number()
    .finite()
    .min(0, "Calories cannot be negative.")
    .max(10000, "Calories value is unrealistically high."),
  proteinG: z
    .number()
    .finite()
    .min(0, "Protein cannot be negative.")
    .max(500, "Protein value is unrealistically high."),
  carbsG: z
    .number()
    .finite()
    .min(0, "Carbs cannot be negative.")
    .max(1000, "Carbs value is unrealistically high."),
  fatG: z
    .number()
    .finite()
    .min(0, "Fat cannot be negative.")
    .max(500, "Fat value is unrealistically high."),
  loggedDate: calendarDateSchema.optional(),
});

const uuidParamSchema = z.string().uuid("Invalid calorie log ID.");

const globalForOfflineCalorieLogs = globalThis as typeof globalThis & {
  __hkOfflineCalorieLogs?: CalorieLogRow[];
};

function getOfflineCalorieLogsStore(): CalorieLogRow[] {
  if (!globalForOfflineCalorieLogs.__hkOfflineCalorieLogs) {
    globalForOfflineCalorieLogs.__hkOfflineCalorieLogs = [];
  }
  return globalForOfflineCalorieLogs.__hkOfflineCalorieLogs;
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Maps a raw `calorie_logs` Postgres row to the camelCase API DTO without exposing
 * internal ownership metadata beyond the caller's own session scope.
 */
function toCalorieLogDTO(row: CalorieLogRow): CalorieLogDTO {
  return {
    id: row.id,
    loggedDate: row.logged_date,
    foodId: row.food_id,
    foodName: row.food_name,
    servings: Number(row.servings),
    caloriesKcal: Math.round(Number(row.calories_kcal)),
    proteinG: Math.round(Number(row.protein_g) * 10) / 10,
    carbsG: Math.round(Number(row.carbs_g) * 10) / 10,
    fatG: Math.round(Number(row.fat_g) * 10) / 10,
    createdAt: row.created_at,
  };
}

function computeTotals(logs: readonly CalorieLogDTO[]) {
  let caloriesKcal = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;

  for (const entry of logs) {
    caloriesKcal += entry.caloriesKcal;
    proteinG += entry.proteinG;
    carbsG += entry.carbsG;
    fatG += entry.fatG;
  }

  return {
    caloriesKcal: Math.round(caloriesKcal),
    proteinG: Math.round(proteinG * 10) / 10,
    carbsG: Math.round(carbsG * 10) / 10,
    fatG: Math.round(fatG * 10) / 10,
  };
}

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Sign in with WhatsApp to sync your daily calorie logs.",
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
        message: "Calorie sync storage is temporarily unavailable.",
      },
    },
    { status: 503, headers: NO_STORE_HEADERS }
  );
}

/**
 * `GET /api/calories/log?date=YYYY-MM-DD`
 * Returns the signed-in user's calorie log entries and aggregated daily totals for `date`
 * (defaults to the current `Asia/Dhaka` calendar date).
 */
export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (!user) {
    return unauthorizedResponse();
  }

  const url = new URL(request.url);
  const rawDate = url.searchParams.get("date");
  let targetDate = getDhakaDateString();

  if (rawDate !== null && rawDate.trim().length > 0) {
    const parsedDate = calendarDateSchema.safeParse(rawDate);
    if (!parsedDate.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message: parsedDate.error.issues[0]?.message ?? "Invalid date parameter.",
          },
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    targetDate = parsedDate.data;
  }

  // Offline dev/CI parity guard: fail closed on Vercel production if DB env vars are missing.
  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      return serviceUnavailableResponse();
    }

    const matchingRows = getOfflineCalorieLogsStore()
      .filter((row) => row.user_id === user.id && row.logged_date === targetDate)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const logs = matchingRows.map(toCalorieLogDTO);

    return NextResponse.json(
      {
        ok: true,
        data: {
          date: targetDate,
          logs,
          totals: computeTotals(logs),
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("calorie_logs")
      .select(
        "id, user_id, logged_date, food_id, food_name, servings, calories_kcal, protein_g, carbs_g, fat_g, created_at"
      )
      .eq("user_id", user.id)
      .eq("logged_date", targetDate)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("[api/calories/log][GET] Supabase query failed:", error.message);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Could not load your calorie logs right now.",
          },
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const logs = (data ?? []).map(toCalorieLogDTO);
    return NextResponse.json(
      {
        ok: true,
        data: {
          date: targetDate,
          logs,
          totals: computeTotals(logs),
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected database error";
    console.error("[api/calories/log][GET] Unexpected failure:", message);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not load your calorie logs right now.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

/**
 * `POST /api/calories/log`
 * Inserts a new calorie log entry scoped strictly to the authenticated `user.id`.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (!user) {
    return unauthorizedResponse();
  }

  const rateLimit = await checkRateLimit(RATE_LIMIT_PRESETS.caloriesLog, user.id);
  const rlHeaders = rateLimitHeaders(rateLimit);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many meal logs in a short time. Please try again in a few minutes.",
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

  const parsed = createCalorieLogSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid calorie log payload.",
        },
      },
      { status: 400, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }

  const loggedDate = parsed.data.loggedDate ?? getDhakaDateString();
  // Round values to exact Postgres column precision (`NUMERIC(4,2)`, `INT`, `NUMERIC(5,1)`).
  const servings = Math.round(parsed.data.servings * 100) / 100;
  const caloriesKcal = Math.round(parsed.data.caloriesKcal);
  const proteinG = Math.round(parsed.data.proteinG * 10) / 10;
  const carbsG = Math.round(parsed.data.carbsG * 10) / 10;
  const fatG = Math.round(parsed.data.fatG * 10) / 10;

  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      return serviceUnavailableResponse();
    }

    const row: CalorieLogRow = {
      id: randomUUID(),
      user_id: user.id,
      logged_date: loggedDate,
      food_id: parsed.data.foodId,
      food_name: parsed.data.foodName,
      servings,
      calories_kcal: caloriesKcal,
      protein_g: proteinG,
      carbs_g: carbsG,
      fat_g: fatG,
      created_at: new Date().toISOString(),
    };

    getOfflineCalorieLogsStore().push(row);

    return NextResponse.json(
      {
        ok: true,
        data: {
          log: toCalorieLogDTO(row),
        },
      },
      { status: 201, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("calorie_logs")
      .insert({
        user_id: user.id,
        logged_date: loggedDate,
        food_id: parsed.data.foodId,
        food_name: parsed.data.foodName,
        servings,
        calories_kcal: caloriesKcal,
        protein_g: proteinG,
        carbs_g: carbsG,
        fat_g: fatG,
      })
      .select(
        "id, user_id, logged_date, food_id, food_name, servings, calories_kcal, protein_g, carbs_g, fat_g, created_at"
      )
      .single();

    if (error || !data) {
      console.error("[api/calories/log][POST] Supabase insert failed:", error?.message);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Could not save your calorie log right now.",
          },
        },
        { status: 500, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          log: toCalorieLogDTO(data),
        },
      },
      { status: 201, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected database error";
    console.error("[api/calories/log][POST] Unexpected failure:", message);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not save your calorie log right now.",
        },
      },
      { status: 500, headers: { ...NO_STORE_HEADERS, ...rlHeaders } }
    );
  }
}

/**
 * `DELETE /api/calories/log?id=<uuid>`
 * Deletes a single calorie log entry ONLY when `calorie_logs.user_id === session.id`.
 * Uses atomic owner-scoped delete to prevent IDOR and avoid leaking foreign row existence.
 */
export async function DELETE(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);
  if (!user) {
    return unauthorizedResponse();
  }

  const url = new URL(request.url);
  const rawId = url.searchParams.get("id");
  const parsedId = uuidParamSchema.safeParse(rawId);
  if (!parsedId.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "A valid calorie log UUID (`id`) query parameter is required.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const logId = parsedId.data;

  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      return serviceUnavailableResponse();
    }

    const store = getOfflineCalorieLogsStore();
    // Require BOTH `id` and `user_id` match so User B can never delete User A's entry (zero IDOR).
    const idx = store.findIndex((row) => row.id === logId && row.user_id === user.id);
    if (idx === -1) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "NOT_FOUND",
            message: "Calorie log entry not found.",
          },
        },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    store.splice(idx, 1);

    return NextResponse.json(
      {
        ok: true,
        data: { deletedId: logId },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    // Atomic owner-scoped delete prevents both IDOR and existence-oracle leaks.
    const { data, error } = await supabase
      .from("calorie_logs")
      .delete()
      .eq("id", logId)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[api/calories/log][DELETE] Supabase delete failed:", error.message);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Could not delete that calorie log right now.",
          },
        },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "NOT_FOUND",
            message: "Calorie log entry not found.",
          },
        },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        data: { deletedId: data.id },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected database error";
    console.error("[api/calories/log][DELETE] Unexpected failure:", message);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not delete that calorie log right now.",
        },
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
