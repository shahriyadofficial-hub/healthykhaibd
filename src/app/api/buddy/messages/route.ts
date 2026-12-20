/**
 * `GET`, `POST /api/buddy/messages` — Fetch a peer thread or send a text/cheer
 * message (enforces block check, 3-message pre-accept cap, and `15/hr/user` rate limit).
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.B, §3.D).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkRateLimit,
  RATE_LIMIT_PRESETS,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { getSessionUser } from "@/modules/auth/session";
import { buddyMessageSendSchema } from "@/modules/buddy/schemas";
import { listBuddyMessages, sendBuddyMessage } from "@/modules/buddy/service";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const peerIdSchema = z.string().uuid("Valid peerId UUID query parameter is required.");

export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to view buddy messages." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const url = new URL(request.url);
  const parsedPeer = peerIdSchema.safeParse(url.searchParams.get("peerId"));
  if (!parsedPeer.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsedPeer.error.issues[0]?.message ?? "Invalid peerId.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await listBuddyMessages(user.id, parsedPeer.data);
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
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to message a buddy." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rateLimit = await checkRateLimit(RATE_LIMIT_PRESETS.buddyWrite, user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "You are sending messages too quickly. Please wait a bit.",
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

  const parsed = buddyMessageSendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid message payload.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await sendBuddyMessage(user.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { message: result.data } },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}
