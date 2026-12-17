/**
 * `GET /api/auth/me` & `DELETE /api/auth/me` — Returns the DB-verified `PublicUserDTO`
 * for the active `hk_session` cookie (or `null` for guests) and clears the cookie on logout.
 * Implements docs/03-TRD.md (§4) and docs/06-SECURITY-ANTIFRAUD.md (§4.2).
 */
import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/modules/auth/session";

/**
 * Resolves the authenticated user from `hk_session` without leaking phone numbers or secrets.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser(request);

  return NextResponse.json(
    {
      ok: true,
      data: { user },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

/**
 * Logs out the current session by expiring the `hk_session` HttpOnly cookie.
 */
export async function DELETE(): Promise<NextResponse> {
  const response = NextResponse.json(
    {
      ok: true,
      data: { user: null },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );

  return clearSessionCookie(response);
}
