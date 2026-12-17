-- ============================================================================
-- Migration 001: HealthyKhai (by Ojon) Core Schema, Constraints, Indexes & Triggers
-- Reference: docs/04-DATABASE-RLS.md (§3)
-- Governs: MVP Phase 1 + Reserved Phase 2/3 Expansion Hooks
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. DHAKA AREAS & CO-OP AD CLUSTERS
-- Groups Dhaka neighborhoods into 3-5km clusters for hyper-local filtering
-- and transparent Co-Op Meta Ads budget pooling.
-- ----------------------------------------------------------------------------
CREATE TABLE public.areas (
  slug        TEXT PRIMARY KEY,
  name_en     TEXT NOT NULL,
  name_bn     TEXT NOT NULL,
  cluster_id  TEXT NOT NULL, -- e.g. 'cluster_dhanmondi', 'cluster_mirpur'
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Captures user demand in Dhaka areas where no tasted kitchen is live yet.
CREATE TABLE public.area_requests (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  area_name         TEXT NOT NULL CHECK (char_length(trim(area_name)) >= 2),
  whatsapp_optional TEXT,
  ip_hash           TEXT, -- Hashed IP used only to prevent duplicate vote spam
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_area_requests_created ON public.area_requests (area_name, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. USERS & WHATSAPP VERIFICATION NONCES
-- Unified identity table across marketplace, reviews, diet plans, and future store.
-- NOTE: No mutable balance column exists here; balance is derived from wallet_ledger.
-- ----------------------------------------------------------------------------
CREATE TABLE public.users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Canonical BD E.164 format enforced by app & regex: +8801[3-9]XXXXXXXX
  whatsapp_number  TEXT NOT NULL UNIQUE
                   CHECK (whatsapp_number ~ '^\+8801[3-9][0-9]{8}$'),
  display_name     TEXT NOT NULL CHECK (char_length(trim(display_name)) >= 2),
  area_slug        TEXT REFERENCES public.areas(slug) ON DELETE SET NULL,
  role             TEXT NOT NULL DEFAULT 'user'
                   CHECK (role IN ('user', 'kitchen', 'coach', 'admin')),
  -- Supports WhatsApp "STOP" opt-out compliance before n8n sends 36h review knocks.
  whatsapp_opt_out BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_area_slug ON public.users (area_slug) WHERE area_slug IS NOT NULL;

-- Ephemeral 5-minute verification tokens for zero-cost inbound WhatsApp verification.
CREATE TABLE public.whatsapp_verifications (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  whatsapp_number  TEXT NOT NULL CHECK (whatsapp_number ~ '^\+8801[3-9][0-9]{8}$'),
  display_name     TEXT NOT NULL,
  nonce            TEXT NOT NULL UNIQUE, -- e.g. 'HK-7392'
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'verified', 'expired')),
  expires_at       TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '5 minutes'),
  verified_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_wa_verify_nonce ON public.whatsapp_verifications (nonce) WHERE status = 'pending';
CREATE INDEX idx_wa_verify_phone_created ON public.whatsapp_verifications (whatsapp_number, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. OJON HEALTH & HABIT PROFILES
-- Flexible JSONB habits_json lets us add new Gen-Z lifestyle questions
-- (screen time, push-ups, cha cups, sleep) without schema migrations.
-- ----------------------------------------------------------------------------
CREATE TABLE public.ojon_profiles (
  user_id               UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  weight_kg             NUMERIC(5,1) CHECK (weight_kg BETWEEN 30 AND 200),
  height_cm             NUMERIC(5,1) CHECK (height_cm BETWEEN 100 AND 230),
  goal_type             TEXT CHECK (goal_type IN ('fat_loss', 'muscle_gain', 'budget_clean', 'everyday_fit')),
  daily_calorie_target  INT CHECK (daily_calorie_target BETWEEN 1000 AND 5500),
  daily_protein_g       INT CHECK (daily_protein_g BETWEEN 30 AND 300),
  habits_json           JSONB NOT NULL DEFAULT '{}'::jsonb,
  ojon_score            INT CHECK (ojon_score BETWEEN 0 AND 100),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. KITCHENS (PUBLIC CATALOG) & KITCHEN CONTACTS (STRICTLY LOCKED)
-- Split into two 1:1 tables so public pages & SSR queries can NEVER accidentally
-- select or serialize a kitchen's WhatsApp number before the reveal gate.
-- ----------------------------------------------------------------------------
CREATE TABLE public.kitchens (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                 TEXT NOT NULL UNIQUE,
  name                 TEXT NOT NULL,
  tagline              TEXT NOT NULL,
  description          TEXT NOT NULL,
  hero_image_url       TEXT NOT NULL,
  area_slugs           TEXT[] NOT NULL DEFAULT '{}', -- GIN-indexed for fast area filter
  min_meal_price       INT NOT NULL CHECK (min_meal_price > 0),
  demo_price           INT CHECK (demo_price > 0),
  demo_offer_text      TEXT, -- e.g. 'First Demo: ৳150 · Save ৳30'
  diet_tags            TEXT[] NOT NULL DEFAULT '{}', -- e.g. {'high_protein','low_oil','budget_student'}
  delivery_slots       TEXT[] NOT NULL DEFAULT '{lunch}', -- {'lunch','dinner'}
  verification_tier    TEXT NOT NULL DEFAULT 'listed'
                       CHECK (verification_tier IN ('listed', 'tasted', 'verified_partner')),
  -- Records explicit digital sign-off of the 1-page Kitchen Responsibility Acknowledgment.
  agreement_signed_at  TIMESTAMPTZ,
  avg_rating           NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  review_count         INT NOT NULL DEFAULT 0,
  -- Auto-incremented on <=2 star or hygiene-flagged reviews to alert admins for delisting.
  complaint_count      INT NOT NULL DEFAULT 0,
  is_active            BOOLEAN NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_kitchens_areas ON public.kitchens USING GIN (area_slugs);
CREATE INDEX idx_kitchens_diet_tags ON public.kitchens USING GIN (diet_tags);
CREATE INDEX idx_kitchens_active_price ON public.kitchens (is_active, min_meal_price);
CREATE INDEX idx_kitchens_active_rating ON public.kitchens (is_active, avg_rating DESC, review_count DESC);

-- Locked contact vault: zero public SELECT access (enforced in Migration 002).
CREATE TABLE public.kitchen_contacts (
  kitchen_id          UUID PRIMARY KEY REFERENCES public.kitchens(id) ON DELETE CASCADE,
  whatsapp_number     TEXT NOT NULL CHECK (whatsapp_number ~ '^\+8801[3-9][0-9]{8}$'),
  fb_page_url         TEXT,
  instagram_url       TEXT,
  order_instructions  TEXT DEFAULT 'Message on WhatsApp with your HealthyKhai Demo Code and delivery address.',
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.menu_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id      UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  description     TEXT,
  category        TEXT NOT NULL CHECK (category IN ('demo', 'daily', 'weekly', 'monthly')),
  price_bdt       INT NOT NULL CHECK (price_bdt > 0),
  calories_est    INT CHECK (calories_est > 0),
  protein_g_est   INT CHECK (protein_g_est >= 0),
  image_url       TEXT,
  is_available    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Non-partial FK index prevents full table scan on kitchen CASCADE delete,
-- while partial index accelerates public available-menu lookups.
CREATE INDEX idx_menu_items_kitchen_id ON public.menu_items (kitchen_id);
CREATE INDEX idx_menu_items_kitchen ON public.menu_items (kitchen_id, category) WHERE is_available = TRUE;

-- ----------------------------------------------------------------------------
-- 5. POLYMORPHIC LEAD REVEALS (KITCHENS NOW -> COACHES & STORE LATER)
-- Tracks every WhatsApp contact reveal for weekly kitchen ROI reports and
-- triggers the automated n8n 36-hour review follow-up knock.
-- ----------------------------------------------------------------------------
CREATE TABLE public.lead_reveals (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_type         TEXT NOT NULL DEFAULT 'kitchen'
                      CHECK (target_type IN ('kitchen', 'coach', 'product')),
  target_id           UUID NOT NULL,
  area_slug           TEXT,
  package_interest    TEXT,
  demo_code           TEXT NOT NULL CHECK (char_length(trim(demo_code)) >= 4), -- e.g. 'HK-MIR42'
  utm_source          TEXT,
  revealed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  followup_sent_at    TIMESTAMPTZ,
  converted_to_order  BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_lead_reveals_target_time ON public.lead_reveals (target_type, target_id, revealed_at DESC);
CREATE INDEX idx_lead_reveals_user ON public.lead_reveals (user_id, revealed_at DESC);
CREATE INDEX idx_lead_reveals_followup ON public.lead_reveals (revealed_at) WHERE followup_sent_at IS NULL;

-- ----------------------------------------------------------------------------
-- 6. VERIFIED PHOTO REVIEWS & ANTI-FRAUD GUARDS
-- ----------------------------------------------------------------------------
CREATE TABLE public.reviews (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kitchen_id        UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  lead_reveal_id    UUID REFERENCES public.lead_reveals(id) ON DELETE SET NULL,
  demo_code         TEXT,
  rating_overall    SMALLINT NOT NULL CHECK (rating_overall BETWEEN 1 AND 5),
  rating_taste      SMALLINT CHECK (rating_taste BETWEEN 1 AND 5),
  rating_hygiene    SMALLINT CHECK (rating_hygiene BETWEEN 1 AND 5),
  rating_portion    SMALLINT CHECK (rating_portion BETWEEN 1 AND 5),
  rating_delivery   SMALLINT CHECK (rating_delivery BETWEEN 1 AND 5),
  comment           TEXT NOT NULL CHECK (char_length(trim(comment)) >= 20),
  meal_photo_url    TEXT NOT NULL,
  receipt_path      TEXT, -- Private Supabase Storage path (60s signed URLs only)
  -- Prevents farming ৳10 credits by re-uploading the same meal image across accounts.
  photo_sha256      TEXT NOT NULL UNIQUE,
  hygiene_flag      BOOLEAN NOT NULL DEFAULT FALSE,
  status            TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'rejected')),
  reward_eligible   BOOLEAN NOT NULL DEFAULT FALSE,
  moderation_note   TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  moderated_at      TIMESTAMPTZ
);

-- Explicit FK indexes for fast user/kitchen joins & cascade operations
CREATE INDEX idx_reviews_user_id ON public.reviews (user_id, created_at DESC);
CREATE INDEX idx_reviews_kitchen_id ON public.reviews (kitchen_id);
CREATE INDEX idx_reviews_lead_reveal_id ON public.reviews (lead_reveal_id) WHERE lead_reveal_id IS NOT NULL;
CREATE INDEX idx_reviews_kitchen_approved ON public.reviews (kitchen_id, created_at DESC)
  WHERE status = 'approved';
CREATE INDEX idx_reviews_user_reward_window ON public.reviews (user_id, kitchen_id, created_at DESC)
  WHERE reward_eligible = TRUE AND status <> 'rejected';

-- ----------------------------------------------------------------------------
-- 7. IMMUTABLE HEALTHYWALLET LEDGER (+10 BDT REVIEWS -> 100 BDT WITHDRAWAL)
-- Never store a mutable numeric balance column; always derive balance by summing
-- ledger entries inside a locked transaction to prevent double-spend.
-- ----------------------------------------------------------------------------
CREATE TABLE public.wallet_ledger (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount_bdt       INT NOT NULL CHECK (amount_bdt <> 0), -- Positive = credit, Negative = redemption/payout
  entry_type       TEXT NOT NULL CHECK (entry_type IN (
                     'review_reward', 'voucher_redeem', 'withdrawal_request',
                     'withdrawal_paid', 'reversal'
                   )),
  reference_id     UUID, -- Links to reviews.id or partner kitchen_id
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'available', 'processing', 'completed', 'reversed')),
  voucher_code     TEXT,
  payout_method    TEXT CHECK (payout_method IN ('bkash', 'nagad')),
  payout_number    TEXT CHECK (payout_number IS NULL OR payout_number ~ '^\+8801[3-9][0-9]{8}$'),
  provider_txn_id  TEXT, -- Admin records bKash/Nagad TxnID once paid
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_wallet_amount_sign CHECK (
    (entry_type = 'review_reward' AND amount_bdt > 0)
    OR (entry_type IN ('voucher_redeem', 'withdrawal_request', 'withdrawal_paid') AND amount_bdt < 0)
    OR (entry_type = 'reversal')
  )
);

CREATE INDEX idx_wallet_user_status ON public.wallet_ledger (user_id, status, created_at DESC);
-- Supports /admin multi-account payout fraud detection (COUNT DISTINCT user_id by payout_number)
CREATE INDEX idx_wallet_payout_number ON public.wallet_ledger (payout_number, user_id)
  WHERE payout_number IS NOT NULL;

-- Immutability guard: blocks DELETE and protects all financial/identity fields from UPDATE.
-- Only status lifecycle transitions (pending->available|reversed, processing->completed|reversed)
-- and provider_txn_id/updated_at may change during admin moderation/payout.
CREATE OR REPLACE FUNCTION public.prevent_wallet_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'wallet_ledger is append-only: DELETE is prohibited';
  END IF;

  IF OLD.id IS DISTINCT FROM NEW.id
     OR OLD.user_id IS DISTINCT FROM NEW.user_id
     OR OLD.amount_bdt IS DISTINCT FROM NEW.amount_bdt
     OR OLD.entry_type IS DISTINCT FROM NEW.entry_type
     OR OLD.reference_id IS DISTINCT FROM NEW.reference_id
     OR OLD.voucher_code IS DISTINCT FROM NEW.voucher_code
     OR OLD.payout_method IS DISTINCT FROM NEW.payout_method
     OR OLD.payout_number IS DISTINCT FROM NEW.payout_number
     OR OLD.created_at IS DISTINCT FROM NEW.created_at THEN
    RAISE EXCEPTION 'wallet_ledger is immutable: financial columns cannot be modified';
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NOT (
      (OLD.status = 'pending' AND NEW.status IN ('available', 'reversed'))
      OR (OLD.status = 'processing' AND NEW.status IN ('completed', 'reversed'))
    ) THEN
      RAISE EXCEPTION 'Invalid wallet_ledger status transition: % -> %', OLD.status, NEW.status;
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_wallet_ledger_immutable
BEFORE UPDATE OR DELETE ON public.wallet_ledger
FOR EACH ROW EXECUTE FUNCTION public.prevent_wallet_ledger_mutation();

-- ----------------------------------------------------------------------------
-- 8. DIET PLANS, CALORIE LOGS, COACHES, CO-OP ADS & ADMIN AUDIT LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE public.diet_plans (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source_type          TEXT NOT NULL CHECK (source_type IN ('uploaded', 'local_blueprint', 'ai_generated', 'coach_assigned')),
  plan_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
  private_file_path    TEXT, -- Stored in private bucket for uploaded PDF/image charts
  matched_kitchen_ids  UUID[] NOT NULL DEFAULT '{}',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_diet_plans_user_id ON public.diet_plans (user_id, created_at DESC);

-- Optional cross-device sync for signed-in /calories daily meal logs (PRD Story 5.4)
CREATE TABLE public.calorie_logs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  logged_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  food_id        TEXT NOT NULL,
  food_name      TEXT NOT NULL,
  servings       NUMERIC(4,2) NOT NULL DEFAULT 1.0 CHECK (servings > 0 AND servings <= 20),
  calories_kcal  INT NOT NULL CHECK (calories_kcal >= 0),
  protein_g      NUMERIC(5,1) NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
  carbs_g        NUMERIC(5,1) NOT NULL DEFAULT 0 CHECK (carbs_g >= 0),
  fat_g          NUMERIC(5,1) NOT NULL DEFAULT 0 CHECK (fat_g >= 0),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_calorie_logs_user_date ON public.calorie_logs (user_id, logged_date DESC);

CREATE TABLE public.coaches (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  specialty        TEXT NOT NULL, -- e.g. 'Fat Loss & Deshi Macros'
  fee_bdt          INT NOT NULL CHECK (fee_bdt >= 0),
  bio              TEXT NOT NULL,
  avatar_url       TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Separate locked contact table for coaches (same zero-leak pattern as kitchens).
CREATE TABLE public.coach_contacts (
  coach_id         UUID PRIMARY KEY REFERENCES public.coaches(id) ON DELETE CASCADE,
  whatsapp_number  TEXT NOT NULL CHECK (whatsapp_number ~ '^\+8801[3-9][0-9]{8}$'),
  booking_note     TEXT
);

-- Transparent weekly Co-Op Meta Ads spend ledger shared with participating kitchens.
CREATE TABLE public.ad_pool_cycles (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cluster_id              TEXT NOT NULL,
  week_start              DATE NOT NULL,
  total_spend_bdt         INT NOT NULL CHECK (total_spend_bdt >= 0),
  participating_kitchens  JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{kitchen_id, name, contribution_bdt, reveals}]
  leads_generated         INT NOT NULL DEFAULT 0,
  proof_screenshot_url    TEXT,
  published_at            TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (cluster_id, week_start)
);

-- Immutable accountability log for all /admin moderation, kitchen delistings & payouts.
CREATE TABLE public.admin_audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  action       TEXT NOT NULL, -- 'review_approved', 'review_rejected', 'kitchen_toggled', 'payout_paid', 'ad_pool_published'
  target_type  TEXT NOT NULL, -- 'review', 'kitchen', 'wallet_ledger', 'ad_pool_cycle'
  target_id    UUID NOT NULL,
  metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_admin_audit_created ON public.admin_audit_logs (created_at DESC);
CREATE INDEX idx_admin_audit_admin ON public.admin_audit_logs (admin_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 9. RESERVED PHASE 2-3 EXPANSION STUBS (ZERO OVERHEAD IN MVP)
-- ----------------------------------------------------------------------------
CREATE TABLE public.gym_partners (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  area_slug      TEXT REFERENCES public.areas(slug) ON DELETE SET NULL,
  referral_code  TEXT UNIQUE NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_gym_partners_area_slug ON public.gym_partners (area_slug) WHERE area_slug IS NOT NULL;

CREATE TABLE public.products (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT UNIQUE NOT NULL,
  title        TEXT NOT NULL,
  category     TEXT NOT NULL, -- e.g. 'food_scale', 'protein', 'bands', 'meal_box'
  price_bdt    INT NOT NULL CHECK (price_bdt > 0),
  vendor_name  TEXT NOT NULL,
  is_active    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 10. TRIGGER: AUTO-RECALCULATE KITCHEN RATING & COMPLAINT COUNTER
-- Keeps kitchen directory cards fast (no expensive AVG() joins on every load).
-- Uses SET search_path = '' for SECURITY DEFINER safety.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalc_kitchen_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kitchen_id UUID;
BEGIN
  v_kitchen_id := COALESCE(NEW.kitchen_id, OLD.kitchen_id);

  UPDATE public.kitchens k
  SET
    avg_rating = COALESCE((
      SELECT ROUND(AVG(r.rating_overall)::numeric, 2)
      FROM public.reviews r
      WHERE r.kitchen_id = v_kitchen_id AND r.status = 'approved'
    ), 0.00),
    review_count = (
      SELECT COUNT(*)
      FROM public.reviews r
      WHERE r.kitchen_id = v_kitchen_id AND r.status = 'approved'
    ),
    complaint_count = (
      SELECT COUNT(*)
      FROM public.reviews r
      WHERE r.kitchen_id = v_kitchen_id
        AND r.status = 'approved'
        AND (r.rating_overall <= 2 OR r.hygiene_flag = TRUE)
    ),
    updated_at = NOW()
  WHERE k.id = v_kitchen_id;

  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_reviews_recalc_kitchen_stats
AFTER INSERT OR UPDATE OR DELETE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.recalc_kitchen_stats();
