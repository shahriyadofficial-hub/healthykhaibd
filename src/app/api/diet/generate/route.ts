/**
 * `POST /api/diet/generate` — Zero-wall local Deshi diet blueprint generator with
 * optional rate-limited Gemini Flash enhancement (`1 req / 7 days / authenticated user`)
 * and guaranteed HTTP 200 silent fallback to the zero-cost local blueprint.
 * Implements docs/02-PRD.md (Story 5.2, §3), docs/03-TRD.md (§4), and AGENTS.md (§1.2, §4).
 */
import { isFeatureEnabled, lockedFeatureJsonResponse } from "@/lib/feature-flags";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  getClientIpHash,
  rateLimitHeaders,
  type RateLimitRule,
} from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DietPlanSourceType, Json } from "@/lib/supabase/types";
import { getSessionUser } from "@/modules/auth/session";
import {
  aiEnhancedPlanOutputSchema,
  buildMasterAiPrompt,
  dietGenerateRequestSchema,
  generateDeshiDietBlueprint,
  mergeAiEnhancedBlueprint,
  type DeshiDietBlueprint,
  type DietaryPreference,
} from "@/modules/diet-engine/deshi-blueprint";
import { matchKitchensToDiet } from "@/modules/diet-engine/matcher";
import { listPublicKitchens } from "@/modules/kitchens/service";

/** Generous guest+user burst guard for zero-cost local blueprint generation (30 req / 10 min / IP). */
const LOCAL_BLUEPRINT_IP_RULE: RateLimitRule = {
  prefix: "hk:rl:diet:local",
  limit: 30,
  windowMs: 10 * 60 * 1000,
};

/** Hard 8-second upstream timeout so Dhaka 4G visitors never hang waiting on an LLM. */
const GEMINI_TIMEOUT_MS = 8000;

/** Gemini Flash REST endpoint (API key passed exclusively via `x-goog-api-key` header, never URL). */
const GEMINI_FLASH_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

interface OfflineGeneratedDietPlanRecord {
  readonly id: string;
  readonly user_id: string;
  readonly source_type: "local_blueprint" | "ai_generated";
  readonly plan_json: Json;
  readonly matched_kitchen_ids: readonly string[];
  readonly created_at: string;
}

const globalForOfflineGeneratedPlans = globalThis as typeof globalThis & {
  __hkOfflineGeneratedDietPlans?: OfflineGeneratedDietPlanRecord[];
};

function getOfflineGeneratedPlansStore(): OfflineGeneratedDietPlanRecord[] {
  if (!globalForOfflineGeneratedPlans.__hkOfflineGeneratedDietPlans) {
    globalForOfflineGeneratedPlans.__hkOfflineGeneratedDietPlans = [];
  }
  return globalForOfflineGeneratedPlans.__hkOfflineGeneratedDietPlans;
}

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Guards against an LLM violating strict dietary rules (e.g., suggesting meat in a vegetarian plan
 * or beef in a no-beef plan). Triggers silent fallback to the deterministic local blueprint.
 */
function violatesDietaryConstraint(
  preference: DietaryPreference,
  meals: ReadonlyArray<{ title: string; items: readonly string[]; swapTip: string }>
): boolean {
  const combined = meals
    .map((m) => `${m.title} ${m.items.join(" ")} ${m.swapTip}`)
    .join(" ")
    .toLowerCase();

  if (preference === "no_beef") {
    return /\b(beef|goru|gorur|steak|mutton|khashi)\b/i.test(combined);
  }
  if (preference === "vegetarian") {
    return /\b(chicken|murgi|beef|goru|mutton|fish|mach|rui|pangash|tilapia|hilsha|ilish|egg|dim|prawn|chingri)\b/i.test(
      combined
    );
  }
  return false;
}

/**
 * Strips optional markdown code fences returned by generative models before JSON parsing.
 */
function extractJsonObjectText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1]?.trim() ?? trimmed;
}

/**
 * Calls Google Gemini Flash REST API via native `fetch` with strict 8-second timeout
 * and Zod validation. Never throws or logs `apiKey`; returns `null` on any failure so the
 * route falls back silently to the zero-cost local Deshi blueprint.
 */
async function requestGeminiEnhancedBlueprint(
  apiKey: string,
  baseBlueprint: DeshiDietBlueprint
): Promise<DeshiDietBlueprint | null> {
  const { input, targetMacros } = baseBlueprint;

  const systemInstruction = [
    "You are a Bangladeshi nutritionist creating a realistic 1-day Dhaka home-style diet plan.",
    "Respond ONLY with valid JSON matching this exact shape (zero markdown, zero extra keys):",
    '{"headlineSummary":"string","meals":[{"id":"breakfast"|"lunch"|"snack"|"dinner","title":"string","items":["string"],"kcal":number,"proteinG":number,"carbsG":number,"fatG":number,"estimatedCostBdt":number,"swapTip":"string"}],"dhakaTips":["string","string","string"]}',
    "Rules:",
    "- Provide all 4 meal ids exactly once: breakfast, lunch, snack, dinner.",
    "- Use realistic Dhaka Bangladeshi foods (dim, lal atta ruti, miniket/brown bhat, moshur dal, grilled/low-oil chicken, rui/pangash fish, chola, oats, tok doi, shosha, shak-shobji, paneer/soya for veg).",
    `- Total estimatedCostBdt across all 4 meals MUST stay <= ${input.dailyBudgetBdt} BDT.`,
    `- Target ~${targetMacros.kcalTarget} kcal and ~${targetMacros.proteinTargetG}g protein for ${input.weightKg} kg (${input.goal}, ${input.activityLevel}) in ${input.areaNameEn}, Dhaka.`,
    `- Strictly respect dietary preference: ${input.dietaryPreference}.`,
    "- Never include any phone numbers, emails, or personal names.",
  ].join("\n");

  try {
    const response = await fetch(GEMINI_FLASH_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Pass API key in header rather than URL query params so it never leaks into access logs.
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: systemInstruction }],
          },
        ],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 1200,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts
      ?.map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim();

    if (!rawText) {
      return null;
    }

    const parsedJson: unknown = JSON.parse(extractJsonObjectText(rawText));
    const validated = aiEnhancedPlanOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      return null;
    }

    if (violatesDietaryConstraint(input.dietaryPreference, validated.data.meals)) {
      return null;
    }

    const merged = mergeAiEnhancedBlueprint(baseBlueprint, validated.data);
    // Ensure all 4 unique slots were actually merged (mergeAiEnhancedBlueprint returns base ref if invalid).
    if (merged === baseBlueprint) {
      return null;
    }

    return merged;
  } catch {
    // Never log raw error objects that might echo request details; silently fall back to local blueprint.
    return null;
  }
}

/**
 * Persists a generated diet plan to `diet_plans` for authenticated users (best-effort).
 * Never blocks or fails the HTTP 200 user experience if storage/DB is temporarily unavailable.
 */
async function persistDietPlanBestEffort(params: {
  userId: string;
  sourceType: Extract<DietPlanSourceType, "local_blueprint" | "ai_generated">;
  blueprint: DeshiDietBlueprint;
  matchedKitchenIds: readonly string[];
}): Promise<string | null> {
  const planJson: Json = {
    sourceType: params.sourceType,
    input: {
      weightKg: params.blueprint.input.weightKg,
      goal: params.blueprint.input.goal,
      dailyBudgetBdt: params.blueprint.input.dailyBudgetBdt,
      activityLevel: params.blueprint.input.activityLevel,
      areaSlug: params.blueprint.input.areaSlug,
      dietaryPreference: params.blueprint.input.dietaryPreference,
    },
    targetMacros: {
      kcalTarget: params.blueprint.targetMacros.kcalTarget,
      proteinTargetG: params.blueprint.targetMacros.proteinTargetG,
      carbsTargetG: params.blueprint.targetMacros.carbsTargetG,
      fatTargetG: params.blueprint.targetMacros.fatTargetG,
    },
    totals: {
      kcal: params.blueprint.totals.kcal,
      proteinG: params.blueprint.totals.proteinG,
      carbsG: params.blueprint.totals.carbsG,
      fatG: params.blueprint.totals.fatG,
      estimatedCostBdt: params.blueprint.totals.estimatedCostBdt,
    },
    recommendedMealTags: [...params.blueprint.recommendedMealTags],
    meals: params.blueprint.meals.map((meal) => ({
      id: meal.id,
      slotLabel: meal.slotLabel,
      title: meal.title,
      kcal: meal.kcal,
      proteinG: meal.proteinG,
      carbsG: meal.carbsG,
      fatG: meal.fatG,
      estimatedCostBdt: meal.estimatedCostBdt,
    })),
    generatedAt: new Date().toISOString(),
  };

  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      return null;
    }
    const id = randomUUID();
    getOfflineGeneratedPlansStore().push({
      id,
      user_id: params.userId,
      source_type: params.sourceType,
      plan_json: planJson,
      matched_kitchen_ids: [...params.matchedKitchenIds],
      created_at: new Date().toISOString(),
    });
    return id;
  }

  try {
    const supabaseAdmin = createSupabaseAdminClient();
    const { data, error } = await supabaseAdmin
      .from("diet_plans")
      .insert({
        user_id: params.userId,
        source_type: params.sourceType,
        private_file_path: null,
        plan_json: planJson,
        matched_kitchen_ids: [...params.matchedKitchenIds],
      })
      .select("id")
      .single();

    if (error || !data) {
      return null;
    }

    return data.id;
  } catch {
    return null;
  }
}

/**
 * Generates a Deshi diet blueprint, zero-PII Master AI Prompt, and top 3 budget-matched
 * Dhaka public kitchen IDs. Supports zero-wall `'local'` mode and optional `'ai_enhanced'`
 * mode with guaranteed HTTP 200 silent fallback to `'local_blueprint'`.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!isFeatureEnabled("dietPlan")) {
    return lockedFeatureJsonResponse("dietPlan");
  }
  // 1. Apply lightweight IP burst guard via shared composite rate limiter.
  const ipHash = getClientIpHash(request);
  const ipRateLimit = await checkCompositeRateLimit([
    { rule: LOCAL_BLUEPRINT_IP_RULE, identifier: ipHash },
  ]);

  const responseHeaders = {
    ...rateLimitHeaders(ipRateLimit),
    ...NO_STORE_HEADERS,
  };

  if (!ipRateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many diet plan requests in a short time. Please wait a minute and try again.",
        },
      },
      { status: 429, headers: responseHeaders }
    );
  }

  // 2. Parse & strictly validate JSON body via Zod.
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
      { status: 400, headers: responseHeaders }
    );
  }

  const parsed = dietGenerateRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ??
            "Please check your weight, goal, daily budget (৳150–৳1500), and activity level.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  const payload = parsed.data;
  const requestedAiEnhanced = payload.mode === "ai_enhanced" || payload.mode === "gemini";

  // 3. Always generate the zero-cost deterministic Deshi blueprint immediately (guaranteed fallback).
  const localBlueprint = generateDeshiDietBlueprint({
    weightKg: payload.weightKg,
    goal: payload.goal,
    dailyBudgetBdt: payload.dailyBudgetBdt,
    activityLevel: payload.activityLevel,
    areaSlug: payload.areaSlug,
    dietaryPreference: payload.dietaryPreference,
  });

  // 4. Resolve optional session & public kitchens in parallel to eliminate server waterfalls.
  const [user, publicKitchens] = await Promise.all([
    getSessionUser(request).catch(() => null),
    listPublicKitchens().catch(() => []),
  ]);

  const matches = matchKitchensToDiet({
    kitchens: publicKitchens,
    areaSlug: localBlueprint.input.areaSlug,
    mealTags: localBlueprint.recommendedMealTags,
    maxPriceBdt: localBlueprint.perMealKitchenBudgetBdt,
    limit: 3,
  });
  const matchedKitchenIds = matches.map((entry) => entry.kitchen.id);

  // 5. Handle optional AI enhancement with strict silent HTTP 200 fallback on any missing prereq or error.
  let finalBlueprint: DeshiDietBlueprint = localBlueprint;
  let source: "local_blueprint" | "ai_generated" = "local_blueprint";
  let fallbackUsed = false;
  let aiFallbackReason: string | undefined;

  if (requestedAiEnhanced) {
    const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

    if (!user) {
      fallbackUsed = true;
      aiFallbackReason =
        "AI boost is available once a week for WhatsApp-verified users. Here is your instant zero-cost Deshi Blueprint, you can also copy the Master Prompt for any AI assistant.";
    } else if (!geminiApiKey) {
      fallbackUsed = true;
      aiFallbackReason =
        "Live AI enhancement is currently resting. Your instant Dhaka Deshi Blueprint is ready below, plus a 1-tap Master AI Prompt.";
    } else {
      // Enforce 1 AI enhancement per 7 days per authenticated user (docs/02-PRD.md §3 & docs/03-TRD.md §4).
      const aiRateLimit = await checkCompositeRateLimit([
        { rule: RATE_LIMIT_PRESETS.dietGenerateGemini, identifier: user.id },
      ]);

      if (!aiRateLimit.allowed) {
        fallbackUsed = true;
        aiFallbackReason =
          "You already used your 1 free weekly AI boost. Showing your instant Deshi Blueprint, paste the Master Prompt into any AI assistant anytime for free.";
      } else {
        const aiBlueprint = await requestGeminiEnhancedBlueprint(
          geminiApiKey,
          localBlueprint
        );
        if (aiBlueprint) {
          finalBlueprint = aiBlueprint;
          source = "ai_generated";
          fallbackUsed = false;
        } else {
          fallbackUsed = true;
          aiFallbackReason =
            "AI service was busy or timed out, seamlessly switched to your instant Dhaka Deshi Blueprint.";
        }
      }
    }
  }

  const masterPrompt = buildMasterAiPrompt(
    {
      weightKg: finalBlueprint.input.weightKg,
      goal: finalBlueprint.input.goal,
      dailyBudgetBdt: finalBlueprint.input.dailyBudgetBdt,
      activityLevel: finalBlueprint.input.activityLevel,
      areaSlug: finalBlueprint.input.areaSlug,
      dietaryPreference: finalBlueprint.input.dietaryPreference,
    },
    finalBlueprint
  );

  // 6. Best-effort persistence for authenticated users (guests stay zero-wall).
  const savedPlanId = user
    ? await persistDietPlanBestEffort({
        userId: user.id,
        sourceType: source,
        blueprint: finalBlueprint,
        matchedKitchenIds,
      })
    : null;

  return NextResponse.json(
    {
      ok: true,
      data: {
        source,
        fallbackUsed,
        ...(aiFallbackReason ? { aiFallbackReason } : {}),
        blueprint: finalBlueprint,
        masterPrompt,
        matchedKitchenIds,
        savedPlanId,
      },
    },
    { status: 200, headers: responseHeaders }
  );
}
