/**
 * `POST /api/kitchens/apply` — Public kitchen self-onboarding endpoint that validates
 * Dhaka home-kitchen applications, persists inactive drafts (`is_active: false`,
 * `verification_tier: "listed"`, `agreement_signed_at`) plus locked `kitchen_contacts`
 * and starter `menu_items` via `service_role`, and dispatches a non-blocking admin alert.
 *
 * Implements docs/02-PRD.md (Story 6.1), docs/04-DATABASE-RLS.md (§1.2, §3),
 * docs/06-SECURITY-ANTIFRAUD.md (§2.2), and AGENTS.md (§1.1, §4.1–§4.3).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import {
  RATE_LIMIT_PRESETS,
  checkCompositeRateLimit,
  getClientIpHash,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { isHoneypotTriggered } from "@/modules/auth/schemas";
import {
  buildKitchenDraftSlug,
  kitchenApplySchema,
  type KitchenApplyInput,
  type OfflineKitchenDraftRecord,
} from "@/modules/kitchens/schemas";

const DEFAULT_HERO_IMAGE_URL = "/images/sample-meal-1.svg";
const DEFAULT_ORDER_INSTRUCTIONS =
  "Message on WhatsApp with your HealthyKhai Demo Code and delivery address.";
const ADMIN_WEBHOOK_TIMEOUT_MS = 2500;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

type GlobalWithOfflineKitchenDrafts = typeof globalThis & {
  __hkOfflineKitchenDrafts?: OfflineKitchenDraftRecord[];
};

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Returns the process-local offline dev/CI draft kitchen store.
 * Guarded strictly by `!hasAdminSupabaseEnv() && process.env.VERCEL !== "1"` at call site
 * so production deployments never silently persist applications to ephemeral memory.
 */
function getOfflineDraftStore(): OfflineKitchenDraftRecord[] {
  const g = globalThis as GlobalWithOfflineKitchenDrafts;
  if (!g.__hkOfflineKitchenDrafts) {
    g.__hkOfflineKitchenDrafts = [];
  }
  return g.__hkOfflineKitchenDrafts;
}

/**
 * Builds normalized `menu_items` insert rows from either structured `starterMenuItems`
 * or a free-text `sampleMenuSummary` fallback so every draft kitchen starts with at least
 * one menu entry ready for admin taste-check review.
 */
function buildStarterMenuRows(
  kitchenId: string,
  input: KitchenApplyInput
): Array<Database["public"]["Tables"]["menu_items"]["Insert"]> {
  if (input.starterMenuItems.length > 0) {
    return input.starterMenuItems.map((item) => ({
      kitchen_id: kitchenId,
      name: item.name,
      description: item.description ?? null,
      category: item.category,
      price_bdt: item.priceBdt,
      calories_est: item.caloriesEst ?? null,
      protein_g_est: item.proteinGEst ?? null,
      image_url: null,
      is_available: true,
    }));
  }

  return [
    {
      kitchen_id: kitchenId,
      name: input.demoPrice
        ? "First-Time Demo Healthy Box"
        : "Signature Homemade Meal Box",
      description: input.sampleMenuSummary ?? null,
      category: input.demoPrice ? "demo" : "daily",
      price_bdt: input.demoPrice ?? input.minMealPrice,
      calories_est: null,
      protein_g_est: null,
      image_url: null,
      is_available: true,
    },
  ];
}

/**
 * Fires a non-blocking admin notification webhook (`N8N_ADMIN_ALERT_WEBHOOK_URL`)
 * with `X-HK-Webhook-Secret` and a 2.5s timeout so Dhaka kitchen owners receive an
 * immediate `201` confirmation even if the automation endpoint is cold-starting.
 *
 * Why no phone number in payload: admins review locked owner WhatsApp numbers directly
 * inside the authenticated `/admin` panel backed by `kitchen_contacts`.
 */
function dispatchAdminApplicationAlert(payload: {
  kitchenId: string;
  slug: string;
  name: string;
  areaSlugs: readonly string[];
  minMealPrice: number;
  demoPrice: number | null;
  hasDemoOffer: boolean;
  dietTags: readonly string[];
  deliverySlots: readonly string[];
  menuItemCount: number;
  agreementSignedAt: string;
}): void {
  const webhookUrl = process.env.N8N_ADMIN_ALERT_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const webhookSecret = process.env.WEBHOOK_SHARED_SECRET?.trim();
  if (webhookSecret) {
    headers["X-HK-Webhook-Secret"] = webhookSecret;
  }

  try {
    void fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        event: "kitchen_application_submitted",
        ...payload,
      }),
      signal: AbortSignal.timeout(ADMIN_WEBHOOK_TIMEOUT_MS),
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) {
          console.warn(
            `[api/kitchens/apply] Admin alert webhook returned HTTP ${res.status} (non-blocking).`
          );
        }
      })
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : "unknown error";
        console.warn(
          `[api/kitchens/apply] Admin alert webhook failed (non-blocking): ${reason}`
        );
      });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.warn(
      `[api/kitchens/apply] Admin alert webhook setup error (non-blocking): ${reason}`
    );
  }
}

/**
 * Handles public Dhaka kitchen applications (`POST /api/kitchens/apply`).
 * Returns `201 { ok: true, data: { kitchenId, slug, status: "pending_review" } }`
 * and NEVER echoes back raw `kitchen_contacts` fields (WhatsApp/FB/IG links).
 */
export async function POST(request: Request): Promise<NextResponse> {
  // 1. Enforce 3 req / hour / IP hash sliding-window rate limit (`docs/06-SECURITY-ANTIFRAUD.md` §2.2).
  const rateLimit = await checkCompositeRateLimit([
    {
      rule: RATE_LIMIT_PRESETS.kitchenApply,
      identifier: getClientIpHash(request),
    },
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
            "Onk beshi application pathano hoyeche — ektu por abar try korun.",
        },
      },
      { status: 429, headers: responseHeaders }
    );
  }

  // 2. Parse JSON request body safely.
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  // 3. Honeypot check BEFORE validation: bots get a silent 200 OK with zero DB writes or alerts.
  if (isHoneypotTriggered(rawBody)) {
    return NextResponse.json(
      {
        ok: true,
        data: {
          kitchenId: null,
          slug: null,
          status: "pending_review" as const,
        },
      },
      { status: 200, headers: responseHeaders }
    );
  }

  // 4. Validate all fields, BD WhatsApp normalization, https:// social URLs, and agreement checkbox.
  const parsed = kitchenApplySchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "form";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            firstIssue?.message ??
            "Please double-check your kitchen application details.",
          fieldErrors,
        },
      },
      { status: 400, headers: responseHeaders }
    );
  }

  const data = parsed.data;
  const slug = buildKitchenDraftSlug(data.name, randomBytes(3).toString("hex"));
  const agreementSignedAt = new Date().toISOString();
  const orderInstructions =
    data.orderInstructions ?? DEFAULT_ORDER_INSTRUCTIONS;
  const resolvedDemoPrice = data.demoPrice ?? null;
  const resolvedDemoOfferText =
    data.demoOfferText ??
    (resolvedDemoPrice !== null ? `First Demo: ৳${resolvedDemoPrice}` : null);

  // 5. Persist inactive draft (`is_active: false`) + locked contact + starter menu item(s).
  // Strictly allow the offline dev/CI store ONLY when Supabase admin credentials are unset outside Vercel prod.
  if (!hasAdminSupabaseEnv()) {
    if (process.env.VERCEL === "1") {
      console.error(
        "[api/kitchens/apply] Missing Supabase service-role credentials in Vercel production."
      );
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "SERVICE_UNAVAILABLE",
            message:
              "Kitchen applications are temporarily unavailable. Please try again shortly.",
          },
        },
        { status: 503, headers: responseHeaders }
      );
    }

    const kitchenId = randomUUID();
    const menuRows = buildStarterMenuRows(kitchenId, data);

    const draftRecord: OfflineKitchenDraftRecord = {
      kitchen: {
        id: kitchenId,
        slug,
        name: data.name,
        tagline: data.tagline,
        description: data.description,
        hero_image_url: DEFAULT_HERO_IMAGE_URL,
        area_slugs: [...data.areaSlugs],
        min_meal_price: data.minMealPrice,
        demo_price: resolvedDemoPrice,
        demo_offer_text: resolvedDemoOfferText,
        diet_tags: [...data.dietTags],
        delivery_slots: [...data.deliverySlots],
        verification_tier: "listed",
        agreement_signed_at: agreementSignedAt,
        is_active: false,
        created_at: agreementSignedAt,
      },
      contact: {
        kitchen_id: kitchenId,
        whatsapp_number: data.ownerWhatsapp,
        fb_page_url: data.fbPageUrl ?? null,
        instagram_url: data.instagramUrl ?? null,
        order_instructions: orderInstructions,
      },
      menuItems: menuRows.map((item) => ({
        id: randomUUID(),
        kitchen_id: kitchenId,
        name: item.name,
        description: item.description ?? null,
        category: item.category,
        price_bdt: item.price_bdt,
        calories_est: item.calories_est ?? null,
        protein_g_est: item.protein_g_est ?? null,
        is_available: true,
      })),
    };

    getOfflineDraftStore().push(draftRecord);

    dispatchAdminApplicationAlert({
      kitchenId,
      slug,
      name: data.name,
      areaSlugs: data.areaSlugs,
      minMealPrice: data.minMealPrice,
      demoPrice: resolvedDemoPrice,
      hasDemoOffer: Boolean(resolvedDemoPrice || resolvedDemoOfferText),
      dietTags: data.dietTags,
      deliverySlots: data.deliverySlots,
      menuItemCount: menuRows.length,
      agreementSignedAt,
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          kitchenId,
          slug,
          status: "pending_review" as const,
        },
      },
      { status: 201, headers: responseHeaders }
    );
  }

  try {
    const supabaseAdmin = createSupabaseAdminClient();

    // Always force `is_active: false` and `verification_tier: "listed"` server-side so
    // no public caller can self-publish or spoof a `HealthyKhai Tasted` badge before review.
    const { data: insertedKitchen, error: kitchenError } = await supabaseAdmin
      .from("kitchens")
      .insert({
        slug,
        name: data.name,
        tagline: data.tagline,
        description: data.description,
        hero_image_url: DEFAULT_HERO_IMAGE_URL,
        area_slugs: data.areaSlugs,
        min_meal_price: data.minMealPrice,
        demo_price: resolvedDemoPrice,
        demo_offer_text: resolvedDemoOfferText,
        diet_tags: data.dietTags,
        delivery_slots: data.deliverySlots,
        verification_tier: "listed",
        agreement_signed_at: agreementSignedAt,
        is_active: false,
      })
      .select("id, slug")
      .single();

    if (kitchenError || !insertedKitchen) {
      console.error(
        "[api/kitchens/apply] Failed to insert draft kitchen:",
        kitchenError?.message
      );
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message:
              "Application save korte ektu shomossha hoyeche — ektu por abar try korun.",
          },
        },
        { status: 500, headers: responseHeaders }
      );
    }

    // Store owner WhatsApp and social URLs exclusively inside the locked `kitchen_contacts` vault.
    const { error: contactError } = await supabaseAdmin
      .from("kitchen_contacts")
      .insert({
        kitchen_id: insertedKitchen.id,
        whatsapp_number: data.ownerWhatsapp,
        fb_page_url: data.fbPageUrl ?? null,
        instagram_url: data.instagramUrl ?? null,
        order_instructions: orderInstructions,
      });

    if (contactError) {
      // Best-effort rollback so we never leave an orphaned draft kitchen without owner contact.
      await supabaseAdmin.from("kitchens").delete().eq("id", insertedKitchen.id);
      console.error(
        "[api/kitchens/apply] Failed to insert locked kitchen_contacts:",
        contactError.message
      );
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message:
              "Application save korte ektu shomossha hoyeche — ektu por abar try korun.",
          },
        },
        { status: 500, headers: responseHeaders }
      );
    }

    const menuRows = buildStarterMenuRows(insertedKitchen.id, data);
    const { error: menuError } = await supabaseAdmin
      .from("menu_items")
      .insert(menuRows);

    if (menuError) {
      // ON DELETE CASCADE on `kitchen_contacts` cleans up contact row automatically.
      await supabaseAdmin.from("kitchens").delete().eq("id", insertedKitchen.id);
      console.error(
        "[api/kitchens/apply] Failed to insert starter menu_items:",
        menuError.message
      );
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "DATABASE_ERROR",
            message:
              "Application save korte ektu shomossha hoyeche — ektu por abar try korun.",
          },
        },
        { status: 500, headers: responseHeaders }
      );
    }

    dispatchAdminApplicationAlert({
      kitchenId: insertedKitchen.id,
      slug: insertedKitchen.slug,
      name: data.name,
      areaSlugs: data.areaSlugs,
      minMealPrice: data.minMealPrice,
      demoPrice: resolvedDemoPrice,
      hasDemoOffer: Boolean(resolvedDemoPrice || resolvedDemoOfferText),
      dietTags: data.dietTags,
      deliverySlots: data.deliverySlots,
      menuItemCount: menuRows.length,
      agreementSignedAt,
    });

    // Strictly return only non-sensitive draft confirmation metadata (zero contact echo).
    return NextResponse.json(
      {
        ok: true,
        data: {
          kitchenId: insertedKitchen.id,
          slug: insertedKitchen.slug,
          status: "pending_review" as const,
        },
      },
      { status: 201, headers: responseHeaders }
    );
  } catch (error) {
    console.error("[api/kitchens/apply] Unexpected error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message:
            "Application save korte ektu shomossha hoyeche — ektu por abar try korun.",
        },
      },
      { status: 500, headers: responseHeaders }
    );
  }
}
