# HealthyKhai (by Ojon) — MVP Update 1 (`MVP-UPDATE-1.md`)

> **Date:** December 18, 2026  
> **Scope:** Post-baseline additions, design/brand refinements, and locked Phase 2 architectural extensions added on top of the original planning documents (`docs/02-SRS-AND-SCALABLE-ARCHITECTURE.md`, `docs/02-PRD.md`, `docs/03-TRD.md`, `docs/04-DATABASE-RLS.md`, `docs/01-BRANDING-DESIGN.md`).

---

## 1. Executive Summary: Active MVP vs. Locked Upcoming Features

HealthyKhai (`healthykhaibd.com`, featuring the **Ojon** health engine) ships for Phase 1 launch with a fast, zero-commission, zero-escrow discovery and retention loop, while pre-building and **feature-flag locking** three Phase 2 expansion workflows so they cannot accidentally activate in production before launch readiness:

| Area | Status in Phase 1 MVP | Implementation & Guard |
| :--- | :--- | :--- |
| Animated Kitchen Listings, Filters & Area Voting (`/`, `/dhaka/[area]`, `/kitchen/[slug]`) | **ACTIVE** | Public ISR (`revalidate = 300`), explicit `PublicKitchenDTO` projections, zero phone leakage before reveal |
| Interactive Ojon Weight Dial, Habit Quiz & 9:16 PNG Card (`/`, `/ojon`) | **ACTIVE** | `OjonHeroDial` (`38–130 kg`), `HabitQuiz` + `ShareableScoreCard` (`1080×1920` dynamic `html-to-image`, zero PII) |
| Basic Calorie Tracker & Health Insights (`/calories`) | **ACTIVE** | 91 Deshi foods (`deshi-foods.json`), `MacroRing`, guest `localStorage` + signed-in `/api/calories/log` sync |
| 3-Mode Diet Plans (`/diet`) | **ACTIVE** | Option 1 private upload (`private-uploads`, 60s signed URL), Option 2 zero-cost Deshi blueprint + prompt + optional Gemini Flash fallback, Option 3 Coach Directory |
| Verified Photo Reviews & HealthyWallet (`/review/[kitchenSlug]`, `/wallet`) | **ACTIVE** | Magic-byte + EXIF strip, `photo_sha256` dedupe, `1/kitchen/7d` & `3/wk` velocity caps, immutable `wallet_ledger`, atomic `request_wallet_redemption` RPC |
| Kitchen Application & Admin Approval (`/list-your-kitchen`, `/admin`) | **ACTIVE** | Self-apply draft (`is_active = false`, `agreement_signed_at`), admin approval (`Pending Applications` filter + `Approve & Go Live`), 60s signed receipt viewer |
| **Seller Inventory Management** (`/seller` + `/api/seller/inventory`) | **LOCKED (Upcoming · Phase 2)** | `UPCOMING_FEATURE_FLAGS.sellerInventory = false` → HTTP `423 FEATURE_LOCKED_UPCOMING` |
| **Consumer Weekly/Monthly Custom-Date Subscriptions** (`/subscriptions` + `/api/subscriptions`) | **LOCKED (Upcoming · Phase 2)** | `UPCOMING_FEATURE_FLAGS.customSubscriptions = false` → HTTP `423 FEATURE_LOCKED_UPCOMING` |
| **Seller Self-Serve Profile & Menu Portal** (`/seller` + `/api/seller/profile`) | **LOCKED (Upcoming · Phase 2)** | `UPCOMING_FEATURE_FLAGS.sellerSelfPortal = false` → HTTP `423 FEATURE_LOCKED_UPCOMING` |

---

## 2. Updates to PRD (`docs/02-PRD.md`) & SRS (`docs/02-SRS-AND-SCALABLE-ARCHITECTURE.md`)

### 2.1 Feature Flag Locking Contract (`src/lib/feature-flags.ts`)
* Introduced `UPCOMING_FEATURE_FLAGS` (`sellerInventory`, `customSubscriptions`, `sellerSelfPortal`), all defaulting strictly to `false` (`status: "upcoming"`).
* On Vercel production (`process.env.VERCEL === "1"` and `NODE_ENV === "production"`), upcoming flags stay locked (`false`) even if env flags are misconfigured, guaranteeing zero accidental exposure of incomplete Phase 2 checkout/inventory flows.
* Locked API endpoints immediately return **HTTP `423 Locked`** with `{ ok: false, error: "FEATURE_LOCKED_UPCOMING", phase: "Phase 2" }` and `Cache-Control: no-store`.

### 2.2 New Flow A — Seller Inventory Management (Locked · Phase 2)
* **Files:** `src/modules/_future_stubs/seller-inventory/{calculator.ts,schemas.ts,components/LockedSellerPortalClient.tsx}`, `src/app/seller/page.tsx`, `src/app/api/seller/inventory/route.ts`.
* **Capabilities Designed & Previewed:**
  * **Order Volume & Capacity Tracking:** Daily batch counts (`orders_count` vs `max_boxes`) across `breakfast`, `lunch`, and `dinner` slots.
  * **Delivery Schedule ("When to Deliver"):** Time-window grouping (e.g., `12:30 PM – 1:15 PM`, `7:30 PM – 8:15 PM`) with prep status (`scheduled`, `prepping`, `dispatched`, `completed`).
  * **Smart Bazar / Ingredient Shopping List ("What to Buy"):** Deterministic BOM calculator (`computeDailyInventoryPlan`) multiplying scheduled box orders by `menu_item_ingredients.qty_per_serving`, subtracting `kitchen_ingredients.stock_qty`, and summing estimated daily procurement BDT (`totalBazarCostBdt`).

### 2.3 New Flow B — Consumer Weekly & Monthly Custom-Date Subscriptions (Locked · Phase 2)
* **Files:** `src/modules/_future_stubs/subscriptions/{calculator.ts,schemas.ts,components/LockedSubscriptionPreview.tsx}`, `src/app/subscriptions/page.tsx`, `src/app/api/subscriptions/route.ts`, subtle locked pill in `src/modules/kitchens/components/MenuSection.tsx`.
* **Capabilities Designed & Previewed:**
  * **Plan Cadence:** `weekly` (7 days) or `monthly` (30 days) across `lunch`, `dinner`, or `both` slots.
  * **Custom Delivery Calendar:** Pure `buildCustomDateSubscriptionPlan` planner supporting custom active weekdays, explicit `skipped_dates` (pause/skip individual days), active meal-day count, and direct-to-kitchen BDT estimate without activating online cart escrow in MVP.

### 2.4 Corrected Flow C — Kitchen Profile Creation & Admin Approval Flow
* **Clarified 3-Stage Lifecycle:**
  1. **Seller Self-Application (MVP Active):** `/list-your-kitchen` saves a `is_active = false`, `verification_tier = "listed"` draft with mandatory `agreement_signed_at` timestamp and locked `kitchen_contacts` row.
  2. **Admin Direct Creation & Approval (MVP Active):** `/admin` (`AdminDashboard.tsx`) now includes a dedicated **`Pending Applications`** filter badge and 1-click **`Approve & Go Live`** action (`PATCH /api/admin/kitchens/[id]`), alongside direct admin kitchen creation (`POST /api/admin/kitchens`).
  3. **Seller Self-Serve Post-Approval Portal (Locked · Phase 2):** `/seller` + `POST/PATCH /api/seller/profile` allow verified kitchen owners (`kitchen_owners.approved_at IS NOT NULL`) to edit their own menu items and inventory in Phase 2, currently locked behind `UPCOMING_FEATURE_FLAGS.sellerSelfPortal`.

---

## 3. Updates to Database & RLS (`docs/04-DATABASE-RLS.md`)

### 3.1 Migration `004_harden_recalc_trigger_execute.sql`
* Revoked direct `EXECUTE` privilege on trigger function `public.recalc_kitchen_stats()` from `PUBLIC`, `anon`, and `authenticated`, resolving Supabase Security Advisor lints `0028` and `0029`.

### 3.2 Migration `005_upcoming_locked_phase2_features.sql`
Added 5 strictly RLS-protected Phase 2 tables in `supabase/migrations/005_upcoming_locked_phase2_features.sql` (and mirrored in `src/lib/supabase/types.ts`):
1. `public.kitchen_owners` (`user_id`, `kitchen_id`, `role`, `approved_by_admin_id`, `approved_at`) — maps verified users to approved kitchens; writes restricted to `service_role`.
2. `public.kitchen_inventory_batches` (`kitchen_id`, `batch_date`, `delivery_slot`, `delivery_window_label`, `max_boxes`, `orders_count`, `prep_status`).
3. `public.kitchen_ingredients` (`kitchen_id`, `name`, `unit`, `stock_qty`, `reorder_threshold`, `unit_cost_bdt`).
4. `public.menu_item_ingredients` (`menu_item_id`, `ingredient_id`, `qty_per_serving`) — `WITH CHECK` enforces that `ingredient_id` belongs to the same `kitchen_id` as `menu_item_id`.
5. `public.meal_subscriptions` (`user_id`, `kitchen_id`, `plan_type`, `meal_slot`, `start_date`, `end_date`, `custom_dates`, `skipped_dates`, `status`, `estimated_total_bdt`).
* **Security Proof:** `ENABLE ROW LEVEL SECURITY` + `REVOKE ALL FROM PUBLIC, anon` applied on all 5 tables; verified live against Supabase (`pkwkqieexzjosrkmktrm`) where `anon` requests return `401` and Supabase Security Advisor shows 0 warnings/errors.

### 3.3 Migration `006_storage_buckets_and_policies.sql`
* Provisioned `public-media` (`public = true`, `3MB` cap, JPEG/PNG/WebP) and `private-uploads` (`public = false`, `5MB` cap, JPEG/PNG/WebP/PDF) in live Supabase Storage.

---

## 4. Updates to TRD (`docs/03-TRD.md`) & Design System (`docs/01-BRANDING-DESIGN.md`)

### 4.1 Official Brand Logo & App Icons (`HealthyKhai-logo-high-res/`)
* Replaced `[LOGO_SVG_TBD]` placeholders in `TopNav.tsx`, `OjonHeroDial.tsx` mobile header, `ShareableScoreCard.tsx`, and `opengraph-image.tsx` (`src/lib/brand-og.ts`) using official transparent PNG assets copied into `public/brand/` plus `src/app/icon.png`, `src/app/apple-icon.png`, and `public/favicon.ico`.
* Preserved `HealthyKhai` as the top-level brand across headers and framed `Ojon ওজন` as HealthyKhai's internal health engine.

### 4.2 Design Guideline v1 WCAG AA & Visual Craft Updates
* **WCAG Contrast Corrections (`src/app/globals.css` & UI components):**
  * Small orange/terracotta badges & labels use `#9A3412` on `#FFF7ED` (`6.9:1`) instead of small `#EA580C` text (`3.6:1`).
  * Small green badges use `#065F46` on `#ECFDF5` instead of small `#10B981` text (`2.5:1`).
  * Secondary/caption ink on Warm Alabaster `#FAF9F6` uses `#4B5953` (`7.1:1`) instead of `#6B7872` (`4.4:1`).
* **Typography & Motion:** Added `Bricolage Grotesque` (`--font-bricolage`) in `src/app/layout.tsx` for Ojon Score story cards, fixed `<MacroRing />` 2-line metric tiles (`Calories` / `Protein` never truncate), added GPU-composited `SPRING_SNAPPY` entrance animations on `KitchenCard.tsx`, and enforced "punctuation, never wallpaper" (single gradient hero display & single primary gradient CTA per screen).

### 4.3 Security Headers, CI & Automation (`T-22` – `T-24`)
* `next.config.ts`: Added strict `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and scoped `images.remotePatterns`.
* `.github/workflows/ci.yml`: Added Node 22 PR/push gate running `lint`, `typecheck`, `test`, `NEXT_PUBLIC_` secret scan, `npm audit`, `build`, and `mobile-390` Playwright E2E.
* `automation/`: Exported `n8n-36h-review-knock.json`, `n8n-weekly-kitchen-report.json`, and `n8n-daily-reels-assistant.json` paired with `POST /api/webhooks/n8n/followup`.

---

## 5. Remaining Manual Founder Gates (`T-25` Launch Checklist)
1. **Replace `[TBD]` Environment & Launch Placeholders:** `[OFFICIAL_WHATSAPP_NUMBER_TBD]`, `[OFFICIAL_FB_PAGE_URL_TBD]`, `[COOP_AD_PRICE_TBD]`, `[DEMO_DISCOUNT_STANDARD_TBD]`, `SESSION_SECRET`, `WEBHOOK_SHARED_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
2. **Replace `[SAMPLE]` Seed Records:** Delete `[SAMPLE] Fit Tiffin Mirpur` & `[SAMPLE] Coach Arafat`, insert real tasted Dhaka kitchens & verified coaches, and promote founder WhatsApp account to `role = 'admin'`.
3. **Production Deployment & DNS:** Configure Vercel environment variables, connect `healthykhaibd.com`, verify Meta Sharing Debugger OG cards, import `automation/n8n-*.json` into n8n, and run final 10-point Dhaka 4G Facebook in-app browser smoke test.
