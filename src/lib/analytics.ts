/**
 * Strongly typed PostHog + Meta Pixel analytics client implementing the exact
 * Day-1 funnel and event taxonomy from docs/02-PRD.md (§4).
 * Strips any accidental PII (phone numbers, user names, emails) before dispatch.
 */

/**
 * Exact analytics event payloads defined in docs/02-PRD.md (§4).
 */
export interface AnalyticsEventMap {
  ojon_dial_interacted: {
    weight_kg: number;
    goal_type: string;
    area_slug: string;
  };
  ojon_score_shared: {
    ojon_score: number;
    area_slug: string;
  };
  kitchen_list_filtered: {
    area_slug: string;
    price_tier: string;
    diet_tag: string;
    results_count: number;
  };
  empty_area_voted: {
    area_slug: string;
  };
  kitchen_detail_viewed: {
    kitchen_id: string;
    area_slug: string;
    demo_price: number | null;
    utm_source?: string | null;
  };
  whatsapp_reveal_started: {
    kitchen_id: string;
    target_type: "kitchen" | "coach" | "product";
    is_returning_user: boolean;
  };
  whatsapp_reveal_completed: {
    kitchen_id: string;
    target_type: "kitchen" | "coach" | "product";
    area_slug: string;
    demo_code: string;
    utm_source?: string | null;
    /** Public business/kitchen name passed to Meta Pixel `Lead` `content_name`. */
    kitchen_name?: string;
  };
  whatsapp_deeplink_clicked: {
    kitchen_id: string;
    action_type: "wa_link" | "copy_num";
  };
  review_submitted: {
    kitchen_id: string;
    rating_overall: number;
    has_photo: boolean;
    reward_eligible: boolean;
  };
  wallet_redeemed: {
    redemption_type: "voucher" | "bkash" | "nagad";
    amount_bdt: number;
  };
  diet_plan_generated: {
    option_type: "upload" | "local_blueprint" | "ai_generated" | "prompt_copy" | "coach";
  };
  calorie_food_logged: {
    food_slug: string;
    calories_est: number;
    protein_g_est: number;
  };
  kitchen_application_submitted: {
    area_count: number;
    has_demo_offer: boolean;
  };
}

export type AnalyticsEventName = keyof AnalyticsEventMap;

type AnalyticsPrimitive = string | number | boolean | null | undefined;

interface PostHogGlobal {
  capture: (eventName: string, properties?: Record<string, AnalyticsPrimitive>) => void;
  identify?: (distinctId: string) => void;
}

type MetaPixelGlobal = (
  command: "track" | "init",
  eventName: string,
  params?: Record<string, AnalyticsPrimitive>
) => void;

type AnalyticsWindow = Window & {
  posthog?: PostHogGlobal;
  fbq?: MetaPixelGlobal;
};

const ANON_ID_STORAGE_KEY = "hk_anon_distinct_id";

// Keys that must never leave the app into third-party analytics stores.
const FORBIDDEN_PII_KEYS = new Set([
  "phone",
  "whatsapp",
  "whatsapp_number",
  "owner_whatsapp",
  "payout_number",
  "email",
  "name",
  "user_name",
  "owner_name",
  "password",
  "token",
]);

// Matches ASCII or Bengali BD mobile numbers so phone strings are never sent in property values.
const BD_PHONE_IN_VALUE_REGEX = /(?:\+?88)?01[3-9]\d{8}|[০-৯]{11,13}/;

/**
 * Strips any forbidden PII keys or Bangladeshi phone number patterns from event properties.
 *
 * @param properties - Strongly typed event payload.
 * @returns Sanitized shallow dictionary safe for PostHog / Meta Pixel transmission.
 */
export function sanitizeAnalyticsProperties(
  properties: Record<string, AnalyticsPrimitive>
): Record<string, AnalyticsPrimitive> {
  const sanitized: Record<string, AnalyticsPrimitive> = {};

  for (const [key, value] of Object.entries(properties)) {
    if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
      continue;
    }
    if (value === undefined) {
      continue;
    }
    if (typeof value === "string" && BD_PHONE_IN_VALUE_REGEX.test(value)) {
      continue;
    }
    sanitized[key] = value;
  }

  return sanitized;
}

function getOrCreateAnonymousDistinctId(): string {
  if (typeof window === "undefined") return "server";

  try {
    const existing = window.localStorage.getItem(ANON_ID_STORAGE_KEY);
    if (existing) return existing;

    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `anon_${crypto.randomUUID()}`
        : `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

    window.localStorage.setItem(ANON_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    // Private browsing or blocked storage in FB/IG WebViews falls back cleanly.
    return "anon_ephemeral";
  }
}

function dispatchPostHogHttpCapture(
  eventName: string,
  properties: Record<string, AnalyticsPrimitive>,
  distinctId: string
): void {
  const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!posthogKey) return;

  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com").replace(
    /\/+$/,
    ""
  );
  const endpoint = `${host}/capture/`;

  const body = JSON.stringify({
    api_key: posthogKey,
    event: eventName,
    distinct_id: distinctId,
    properties: {
      ...properties,
      ...(typeof window !== "undefined" ? { $current_url: window.location.href } : {}),
    },
    timestamp: new Date().toISOString(),
  });

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const blob = new Blob([body], { type: "application/json" });
    const queued = navigator.sendBeacon(endpoint, blob);
    if (queued) return;
  }

  if (typeof fetch === "function") {
    void fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  }
}

/**
 * Links client-side PostHog telemetry to an opaque internal user UUID (never a phone number or name).
 * Safe no-op when PostHog is unconfigured or blocked.
 *
 * @param opaqueUserId - Internal `users.id` UUID.
 */
export function identifyAnonymousUser(opaqueUserId: string): void {
  if (typeof window === "undefined") return;
  if (!opaqueUserId || BD_PHONE_IN_VALUE_REGEX.test(opaqueUserId)) return;

  try {
    const win = window as AnalyticsWindow;
    win.posthog?.identify?.(opaqueUserId);
  } catch {
    // Analytics must never interrupt user flows.
  }
}

/**
 * Tracks a strongly typed HealthyKhai analytics event to PostHog (SDK or HTTP `/capture/`),
 * and automatically fires the Meta Pixel `Lead` conversion event when `whatsapp_reveal_completed` occurs.
 *
 * @param event - Canonical event name from `docs/02-PRD.md` (§4).
 * @param properties - Typed event properties (PII keys/values are automatically stripped).
 */
export function trackEvent<K extends AnalyticsEventName>(
  event: K,
  properties: AnalyticsEventMap[K]
): void {
  if (typeof window === "undefined") return;

  try {
    const win = window as AnalyticsWindow;
    const cleanProps = sanitizeAnalyticsProperties(
      properties as Record<string, AnalyticsPrimitive>
    );

    if (win.posthog?.capture) {
      win.posthog.capture(event, cleanProps);
    } else {
      dispatchPostHogHttpCapture(event, cleanProps, getOrCreateAnonymousDistinctId());
    }

    // PRD §4: Fire Meta standard `Lead` conversion simultaneously with `whatsapp_reveal_completed`.
    if (event === "whatsapp_reveal_completed" && typeof win.fbq === "function") {
      const revealProps = properties as AnalyticsEventMap["whatsapp_reveal_completed"];
      win.fbq("track", "Lead", {
        content_name: revealProps.kitchen_name ?? revealProps.kitchen_id,
        content_category: revealProps.area_slug,
      });
    }
  } catch {
    // Never allow adblockers or WebView restrictions to break marketplace interactions.
  }
}

/**
 * Sends a server-side PostHog event using an opaque `distinctId` (e.g. `users.id` UUID).
 * Never throws and cleanly no-ops when `NEXT_PUBLIC_POSTHOG_KEY` is unset.
 *
 * @param event - Canonical event name from `docs/02-PRD.md` (§4).
 * @param distinctId - Opaque user UUID or `"server"`.
 * @param properties - Typed event properties (PII stripped).
 */
export async function trackServerEvent<K extends AnalyticsEventName>(
  event: K,
  distinctId: string,
  properties: AnalyticsEventMap[K]
): Promise<void> {
  const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!posthogKey) return;

  const safeDistinctId =
    distinctId && !BD_PHONE_IN_VALUE_REGEX.test(distinctId) ? distinctId : "server_anon";
  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com").replace(
    /\/+$/,
    ""
  );
  const cleanProps = sanitizeAnalyticsProperties(
    properties as Record<string, AnalyticsPrimitive>
  );

  try {
    await fetch(`${host}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: posthogKey,
        event,
        distinct_id: safeDistinctId,
        properties: cleanProps,
        timestamp: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
  } catch {
    // Server telemetry must never fail API requests.
  }
}
