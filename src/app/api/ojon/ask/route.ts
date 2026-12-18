/**
 * `POST /api/ojon/ask` — Rate-limited natural-language Banglish/English meal & macro
 * discovery endpoint (`T-29`). Evaluates deterministic `answerAsk` first and optionally
 * polishes the 1-2 line Banglish summary when `GEMINI_API_KEY` is configured (strictly
 * zero PII/contacts transmitted, 8-second timeout, silent fallback).
 */
import { NextResponse } from "next/server";

import {
  RATE_LIMIT_PRESETS,
  checkRateLimit,
  getClientIpHash,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import deshiFoodsRaw from "@/modules/calories/deshi-foods.json";
import type { DeshiFoodItem } from "@/modules/calories/insights-data";
import { listPublicDishFeed } from "@/modules/kitchens/service";
import {
  answerAsk,
  askOjonRequestSchema,
  parseAskIntent,
  type AskOjonResult,
} from "@/modules/ojon-profile/ask-service";

const DESHI_FOODS = deshiFoodsRaw as readonly DeshiFoodItem[];
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const AI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";
const AI_TIMEOUT_MS = 8000;

async function tryRewriteBanglishSummary(
  apiKey: string,
  userPrompt: string,
  baseResult: AskOjonResult
): Promise<string | null> {
  const dishSummary = baseResult.dishes
    .slice(0, 4)
    .map((d) => `${d.name} (৳${d.price_bdt}, ${d.calories_est ?? "?"} kcal)`)
    .join("; ");
  const foodSummary = baseResult.foods
    .slice(0, 3)
    .map((f) => `${f.nameEn} (${f.kcal} kcal, ${f.proteinG}g protein)`)
    .join("; ");

  const promptText = [
    "Rewrite this HealthyKhai meal/calorie answer in 1-2 short, friendly Dhaka Banglish sentences with light Gen-Z energy (e.g. lock in, W, no cap).",
    "Rules: ZERO body-shaming, ZERO third-party app or AI brand names, ZERO markdown bullets, max 210 characters.",
    `User query: ${userPrompt}`,
    dishSummary ? `Matched dishes: ${dishSummary}` : "",
    foodSummary ? `Matched foods: ${foodSummary}` : "",
    `Base answer: ${baseResult.answer}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const res = await fetch(AI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 90,
        },
      }),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });

    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text || text.length < 8 || text.length > 280) {
      return null;
    }
    return text.replace(/Apple|iPhone|ChatGPT|Gemini|foodpanda|Pathao|Foodi/gi, "Ojon");
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const ipHash = getClientIpHash(request);
  const rl = await checkRateLimit(RATE_LIMIT_PRESETS.ojonAsk, ipHash);
  const rlHeaders = { ...NO_STORE_HEADERS, ...rateLimitHeaders(rl) };

  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Daily Ask Ojon quota reached — use Khao filters or Calorie search anytime!",
        },
      },
      { status: 429, headers: rlHeaders }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      },
      { status: 400, headers: rlHeaders }
    );
  }

  const parsed = askOjonRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid Ask Ojon query.",
        },
      },
      { status: 400, headers: rlHeaders }
    );
  }

  const dishes = await listPublicDishFeed();
  const intent = parseAskIntent(parsed.data.prompt);
  const baseResult = answerAsk(
    intent,
    dishes,
    DESHI_FOODS,
    parsed.data.areaSlug
  );

  let finalAnswer = baseResult.answer;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    const rewritten = await tryRewriteBanglishSummary(
      apiKey,
      parsed.data.prompt,
      baseResult
    );
    if (rewritten) {
      finalAnswer = rewritten;
    }
  }

  return NextResponse.json(
    {
      ok: true,
      data: {
        ...baseResult,
        answer: finalAnswer,
      },
    },
    { status: 200, headers: rlHeaders }
  );
}
