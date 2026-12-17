# HealthyKhai -> Ojon Ecosystem — Post-MVP Expansion Roadmap (`10-POST-MVP-ROADMAP.md`)

**Document ID:** `docs/10-POST-MVP-ROADMAP.md`\
**Version:** 1.1 (Phase 2 & Phase 3 Zero-Downtime Modular Blueprint)\
**Date:** December 17, 2026\
**Dependencies:** `docs/02-PRD.md`, `docs/03-TRD.md`, `docs/04-DATABASE-RLS.md`, `TASKS.md`

---

## 1. Modular Ecosystem Expansion Architecture

Phase 1 ships with strict `src/modules/` domain isolation (`docs/03-TRD.md`) and a polymorphic `lead_reveals(target_type, target_id)` engine (`docs/04-DATABASE-RLS.md`). Because of those two boundaries, **four revenue and retention verticals** plug in sequentially without modifying Phase 1 discovery, checkout-free WhatsApp reveals, or HealthyWallet ledger flows.

```mermaid
flowchart LR
    Core["Phase 1 Core: HealthyKhai Discovery + Ojon Profile + WhatsApp Lead Gate + Wallet Ledger"]

    Core --> V1["Phase 2A: Verified Partner Portal & Recurring Kitchen Tiers (৳1,500-৳3,000/mo)"]
    Core --> V2["Phase 2B: Fitness Roadmap Engine (Hostel/Home/Gym AI + Coach Splits + Streaks)"]
    Core --> V3["Phase 3A: Local Dhaka Gym QR Network (Trackable Member Discounts + Split)"]
    Core --> V4["Phase 3B: In-App Health & Gym Gear Store (Scales, Bands, Protein, Meal Boxes)"]

    V1 --> Um["Unified Umbrella: Ojon — Bangladesh Everyday Health Ecosystem"]
    V2 --> Um
    V3 --> Um
    V4 --> Um
```

### 1.1 `src/modules/` Promotion Map (Zero Refactoring of Phase 1)

| Module Directory | Phase 1 Status | Phase 2–3 Activation Behavior | Phase 1 Modules Touched? |
| :--- | :--- | :--- | :--- |
| `src/modules/partner-portal/` | New in Phase 2A | Reads `kitchens` (`owner_user_id`), `lead_reveals`, `reviews`, and `ad_pool_cycles` for `/partner` | **None** (read-only queries + additive subscription table) |
| `src/modules/fitness-roadmap/` | Stubbed in `_future_stubs/` | Moves to `src/modules/fitness-roadmap/`, reads `ojon_profiles`, writes `fitness_plans` & `habit_checkins` | **None** (adds `/fitness` route + optional Ojon Card streak badge) |
| `src/modules/gym-partners/` | Stubbed in `_future_stubs/` | Moves to `src/modules/gym-partners/`, reads `gym_partners`, sets `?ref=GYM-*` attribution cookie | **None** (passes optional `gym_partner_id` to `lead_reveals`) |
| `src/modules/store/` | Stubbed in `_future_stubs/` | Moves to `src/modules/store/`, reads `products`, unlocks `product_contacts` via reveal gate | **None** (adds `/shop` route + 6th nav item behind feature flag) |

### 1.2 Polymorphic `lead_reveals` & `RevealWhatsAppSheet` Extension Contract

Phase 1 already defines `lead_reveals.target_type IN ('kitchen', 'coach', 'product')` and `kitchen_contacts` / `coach_contacts` locked vaults:

1. **Preserve Phase 1 Endpoint Untouched:** `POST /api/kitchens/[id]/reveal` continues serving Phase 1 kitchen and coach reveals with zero breaking changes to callers or Playwright tests (`08-qa-and-bugfix-playbook.md`).
2. **Unified Polymorphic Dispatcher (`POST /api/leads/reveal`):** New Phase 2–3 verticals (e.g., `/shop` products) call `POST /api/leads/reveal` with `{ targetType, targetId, areaSlug?, utmSource? }`. A pure server dispatcher routes `targetType`:
   * `'kitchen'` -> queries `kitchen_contacts` (`service_role` only)
   * `'coach'` -> queries `coach_contacts` (`service_role` only)
   * `'product'` -> queries `product_contacts` (`service_role` only)
   * All three share the identical Upstash rate limiter, `hk_session` verification, `lead_reveals` insert, `demo_code` generator, `gym_partner_id` cookie attribution, and n8n follow-up hook.
3. **UI Reuse:** `RevealWhatsAppSheet` accepts `targetType: 'kitchen' | 'coach' | 'product'` and swaps only the label/disclaimer copy while keeping the Facebook in-app browser Copy fallback intact.

### 1.3 Data-Driven Activation Gates (Build Only When Traction Justifies It)

| Vertical | Exact Trigger Metric Before Coding | Primary Monetization Lever |
| :--- | :--- | :--- |
| **Phase 2A: Verified & Featured Kitchen Tiers** | `>= 10` active Dhaka kitchens averaging `>= 20` weekly WhatsApp reveals each | Recurring monthly subscription (`৳1,500–৳3,000/mo`) + managed Co-Op Ad fee |
| **Phase 2B: Fitness Roadmap & Streaks** | `>= 500` completed Ojon Profiles & strong repeat opens on `/diet` and `/calories` | Online coach referral split (`15%–20%`) + daily retention |
| **Phase 3A: Local Gym QR Collabs** | `>= 3` Dhaka clusters with `>= 4` verified kitchens ready to fulfill gym-member demos | Per-subscriber referral fee shared with local gyms (`Dhanmondi`, `Mirpur`, `Uttara`, `Banani`) |
| **Phase 3B: In-App Health & Gear Marketplace** | `>= 1,500` verified WhatsApp users & active community trust | Affiliate / direct vendor lead fees (`target_type='product'`) + featured listings |

---

## 2. Detailed Vertical Specifications

### 2.1 Phase 2A: Verified Partner Portal & Self-Serve Co-Op Ad Dashboard

* **Kitchen Owner Login (`/partner`):** Kitchen owners sign in via their registered WhatsApp number (`users.role = 'kitchen'`, already permitted by Migration 001's `CHECK` constraint) scoped strictly to kitchens where `owner_user_id = (select auth.uid())`. Displays weekly WhatsApp reveals, approved photo reviews, and transparent Co-Op Meta Ad CPL.
* **Verified & Featured Tiers (`kitchens.verification_tier`):**
  * `listed` (Free): Standard directory presence.
  * `tasted` (Free after sample check): Green `HealthyKhai Tasted` badge.
  * `verified_partner` (Paid monthly tier, cluster-capped slots): Top-2 pinned placement in their Dhaka cluster, hygiene & macro-check Reel spotlight, kitchen-funded voucher redemption on `/wallet`, and priority slot in Co-Op Meta Ads.

### 2.2 Phase 2B: Fitness Roadmap Engine & Daily Habit Streaks

* **3-Environment Workout Splits (`src/modules/fitness-roadmap/`):**
  * *Hostel / Mess Bodyweight* (push-up progressions, zero-gear circuits for small rooms)
  * *Home Minimal Gear* (adjustable dumbbells / resistance bands)
  * *Full Local Gym* (Push/Pull/Legs or Upper/Lower tuned to standard Dhaka gym equipment)
* **Same 3-Mode Pattern as `/diet`:** (1) Upload existing routine, (2) Zero-cost local progressive roadmap + 1-click Copyable AI Prompt + rate-limited Gemini Flash, (3) Connect with vetted Bangladeshi online fitness coach (`targetType='coach'`).
* **Habit Streaks & Community Polls:** Daily 1-tap check-ins (protein hit, workout done, water) unlock a 30-day streak badge on the `9:16` Ojon Story Card, paired with weekly Bangla/Banglish food/fitness debate polls mirroring the Meme Group & Unofficial Page.

### 2.3 Phase 3A: Local Dhaka Gym Partnership Network

* **In-Gym Physical QR Standees:** Place desk standees inside neighborhood gyms across our 5 Dhaka clusters: *"Gym 20%, Diet 80% — Scan for Exclusive Member Demo Meal Discount near [Gym Area]."*
* **Trackable Attribution (`?ref=GYM-MIRPUR10`):** Captures `gym_partner_id` inside `lead_reveals` and `users.acquired_gym_id`, enabling transparent monthly commission payouts to gym owners and local `/gyms` cross-promotion.

### 2.4 Phase 3B: In-App Health & Gym Gear Marketplace (`src/modules/store/`)

* **Zero-Inventory Marketplace First:** Curate high-demand essentials Dhaka dieters constantly ask about in Facebook groups:
  * Digital kitchen food scales (`৳450–৳750`)
  * Airtight microwave-safe meal-prep containers
  * Resistance bands, pull-up bars, shaker bottles, skipping ropes
  * Vetted sugar-free peanut butter, rolled oats, chia seeds, authentic whey protein vendors
* **Zero-Refactor Reuse:** Connects straight to Migration 001's reserved `products` table, `product_contacts` locked vault, `RevealWhatsAppSheet` (`targetType='product'`), verified photo reviews, and HealthyWallet discount vouchers—exposing a 6th modular **Shop** tab cleanly when enabled.

---

## 3. Additive Zero-Downtime SQL Migration Blueprint (`004_phase2_phase3_expansion.sql`)

Apply only when entering Phase 2. Every statement is strictly **additive** (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) and uses `(select auth.uid())` + `TO authenticated` matching `docs/04-DATABASE-RLS.md` so live Phase 1 traffic experiences zero downtime.

```sql
-- ============================================================================
-- Migration 004: Additive Phase 2 & Phase 3 Expansion Tables (Zero Downtime)
-- ============================================================================

-- 0. Link kitchens to an authenticated owner user for /partner portal RLS scoping
ALTER TABLE public.kitchens
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_kitchens_owner ON public.kitchens(owner_user_id)
  WHERE owner_user_id IS NOT NULL;

-- 1. Paid Verified Partner Tier Subscriptions & Location-Exclusive Deals
CREATE TABLE IF NOT EXISTS public.kitchen_subscriptions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id       UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  tier             TEXT NOT NULL CHECK (tier IN ('verified_partner', 'cluster_featured')),
  cluster_id       TEXT NOT NULL,
  monthly_fee_bdt  INT NOT NULL CHECK (monthly_fee_bdt >= 0),
  starts_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ NOT NULL,
  payment_ref      TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_subs_kitchen ON public.kitchen_subscriptions(kitchen_id, is_active);

-- 2. Fitness Roadmaps & Daily Streak Tracking (Linked to Ojon Profiles)
CREATE TABLE IF NOT EXISTS public.fitness_plans (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  environment  TEXT NOT NULL CHECK (environment IN ('hostel_bodyweight', 'home_minimal', 'full_gym')),
  source_type  TEXT NOT NULL CHECK (source_type IN ('uploaded', 'local_roadmap', 'ai_generated', 'coach_assigned')),
  plan_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fitness_plans_user ON public.fitness_plans(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.habit_checkins (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  checkin_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  hit_protein   BOOLEAN NOT NULL DEFAULT FALSE,
  did_workout   BOOLEAN NOT NULL DEFAULT FALSE,
  hit_water     BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (user_id, checkin_date)
);

-- 3. Local Gym QR Referral Attribution (Additive columns on Phase 1 tables)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS acquired_gym_id UUID REFERENCES public.gym_partners(id) ON DELETE SET NULL;

ALTER TABLE public.lead_reveals
  ADD COLUMN IF NOT EXISTS gym_partner_id UUID REFERENCES public.gym_partners(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_lead_reveals_gym ON public.lead_reveals(gym_partner_id)
  WHERE gym_partner_id IS NOT NULL;

-- 4. Locked Vendor Contacts for In-App Health & Gym Gear Store (Zero-Leak Pattern)
CREATE TABLE IF NOT EXISTS public.product_contacts (
  product_id       UUID PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  whatsapp_number  TEXT NOT NULL CHECK (whatsapp_number ~ '^\+8801[3-9][0-9]{8}$'),
  shop_url         TEXT,
  commission_pct   NUMERIC(5,2) NOT NULL DEFAULT 0.00
);

-- 5. Community Polls & Debates (Bridges Meme Group & Unofficial Page into App)
CREATE TABLE IF NOT EXISTS public.community_polls (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_bn   TEXT NOT NULL,
  options_json  JSONB NOT NULL, -- [{id, label, votes}]
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS across all new tables (deny-by-default)
ALTER TABLE public.kitchen_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fitness_plans         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.habit_checkins        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_contacts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_polls       ENABLE ROW LEVEL SECURITY;

-- Locked vault note: product_contacts intentionally has ZERO anon/authenticated SELECT policies.

-- Public read policies for active Phase 3 stubs & polls
CREATE POLICY "public_read_active_gyms"
  ON public.gym_partners FOR SELECT USING (is_active = TRUE);

CREATE POLICY "public_read_active_products"
  ON public.products FOR SELECT USING (is_active = TRUE);

CREATE POLICY "public_read_active_polls"
  ON public.community_polls FOR SELECT USING (is_active = TRUE);

-- Kitchen owners read only subscriptions belonging to their own kitchen
CREATE POLICY "kitchen_owner_read_own_subscriptions"
  ON public.kitchen_subscriptions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.kitchens k
      WHERE k.id = kitchen_id AND k.owner_user_id = (select auth.uid())
    )
  );

-- Authenticated user policies using (select auth.uid()) to avoid per-row auth evaluation
CREATE POLICY "user_manage_own_fitness"
  ON public.fitness_plans FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "user_manage_own_checkins"
  ON public.habit_checkins FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
```

---

## 4. Phase 2 & Phase 3 Atomic Backlog (`T-26` to `T-40` for `TASKS.md`)

Once Phase 1 (`T-01`–`T-25`) ships cleanly and an activation gate in Section 1.3 is met, append these **15 single-session tasks (`T-26`–`T-40`)** to root `TASKS.md`:

### Milestone 6: Verified Kitchen Portal & Recurring Revenue (`Phase 2A`)

* \[ \] **T-26: Additive Migration `004` & RLS Verification** (`feat/T-26-phase2-schema`) — Apply `004_phase2_phase3_expansion.sql` via Supabase MCP and verify `product_contacts` returns 0 rows to `anon` while Phase 1 tests stay 100% green.
* \[ \] **T-27: Kitchen Partner Role Auth & `/partner` ROI Dashboard** (`feat/T-27-partner-portal`) — Build `src/modules/partner-portal/` and `/partner` showing weekly WhatsApp reveals, demo conversion trend, approved reviews, and Co-Op Ad CPL scoped to `kitchens.owner_user_id`.
* \[ \] **T-28: Verified Partner Tier Pinning & Hygiene Spotlight Badge** (`feat/T-28-verified-tiers`) — Rank `verified_partner` kitchens first in cluster search, render emerald verified badge, and expose self-serve menu price updates (with admin change audit alerts).
* \[ \] **T-29: Self-Serve Co-Op Ad Pool Enrollment & Invoice Proof** (`feat/T-29-coop-ad-selfserve`) — Allow kitchens to opt into next week's Dhaka cluster ad pool and submit bKash contribution reference inside `/partner`.

### Milestone 7: Fitness Roadmaps, Streaks & Community Polls (`Phase 2B`)

* \[ \] **T-30: Hostel/Home/Gym Zero-Cost Workout Roadmap Engine** (`feat/T-30-fitness-roadmap`) — Promote `src/modules/fitness-roadmap/` with 3-environment split builder, copyable AI prompt, and coach connect CTA (`/fitness`).
* \[ \] **T-31: Daily Habit Check-Ins & 30-Day Streak Engine** (`feat/T-31-habit-streaks`) — Add 1-tap daily check-ins (protein/workout/water) synced to `habit_checkins` and render streak badges on the shareable `9:16` Ojon Story Card.
* \[ \] **T-32: In-App Bangla/Banglish Food & Fitness Debate Polls** (`feat/T-32-community-polls`) — Add live weekly debate cards (`"Bhat chara diet possible?"`) on `/` and `/ojon` backed by `community_polls` to drive daily return visits.

### Milestone 8: Local Dhaka Gym QR Partnership Network (`Phase 3A`)

* \[ \] **T-33: Gym QR Referral Tracking Middleware (`?ref=GYM-*`)** (`feat/T-33-gym-qr-tracking`) — Promote `src/modules/gym-partners/`, persist gym referral code in cookie/session onto `users.acquired_gym_id` & `lead_reveals.gym_partner_id`, and display co-branded welcome banner.
* \[ \] **T-34: Printable Gym Standee QR Generator & Area Gym Directory** (`feat/T-34-gym-directory`) — Add `/gyms` local directory + `/admin/gyms` printable QR standee PDF/PNG generator and monthly partner attribution export.

### Milestone 9: In-App Health & Gym Gear Marketplace (`Phase 3B`)

* \[ \] **T-35: Activate `src/modules/store/` Public Catalog (`/shop`)** (`feat/T-35-store-catalog`) — Build `#FAF9F6` editorial product cards for food scales, meal boxes, resistance bands, peanut butter, oats, and protein with price & category filters.
* \[ \] **T-36: Polymorphic Product Reveal Gate & Vendor Lead Attribution** (`feat/T-36-store-reveal`) — Add `POST /api/leads/reveal` dispatcher and wire `RevealWhatsAppSheet` with `targetType='product'` fetching locked `product_contacts` server-side and logging to `lead_reveals`.
* \[ \] **T-37: Store Product Verified Photo Reviews & Wallet Voucher Support** (`feat/T-37-store-reviews`) — Allow verified buyers to review gear/supplements and apply HealthyWallet discount vouchers at vetted vendors.

### Milestone 10: Umbrella Rebrand & Scale Polish (`Ojon Ecosystem`)

* \[ \] **T-38: Dual-Brand Navigation Switch (`Ojon — Home of HealthyKhai`)** (`feat/T-38-ojon-umbrella-nav`) — Introduce modular vertical switcher (`Meals` · `Diet & Fitness` · `Shop` · `Gyms` · `Ojon`) while keeping `healthykhaibd.com` URLs intact via zero-loss SEO redirects.
* \[ \] **T-39: Multi-City Expansion Switch (Chattogram / Sylhet / Rajshahi)** (`feat/T-39-multi-city`) — Parameterize `/dhaka/[area]` into `/[city]/[area]` (preserving `/dhaka/*` permanently) so expansion beyond Dhaka requires 1 SQL insert.
* \[ \] **T-40: Phase 2–3 Full Playwright Regression & Performance Audit** (`feat/T-40-phase23-qa`) — Extend Playwright E2E suite (`390x844` & `1440x900`) to cover `/partner`, `/fitness`, `?ref=GYM-*`, and `/shop` with strict `< 160KB` JS bundle verification.
