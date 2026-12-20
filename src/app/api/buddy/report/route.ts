/**
 * `POST /api/buddy/report` — Records a safety report in `buddy_reports` and
 * immediately auto-blocks the reported user.
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.D).
 */
import { NextResponse } from "next/server";
import { getSessionUser } from "@/modules/auth/session";
import { buddyReportCreateSchema } from "@/modules/buddy/schemas";
import { reportAndBlockBuddy } from "@/modules/buddy/service";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to report a user." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_JSON", message: "Request body must be valid JSON." } },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = buddyReportCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid report payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await reportAndBlockBuddy(user.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: result.data },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}
