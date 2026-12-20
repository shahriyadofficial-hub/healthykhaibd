/**
 * Sliding-window rate limiter backed by Upstash Redis REST (`fetch`) with an
 * automatic in-memory sliding-window fallback for local development and tests.
 * Implements the rate-limit matrix in docs/06-SECURITY-ANTIFRAUD.md (§2.2) & docs/03-TRD.md (§4).
 */
import "server-only";
import { createHash, randomUUID } from "node:crypto";

/**
 * Configuration for a single sliding-window rate-limit rule.
 */
export interface RateLimitRule {
  /** Namespace prefix isolating endpoint counters in Redis / memory. */
  readonly prefix: string;
  /** Maximum permitted requests inside `windowMs`. */
  readonly limit: number;
  /** Sliding window duration in milliseconds. */
  readonly windowMs: number;
}

/**
 * Outcome returned by every rate-limit evaluation.
 */
export interface RateLimitResult {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  /** Epoch timestamp (ms) when the oldest request in the current window expires. */
  readonly resetAt: number;
  /** Seconds to wait before retrying (`0` when `allowed` is true). */
  readonly retryAfterSeconds: number;
  readonly backend: "upstash" | "memory";
}

/**
 * Canonical rate-limit presets matching docs/06-SECURITY-ANTIFRAUD.md (§2.2) and docs/03-TRD.md (§4).
 */
export const RATE_LIMIT_PRESETS = {
  /** POST /api/auth/whatsapp/init — 5 req / 10 min / IP hash */
  authWhatsappInit: {
    prefix: "hk:rl:auth:wa:init",
    limit: 5,
    windowMs: 10 * 60 * 1000,
  },
  /** GET /api/auth/whatsapp/status — 40 req / 2 min / IP hash */
  authWhatsappStatus: {
    prefix: "hk:rl:auth:wa:status",
    limit: 40,
    windowMs: 2 * 60 * 1000,
  },
  /** POST /api/kitchens/[id]/reveal (hourly burst guard) — 10 req / hour / user+IP */
  kitchenRevealHourly: {
    prefix: "hk:rl:reveal:hr",
    limit: 10,
    windowMs: 60 * 60 * 1000,
  },
  /** POST /api/kitchens/[id]/reveal (daily directory scrape guard) — 25 req / day / user+IP */
  kitchenRevealDaily: {
    prefix: "hk:rl:reveal:day",
    limit: 25,
    windowMs: 24 * 60 * 60 * 1000,
  },
  /** POST /api/reviews — 5 req / hour / user */
  reviewSubmit: {
    prefix: "hk:rl:reviews:submit",
    limit: 5,
    windowMs: 60 * 60 * 1000,
  },
  /** POST /api/diet/upload — 5 req / hour / user */
  dietUpload: {
    prefix: "hk:rl:diet:upload",
    limit: 5,
    windowMs: 60 * 60 * 1000,
  },
  /** GET /api/wallet — 30 req / min / user */
  walletRead: {
    prefix: "hk:rl:wallet:read",
    limit: 30,
    windowMs: 60 * 1000,
  },
  /** POST /api/wallet/redeem — 3 req / day / user */
  walletRedeem: {
    prefix: "hk:rl:wallet:redeem",
    limit: 3,
    windowMs: 24 * 60 * 60 * 1000,
  },
  /** POST /api/diet/generate (mode='gemini') — 1 req / 7 days / user */
  dietGenerateGemini: {
    prefix: "hk:rl:diet:gemini",
    limit: 1,
    windowMs: 7 * 24 * 60 * 60 * 1000,
  },
  /** POST /api/kitchens/apply — 3 req / hour / IP hash */
  kitchenApply: {
    prefix: "hk:rl:kitchens:apply",
    limit: 3,
    windowMs: 60 * 60 * 1000,
  },
  /** POST /api/areas/vote — 5 req / hour / IP hash */
  areaVote: {
    prefix: "hk:rl:areas:vote",
    limit: 5,
    windowMs: 60 * 60 * 1000,
  },
  /** POST /api/ojon-profile — 20 req / hour / user */
  ojonProfileSave: {
    prefix: "hk:rl:ojon:save",
    limit: 20,
    windowMs: 60 * 60 * 1000,
  },
  /** POST /api/calories/log — 60 req / hour / user */
  caloriesLog: {
    prefix: "hk:rl:calories:log",
    limit: 60,
    windowMs: 60 * 60 * 1000,
  },
  /** POST /api/ojon/ask — 30 req / day / IP hash */
  ojonAsk: {
    prefix: "hk:rl:ojon:ask",
    limit: 30,
    windowMs: 24 * 60 * 60 * 1000,
  },
  /** /api/admin/** — 60 req / min / admin userId */
  adminOps: {
    prefix: "hk:rl:admin:ops",
    limit: 60,
    windowMs: 60 * 1000,
  },
  /** /api/webhooks/** — 120 req / min / IP hash */
  webhookInbound: {
    prefix: "hk:rl:webhook:inbound",
    limit: 120,
    windowMs: 60 * 1000,
  },
  /** POST /api/buddy/messages — 15 req / hr / user */
  buddyWrite: {
    prefix: "hk:rl:buddy:write",
    limit: 15,
    windowMs: 60 * 60 * 1000,
  },
  /** POST /api/buddy/connections — 10 req / day / user */
  buddyRequest: {
    prefix: "hk:rl:buddy:request",
    limit: 10,
    windowMs: 24 * 60 * 60 * 1000,
  },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Atomic Lua sliding-window script executed on Upstash Redis.
 * Only records the request timestamp when under the limit so rejected retries
 * do not extend a user's lockout window.
 */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowStart = tonumber(ARGV[2])
local member = ARGV[3]
local limit = tonumber(ARGV[4])
local windowMs = tonumber(ARGV[5])

redis.call('ZREMRANGEBYSCORE', key, '-inf', windowStart)
local current = redis.call('ZCARD', key)
if current >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestScore = tonumber(oldest[2]) or now
  return {0, current, oldestScore}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, windowMs + 1000)
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local oldestScore = tonumber(oldest[2]) or now
return {1, current + 1, oldestScore}
`;

// Process-local fallback store used ONLY when Upstash env vars are unset or unreachable.
// Persist across Next.js hot reloads in development via globalThis.
const globalForRateLimit = globalThis as typeof globalThis & {
  __hkRateLimitStore?: Map<string, number[]>;
};

function getMemoryStore(): Map<string, number[]> {
  if (!globalForRateLimit.__hkRateLimitStore) {
    globalForRateLimit.__hkRateLimitStore = new Map<string, number[]>();
  }
  return globalForRateLimit.__hkRateLimitStore;
}

/**
 * Clears the in-memory fallback store. Intended strictly for deterministic tests.
 */
export function resetInMemoryRateLimiter(): void {
  getMemoryStore().clear();
}

/**
 * Extracts a best-effort client IP address from reverse-proxy headers (`x-forwarded-for`,
 * `x-real-ip`, `cf-connecting-ip`).
 *
 * @param request - Incoming Web `Request` object.
 * @returns Trimmed client IP string or `"unknown"`.
 */
export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  return "unknown";
}

/**
 * Produces a fixed-length SHA-256 hash of a rate-limit dimension (such as client IP)
 * so raw user IPs are never stored in Redis keys.
 *
 * @param rawIdentifier - IP address or composite key fragment.
 * @returns 24-character hex digest safe for Redis keys.
 */
export function hashRateLimitIdentifier(rawIdentifier: string): string {
  const salt = process.env.SESSION_SECRET ?? "hk-rate-limit-v1";
  return createHash("sha256")
    .update(`${salt}:${rawIdentifier}`)
    .digest("hex")
    .slice(0, 24);
}

/**
 * Convenience helper returning a hashed client IP identifier from a `Request`.
 *
 * @param request - Incoming Web `Request`.
 * @returns Hashed client IP string.
 */
export function getClientIpHash(request: Request): string {
  return hashRateLimitIdentifier(getClientIp(request));
}

function evaluateMemorySlidingWindow(
  redisKey: string,
  rule: RateLimitRule,
  now: number
): RateLimitResult {
  const store = getMemoryStore();
  const windowStart = now - rule.windowMs;

  // Opportunistically prune expired keys when the map grows large in local long-lived runs.
  if (store.size > 5000) {
    for (const [k, timestamps] of store.entries()) {
      const latest = timestamps[timestamps.length - 1];
      if (latest === undefined || latest <= windowStart) {
        store.delete(k);
      }
    }
  }

  const existing = store.get(redisKey) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= rule.limit) {
    store.set(redisKey, active);
    const oldest = active[0] ?? now;
    const resetAt = oldest + rule.windowMs;
    return {
      allowed: false,
      limit: rule.limit,
      remaining: 0,
      resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      backend: "memory",
    };
  }

  active.push(now);
  store.set(redisKey, active);

  const oldest = active[0] ?? now;
  const resetAt = oldest + rule.windowMs;
  return {
    allowed: true,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - active.length),
    resetAt,
    retryAfterSeconds: 0,
    backend: "memory",
  };
}

async function evaluateUpstashSlidingWindow(
  upstashUrl: string,
  upstashToken: string,
  redisKey: string,
  rule: RateLimitRule,
  now: number
): Promise<RateLimitResult> {
  const normalizedUrl = upstashUrl.replace(/\/+$/, "");
  const windowStart = now - rule.windowMs;
  const member = `${now}-${randomUUID()}`;

  const response = await fetch(normalizedUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${upstashToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      "EVAL",
      SLIDING_WINDOW_LUA,
      "1",
      redisKey,
      String(now),
      String(windowStart),
      member,
      String(rule.limit),
      String(rule.windowMs),
    ]),
    // Short timeout prevents Redis network hiccups from stalling Dhaka 4G API calls.
    signal: AbortSignal.timeout(2000),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Upstash REST returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as { result?: unknown; error?: string };
  if (payload.error || !Array.isArray(payload.result) || payload.result.length < 3) {
    throw new Error(payload.error ?? "Unexpected Upstash REST payload");
  }

  const allowedFlag = Number(payload.result[0]);
  const count = Number(payload.result[1]);
  const oldestScore = Number(payload.result[2]) || now;
  const resetAt = oldestScore + rule.windowMs;
  const allowed = allowedFlag === 1;

  return {
    allowed,
    limit: rule.limit,
    remaining: allowed ? Math.max(0, rule.limit - count) : 0,
    resetAt,
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000)),
    backend: "upstash",
  };
}

/**
 * Evaluates a single sliding-window rate limit for `identifier` using Upstash Redis REST
 * when configured, automatically falling back to an in-memory sliding window in local dev/tests.
 *
 * @param rule - Rate-limit rule (typically from `RATE_LIMIT_PRESETS`).
 * @param identifier - Unique subject key (e.g. `userId`, `ipHash`, or `${userId}:${ipHash}`).
 * @returns Structured allow/deny result with remaining quota and reset metadata.
 */
export async function checkRateLimit(
  rule: RateLimitRule,
  identifier: string
): Promise<RateLimitResult> {
  const safeId = identifier.trim() || "anonymous";
  const redisKey = `${rule.prefix}:${safeId}`;
  const now = Date.now();

  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    try {
      return await evaluateUpstashSlidingWindow(
        upstashUrl,
        upstashToken,
        redisKey,
        rule,
        now
      );
    } catch (error) {
      // Fail over to in-memory window instead of breaking legitimate Dhaka visitors on transient Redis errors.
      const reason = error instanceof Error ? error.message : "unknown error";
      console.warn(`[rate-limit] Upstash fallback to memory (${rule.prefix}): ${reason}`);
    }
  }

  return evaluateMemorySlidingWindow(redisKey, rule, now);
}

/**
 * Evaluates multiple rate-limit rules sequentially (for example, `10 req/hour AND 25 req/day`
 * on `/api/kitchens/[id]/reveal`). Stops at the first violated rule so later windows are not consumed.
 *
 * @param checks - Ordered array of `{ rule, identifier }` pairs to enforce.
 * @returns First failing `RateLimitResult`, or the tightest passing result when all pass.
 */
export async function checkCompositeRateLimit(
  checks: ReadonlyArray<{ rule: RateLimitRule; identifier: string }>
): Promise<RateLimitResult> {
  let tightestResult: RateLimitResult | null = null;

  for (const check of checks) {
    const result = await checkRateLimit(check.rule, check.identifier);
    if (!result.allowed) {
      return result;
    }
    if (!tightestResult || result.remaining < tightestResult.remaining) {
      tightestResult = result;
    }
  }

  return (
    tightestResult ?? {
      allowed: true,
      limit: 0,
      remaining: 0,
      resetAt: Date.now(),
      retryAfterSeconds: 0,
      backend: "memory",
    }
  );
}

/**
 * Builds standard HTTP rate-limit response headers from a `RateLimitResult`.
 *
 * @param result - Result returned by `checkRateLimit` or `checkCompositeRateLimit`.
 * @returns Plain header dictionary ready to pass into `NextResponse.json(..., { headers })`.
 */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
  };

  if (!result.allowed) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }

  return headers;
}
