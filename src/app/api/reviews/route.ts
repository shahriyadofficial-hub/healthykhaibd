/**
 * `POST /api/reviews` — Authenticated, rate-limited multipart photo review submission
 * endpoint enforcing magic-byte MIME inspection, JPEG EXIF APP1 stripping, SHA-256
 * deduplication, self-review blocking, and rolling 7-day HealthyWallet reward caps.
 * Implements docs/02-PRD.md (Stories 4.1–4.2), docs/04-DATABASE-RLS.md (§4),
 * and docs/06-SECURITY-ANTIFRAUD.md (§2.2, §3).
 */
import { NextResponse } from "next/server";
import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { getSessionUser } from "@/modules/auth/session";
import { submitVerifiedReview } from "@/modules/reviews-wallet/review-service";
import {
  extractReviewFormData,
  reviewSubmissionSchema,
} from "@/modules/reviews-wallet/schemas";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

/**
 * Handles `multipart/form-data` verified meal review submissions for authenticated users.
 * Enforces: `getSessionUser()` -> `RATE_LIMIT_PRESETS.reviewSubmit` (5/hr/user) ->
 * multipart extraction + Zod validation -> `submitVerifiedReview()`.
 */
export async function POST(request: Request): Promise<NextResponse> {
  // 1. Authenticate first so unverified guests cannot consume storage or rate-limit budgets.
  const user = await getSessionUser(request);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Please verify your WhatsApp number before submitting a review.",
        },
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // 2. Enforce 5 req / hour / user sliding-window rate limit (docs/06-SECURITY-ANTIFRAUD.md §2.2).
  const rateLimit = await checkCompositeRateLimit([
    { rule: RATE_LIMIT_PRESETS.reviewSubmit, identifier: user.id },
  ]);

  const responseHeaders = {
    ...rateLimitHeaders(rateLimit),
    ...NO_STORE_HEADERS,
  };

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message:
            "You have submitted several reviews recently. Please wait a bit before trying again.",
        },
      },
      { status: 429, headers: responseHeaders }
    );
  }

  // 3. Parse multipart/form-data payload safely.
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_CONTENT_TYPE",
          message: "Review submission must be sent as multipart/form-data.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_MULTIPART",
          message: "Could not parse multipart review form data.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  const { rawFields, mealPhoto, receipt } = extractReviewFormData(formData);

  if (!mealPhoto) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "MISSING_MEAL_PHOTO",
          message: "Please attach a clear photo of your meal to submit a verified review.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  // 4. Validate review text fields strictly with Zod before inspecting or uploading files.
  const parsed = reviewSubmissionSchema.safeParse(rawFields);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ?? "Please check your review fields and try again.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  try {
    const result = await submitVerifiedReview({
      user,
      ...parsed.data,
      mealPhoto,
      receipt,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: responseHeaders }
      );
    }

    return NextResponse.json(
      { ok: true, data: result.data },
      { status: 201, headers: responseHeaders }
    );
  } catch (error) {
    console.error("[api/reviews] Unexpected review submission failure:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Could not submit your review right now. Please try again.",
        },
      },
      { status: 500, headers: responseHeaders }
    );
  }
}
