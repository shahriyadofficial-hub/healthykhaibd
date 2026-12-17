import "server-only";
/**
 * Signed HttpOnly `hk_session` JWT session management using `jose` (`HS256`).
 * Implements session security invariants from docs/03-TRD.md (§3–§4) and docs/06-SECURITY-ANTIFRAUD.md (§4.2).
 */
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PublicUserDTO, UserRole } from "@/lib/supabase/types";

/** Cookie name for HealthyKhai's signed HttpOnly session JWT. */
export const SESSION_COOKIE_NAME = "hk_session";

/** 30-day session lifetime in seconds (2,592,000s per docs/06-SECURITY-ANTIFRAUD.md §4.2). */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

const SESSION_ISSUER = "healthykhaibd";
const SESSION_AUDIENCE = "healthykhaibd:web";
const MIN_SECRET_LENGTH = 32;

/**
 * Process-local dev/CI fallback user record used ONLY when Supabase admin credentials
 * are unset outside Vercel production (e.g., offline Playwright runs against `next start`).
 */
export interface OfflineDevUserRecord extends PublicUserDTO {
  readonly whatsapp_number: string;
}

const globalForOfflineAuth = globalThis as typeof globalThis & {
  __hkOfflineUsersById?: Map<string, OfflineDevUserRecord>;
  __hkOfflineUserIdByPhone?: Map<string, string>;
};

/**
 * Returns `true` ONLY when Supabase admin env vars are unset outside Vercel production
 * and outside Vitest (where Supabase admin clients are explicitly mocked).
 */
export function isOfflineAuthFallbackEnabled(): boolean {
  if (process.env.VERCEL === "1" || process.env.VITEST) {
    return false;
  }
  return !(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Returns the shared process-local user maps for offline dev/CI verification.
 * Never active on Vercel production or when Supabase credentials are configured.
 */
export function getOfflineAuthUserStore(): {
  usersById: Map<string, OfflineDevUserRecord>;
  userIdByPhone: Map<string, string>;
} {
  if (!globalForOfflineAuth.__hkOfflineUsersById) {
    globalForOfflineAuth.__hkOfflineUsersById = new Map<string, OfflineDevUserRecord>();
  }
  if (!globalForOfflineAuth.__hkOfflineUserIdByPhone) {
    globalForOfflineAuth.__hkOfflineUserIdByPhone = new Map<string, string>();
  }
  return {
    usersById: globalForOfflineAuth.__hkOfflineUsersById,
    userIdByPhone: globalForOfflineAuth.__hkOfflineUserIdByPhone,
  };
}

const sessionClaimsSchema = z.object({
  sub: z.string().uuid(),
  role: z.enum(["user", "kitchen", "coach", "admin"]).default("user"),
});

/**
 * Verified claims extracted from an `hk_session` JWT prior to DB role confirmation.
 */
export interface VerifiedSessionClaims {
  readonly userId: string;
  readonly role: UserRole;
}

/**
 * Lazily reads and validates `SESSION_SECRET` (>= 32 chars) as UTF-8 bytes.
 * Lazy evaluation prevents `next build` static analysis from failing when env vars
 * are not injected at build time.
 *
 * @returns Secret key bytes for HS256 signing/verification.
 * @throws {Error} When `SESSION_SECRET` is unset or shorter than 32 characters.
 */
function getSessionSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `SESSION_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters long.`
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Signs an `hk_session` HS256 JWT containing the user's UUID (`sub`) and role claim.
 * Callers must still re-verify privileged roles against PostgreSQL via `getSessionUser`.
 *
 * @param payload - Subject user ID and current role.
 * @returns Compact JWS string valid for 30 days.
 * @throws {Error} When `SESSION_SECRET` is missing or too short.
 */
export async function signSessionToken(payload: {
  userId: string;
  role?: UserRole;
}): Promise<string> {
  const secretKey = getSessionSecretKey();

  return new SignJWT({ role: payload.role ?? "user" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(payload.userId)
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(secretKey);
}

/**
 * Verifies an `hk_session` HS256 JWT and validates its issuer, audience, and UUID subject.
 * Returns `null` on missing, malformed, expired, or tampered tokens rather than throwing.
 *
 * @param token - Raw JWT string from the `hk_session` cookie.
 * @returns Verified `{ userId, role }` claims or `null` if invalid.
 */
export async function verifySessionToken(
  token: string
): Promise<VerifiedSessionClaims | null> {
  if (!token || typeof token !== "string") {
    return null;
  }

  try {
    const secretKey = getSessionSecretKey();
    const { payload } = await jwtVerify(token, secretKey, {
      // Pin HS256 explicitly so alg-confusion or unsecured "none" tokens are always rejected.
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
    });

    const parsed = sessionClaimsSchema.safeParse(payload);
    if (!parsed.success) {
      return null;
    }

    return {
      userId: parsed.data.sub,
      role: parsed.data.role,
    };
  } catch {
    return null;
  }
}

/**
 * Builds canonical cookie attributes for `hk_session` (`HttpOnly`, `SameSite=Lax`,
 * `Secure` in production, `Path=/`).
 *
 * @param maxAge - Cookie TTL in seconds (`0` to expire immediately).
 * @returns Cookie options object compatible with `NextResponse.cookies.set`.
 */
export function getSessionCookieOptions(maxAge: number = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

/**
 * Attaches the signed `hk_session` HttpOnly cookie onto a `NextResponse`.
 *
 * @param response - Outgoing `NextResponse`.
 * @param token - Signed JWT from `signSessionToken`.
 * @returns The mutated `NextResponse` for fluent chaining.
 */
export function setSessionCookie<T extends NextResponse>(
  response: T,
  token: string
): T {
  response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  return response;
}

/**
 * Expires the `hk_session` cookie on a `NextResponse` (`Max-Age=0`).
 *
 * @param response - Outgoing `NextResponse`.
 * @returns The mutated `NextResponse` for fluent chaining.
 */
export function clearSessionCookie<T extends NextResponse>(response: T): T {
  response.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
  return response;
}

/**
 * Extracts a named cookie value from an HTTP `Cookie` header without pulling in
 * Next.js request-only internals, making Web `Request` unit tests deterministic.
 */
function readCookieFromHeader(
  cookieHeader: string | null,
  cookieName: string
): string | undefined {
  if (!cookieHeader) return undefined;

  for (const segment of cookieHeader.split(";")) {
    const separatorIdx = segment.indexOf("=");
    if (separatorIdx === -1) continue;
    const key = segment.slice(0, separatorIdx).trim();
    if (key === cookieName) {
      const value = segment.slice(separatorIdx + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }

  return undefined;
}

/**
 * Resolves the currently authenticated `PublicUserDTO` from the `hk_session` cookie,
 * always confirming existence and authoritative `role` against `public.users` in Postgres.
 *
 * Why DB lookup: JWT role claims alone can go stale if an account is promoted/demoted or
 * deleted; re-fetching ensures client-supplied or stale claims are never trusted.
 *
 * @param request - Optional Web `Request` (pass inside Route Handlers; omit inside Server Components).
 * @returns Authoritative `PublicUserDTO` or `null` when unauthenticated or invalid.
 */
export async function getSessionUser(
  request?: Request
): Promise<PublicUserDTO | null> {
  let token: string | undefined;

  if (request) {
    token = readCookieFromHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!token) {
    return null;
  }

  const claims = await verifySessionToken(token);
  if (!claims) {
    return null;
  }

  // Offline dev/CI fallback when Supabase env vars are unset outside Vercel production.
  // Still requires a cryptographically valid HS256 `hk_session` JWT verified above.
  if (isOfflineAuthFallbackEnabled()) {
    const offlineUser = getOfflineAuthUserStore().usersById.get(claims.userId);
    if (!offlineUser) {
      return null;
    }
    return {
      id: offlineUser.id,
      display_name: offlineUser.display_name,
      area_slug: offlineUser.area_slug,
      role: offlineUser.role,
    };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("users")
      .select("id, display_name, area_slug, role")
      .eq("id", claims.userId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return data;
  } catch {
    return null;
  }
}
