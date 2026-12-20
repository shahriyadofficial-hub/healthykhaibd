/**
 * `GET`, `POST`, `PATCH /api/buddy/connections` — List buddies/requests,
 * send a buddy request (rate-limited `10/day/user`, max 10 accepted buddies),
 * or accept/decline/remove/block a peer.
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.B, §3.D).
 */
import { NextResponse } from "next/server";
import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { getSessionUser } from "@/modules/auth/session";
import {
  buddyConnectionCreateSchema,
  buddyConnectionPatchSchema,
} from "@/modules/buddy/schemas";
import {
  listBuddyConnections,
  sendBuddyRequest,
  updateBuddyConnection,
} from "@/modules/buddy/service";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to view your buddies." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const result = await listBuddyConnections(user.id);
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

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to send buddy requests." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rateLimit = await checkRateLimit(RATE_LIMIT_PRESETS.buddyRequest, user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "You have reached today's buddy request limit. Try again tomorrow.",
        },
      },
      { status: 429, headers: { ...NO_STORE_HEADERS, ...rateLimitHeaders(rateLimit) } }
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

  const parsed = buddyConnectionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid buddy request.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await sendBuddyRequest(user.id, parsed.data.addresseeId);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { connection: result.data } },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to manage buddies." } },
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

  const parsed = buddyConnectionPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid action payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await updateBuddyConnection(
    user.id,
    parsed.data.peerId,
    parsed.data.action
  );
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
