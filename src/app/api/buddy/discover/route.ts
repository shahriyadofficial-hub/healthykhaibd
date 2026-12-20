/**
 * `GET /api/buddy/discover` — Returns ranked `{ matches, people }` pseudonymous
 * buddy profiles excluding blocked users (zero PII).
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.D).
 */
import { NextResponse } from "next/server";
import { getSessionUser } from "@/modules/auth/session";
import { discoverBuddies } from "@/modules/buddy/service";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to explore buddies." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const result = await discoverBuddies(user.id);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: result.data },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
