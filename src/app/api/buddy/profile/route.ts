/**
 * `GET`, `POST`, `PATCH /api/buddy/profile` — Fetch, create/opt-in, or update
 * the authenticated user's pseudonymous HealthyBuddy profile.
 * Implements docs/MVP-EVOLUTION-PLAN.md (§3.D).
 */
import { NextResponse } from "next/server";
import { getSessionUser } from "@/modules/auth/session";
import {
  buddyProfileCreateSchema,
  buddyProfilePatchSchema,
} from "@/modules/buddy/schemas";
import {
  createOrUpsertBuddyProfile,
  getBuddyProfile,
  updateBuddyProfile,
} from "@/modules/buddy/service";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to view your buddy profile." } },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const result = await getBuddyProfile(user.id);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { profile: result.data } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to join HealthyBuddy." } },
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

  const parsed = buddyProfileCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid profile details.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await createOrUpsertBuddyProfile(user.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { profile: result.data } },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in to update your buddy profile." } },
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

  const parsed = buddyProfilePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid profile update.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const result = await updateBuddyProfile(user.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: { profile: result.data } },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
