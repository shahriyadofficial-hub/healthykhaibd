# HealthyKhai (by Ojon) — Database Schema, Diagrams & Supabase RLS Migrations

**Document ID:** `docs/04-DATABASE-RLS.md` (Workspace: `context/04-database-rls.md`)\
**Version:** 1.1 (Hardened PostgreSQL / Supabase Free Tier)\
**Date:** December 17, 2026\
**Dependencies:** `docs/02-PRD.md`, `docs/03-TRD.md`

---

## 1. Visual Architecture Diagrams

### 1.1 Entity-Relationship Diagram (MVP + Phase 2–3 Modular Hooks)

```mermaid
erDiagram
    users ||--o| ojon_profiles : "has_health_profile"
    users ||--o{ lead_reveals : "unlocks_contacts"
    users ||--o{ reviews : "submits"
    users ||--o{ wallet_ledger : "owns_immutable_entries"
    users ||--o{ diet_plans : "creates_or_uploads"
    users ||--o{ calorie_logs : "syncs_daily_foods"
    users ||--o{ admin_audit_logs : "executes_admin_actions"

    areas ||--o{ area_requests : "tracks_unserved_demand"
    areas ||--o{ ad_pool_cycles : "groups_coop_clusters"

    kitchens ||--|| kitchen_contacts : "strictly_locked_1to1"
    kitchens ||--o{ menu_items : "serves"
    kitchens ||--o{ reviews : "receives"

    coaches ||--|| coach_contacts : "strictly_locked_1to1"

    users {
        uuid id PK
        text whatsapp_number UK
        text display_name
        text area_slug FK
        text role
        boolean whatsapp_opt_out
        timestamptz created_at
    }

    ojon_profiles {
        uuid user_id PK
        numeric weight_kg
        numeric height_cm
        text goal_type
        int daily_calorie_target
        int daily_protein_g
        jsonb habits_json
        int ojon_score
    }

    areas {
        text slug PK
        text name_en
        text name_bn
        text cluster_id
        boolean is_active
    }

    kitchens {
        uuid id PK
        text slug UK
        text name
        text_array area_slugs
        int min_meal_price
        int demo_price
        text demo_offer_text
        text_array diet_tags
        text verification_tier
        numeric avg_rating
        int review_count
        int complaint_count
        boolean is_active
    }

    kitchen_contacts {
        uuid kitchen_id PK
        text whatsapp_number
        text fb_page_url
        text instagram_url
        text order_instructions
    }

    menu_items {
        uuid id PK
        uuid kitchen_id FK
        text name
        text category
        int price_bdt
        int calories_est
        int protein_g_est
        boolean is_available
    }

    lead_reveals {
        uuid id PK
        uuid user_id FK
        text target_type
        uuid target_id
        text area_slug
        text demo_code
        text utm_source
        timestamptz revealed_at
        timestamptz followup_sent_at
    }

    reviews {
        uuid id PK
        uuid user_id FK
        uuid kitchen_id FK
        uuid lead_reveal_id FK
        smallint rating_overall
        smallint rating_taste
        smallint rating_hygiene
        smallint rating_portion
        smallint rating_delivery
        text comment
        text meal_photo_url
        text receipt_path
        text photo_sha256 UK
        boolean hygiene_flag
        text status
        boolean reward_eligible
        timestamptz created_at
    }

    wallet_ledger {
        uuid id PK
        uuid user_id FK
        int amount_bdt
        text entry_type
        uuid reference_id
        text status
        text payout_number
        text provider_txn_id
        timestamptz created_at
    }

    diet_plans {
        uuid id PK
        uuid user_id FK
        text source_type
        jsonb plan_json
        text private_file_path
        timestamptz created_at
    }

    calorie_logs {
        uuid id PK
        uuid user_id FK
        date logged_date
        text food_id
        int calories_kcal
        numeric protein_g
    }

    coaches {
        uuid id PK
        text name
        text specialty
        int fee_bdt
        text bio
        boolean is_active
    }

    coach_contacts {
        uuid coach_id PK
        text whatsapp_number
        text booking_note
    }

    ad_pool_cycles {
        uuid id PK
        text cluster_id
        date week_start
        int total_spend_bdt
        jsonb participating_kitchens
        int leads_generated
    }

    admin_audit_logs {
        uuid id PK
        uuid admin_id FK
        text action
        text target_type
        uuid target_id
        jsonb metadata
        timestamptz created_at
    }
```

### 1.2 Row-Level Security (RLS) Contact Reveal Gate

This diagram proves why scrapers and anonymous browsers can **never** extract kitchen or coach phone numbers from HTML source, REST endpoints, or Next.js payloads.

```mermaid
sequenceDiagram
    actor Visitor as "Dhaka Mobile Visitor"
    participant App as "Next.js App Router (Vercel)"
    participant PubDB as "Supabase Public Tables (RLS: Public Read)"
    participant LockDB as "kitchen_contacts (RLS: DENY ALL + REVOKE)"
    participant RPC as "SECURITY DEFINER RPC / Service Role"
    participant N8N as "n8n 36h Follow-Up Engine"

    Visitor->>App: "GET /kitchen/fit-box-mirpur"
    App->>PubDB: "SELECT explicit public columns from kitchens, menu_items, reviews"
    PubDB-->>App: "Public menu & reviews (zero phone fields)"
    App-->>Visitor: "SSR Page renders with Masked WhatsApp CTA"

    Note over Visitor,LockDB: "Direct client query to kitchen_contacts returns 0 rows / permission denied"

    Visitor->>App: "Taps Reveal + verifies +8801 WhatsApp"
    App->>RPC: "POST /api/kitchens/[id]/reveal (valid hk_session + Upstash rate limit)"
    RPC->>PubDB: "Verify kitchen is_active = TRUE & INSERT lead_reveals (demo_code)"
    RPC->>LockDB: "SELECT whatsapp_number, fb_page_url inside reveal_contact_and_log RPC"
    LockDB-->>RPC: "Locked contact details"
    RPC-->>N8N: "Async webhook: schedule 36h review knock"
    RPC-->>App: "Return unlocked wa.me link + Copy fallback + Demo Code"
    App-->>Visitor: "Bottom sheet morphs to Unlocked WhatsApp CTA"
```

### 1.3 Anti-Fraud Review & Atomic HealthyWallet Ledger State Machine

```mermaid
flowchart LR
    Sub["User Submits Photo Review"] --> Hash{"SHA-256 Photo Duplicate?"}
    Hash -->|"Yes"| RejDup["HTTP 409: DUPLICATE_PHOTO"]
    Hash -->|"No"| Self{"Kitchen Owner Self-Review?"}
    Self -->|"Yes"| RejSelf["HTTP 403: SELF_REVIEW_FORBIDDEN"]
    Self -->|"No"| LockRev["pg_advisory_xact_lock('review:' + user_id)"]
    LockRev --> Cap{"Eligible? (<=1/kitchen/7d AND <=3/wk)"}
    Cap -->|"No"| SaveNoPay["Save Review (reward_eligible = false, +0 BDT)"]
    Cap -->|"Yes"| SavePend["Save Review (pending) + Ledger (+10 BDT, status = pending)"]
    SavePend --> Admin{"Admin Moderates Photo & Proof"}
    Admin -->|"Reject"| Rev["Review Rejected + Ledger Status -> reversed"]
    Admin -->|"Approve"| Avail["Review Approved + Ledger Status -> available"]
    Avail --> Bal["Balance = SUM(available + processing/completed debits)"]
    Bal --> Redeem{"User Redeems?"}
    Redeem -->|"Voucher 20-50 BDT"| LockWal["pg_advisory_xact_lock + SELECT users FOR UPDATE"]
    Redeem -->|"bKash/Nagad >= 100 BDT"| LockWal
    LockWal --> Check{"Atomic Balance Sufficient?"}
    Check -->|"No"| Deny["HTTP 409: INSUFFICIENT_BALANCE"]
    Check -->|"Yes"| Debit["INSERT Negative Debit Entry (-20..-50 or -100 BDT)"]
    Debit --> Done["Voucher Issued OR Queued in /admin for Payout"]
```

---

## 2. Table Reference Summary

| Table | Visibility Tier | Core Security Guarantee |
| :--- | :--- | :--- |
| `areas`, `kitchens`, `menu_items`, `coaches`, `ad_pool_cycles` | Public Read (`is_active = true` / `published_at IS NOT NULL`) | Zero PII or private contacts stored here; safe for ISR & SEO. |
| `kitchen_contacts`, `coach_contacts` | **Strictly Server-Only** | Zero client RLS policies + `REVOKE ALL` from `anon`/`authenticated`; unlocked ONLY via `reveal_contact_and_log` RPC invoked by Next.js `service_role`. |
| `whatsapp_verifications`, `area_requests`, `admin_audit_logs` | **Strictly Server-Only** | Zero client policies + `REVOKE ALL` from `anon`/`authenticated`; written/read only by server routes. |
| `users`, `ojon_profiles`, `diet_plans`, `calorie_logs` | Owner Read/Write (`(select auth.uid()) = user_id`) | Personal health stats, calorie logs, and uploaded diet charts remain strictly private. |
| `lead_reveals` | Server Insert, Owner Read (`(select auth.uid()) = user_id`) | Polymorphic `(target_type, target_id)` works across kitchens, coaches, and Phase 3 products. |
| `reviews` | Public Read (`status = 'approved'`), Owner Read Own | Enforces unique `photo_sha256`, self-review block, and auto-updates kitchen aggregate ratings via trigger. |
| `wallet_ledger` | **Immutable Append-Only Financial Ledger** | Users can only `SELECT` own rows; trigger blocks `DELETE` and financial-column `UPDATE`s; all mutations run via advisory + `FOR UPDATE`-locked RPCs. |
| `gym_partners`, `products` | Phase 2–3 Stubs | Reserved schema tables ready to activate without breaking MVP migrations. |

---

## 3. Migration `001_initial_schema.sql`

Save as `supabase/migrations/001_initial_schema.sql`.

```sql
-- ============================================================================
-- Migration 001: HealthyKhai (by Ojon) Core Schema, Constraints, Indexes & Triggers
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
```

---

## 4. Migration `002_rls_and_atomic_rpcs.sql`

Save as `supabase/migrations/002_rls_and_atomic_rpcs.sql`.

```sql
-- ============================================================================
-- Migration 002: Strict Row-Level Security (RLS) & Atomic Security RPCs
-- Security Guarantees:
--   1. kitchen_contacts & coach_contacts have ZERO anon/authenticated policies
--      AND explicit REVOKE ALL privileges (defense-in-depth).
--   2. Contact reveal executes atomically inside reveal_contact_and_log RPC
--      after logging lead_reveals.
--   3. wallet_ledger cannot be inserted/modified by clients; all debits run
--      through pg_advisory_xact_lock + FOR UPDATE atomic RPCs.
--   4. All owner RLS policies use TO authenticated + (select auth.uid()) caching.
-- ============================================================================

-- Enable RLS across ALL 19 tables (deny-by-default unless explicitly allowed)
ALTER TABLE public.areas                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.area_requests           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_verifications  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ojon_profiles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchens                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_contacts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_reveals            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledger           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diet_plans              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calorie_logs            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coaches                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_contacts          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_pool_cycles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_partners            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products                ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke table privileges on strictly server-only vaults (defense-in-depth)
REVOKE ALL ON public.kitchen_contacts       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.coach_contacts         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.whatsapp_verifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.area_requests          FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.admin_audit_logs       FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- PUBLIC READ POLICIES (SEO & Frictionless Exploration — Zero PII Exposed)
-- ----------------------------------------------------------------------------
CREATE POLICY "public_read_active_areas"
  ON public.areas FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE);

CREATE POLICY "public_read_active_kitchens"
  ON public.kitchens FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE);

CREATE POLICY "public_read_available_menus"
  ON public.menu_items FOR SELECT
  TO anon, authenticated
  USING (
    is_available = TRUE
    AND EXISTS (SELECT 1 FROM public.kitchens k WHERE k.id = kitchen_id AND k.is_active = TRUE)
  );

CREATE POLICY "public_read_approved_reviews"
  ON public.reviews FOR SELECT
  TO anon, authenticated
  USING (status = 'approved');

CREATE POLICY "public_read_active_coaches"
  ON public.coaches FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE);

CREATE POLICY "public_read_ad_pool_transparency"
  ON public.ad_pool_cycles FOR SELECT
  TO anon, authenticated
  USING (published_at IS NOT NULL);

-- ----------------------------------------------------------------------------
-- OWNER-SCOPED POLICIES (TO authenticated + cached (select auth.uid()))
-- Note: Next.js routes using custom hk_session JWTs query via service_role
-- scoped strictly by verified session.userId; these RLS policies also protect
-- direct PostgREST / Supabase Auth client calls if enabled.
-- ----------------------------------------------------------------------------
CREATE POLICY "user_read_own_profile"
  ON public.users FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = id);

CREATE POLICY "user_manage_own_ojon_profile"
  ON public.ojon_profiles FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "user_read_own_reveals"
  ON public.lead_reveals FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "user_read_own_reviews"
  ON public.reviews FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- Immutable ledger: users can ONLY read their own entries, NEVER insert/update/delete.
CREATE POLICY "user_read_own_wallet_ledger"
  ON public.wallet_ledger FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "user_read_own_diet_plans"
  ON public.diet_plans FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "user_manage_own_calorie_logs"
  ON public.calorie_logs FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 1: REVEAL CONTACT & LOG LEAD ATTRIBUTION (ZERO-LEAK VAULT GATE)
-- Guarantees kitchen_contacts / coach_contacts are ONLY returned after
-- verifying active status and recording a lead_reveals attribution row.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reveal_contact_and_log(
  p_user_id          UUID,
  p_target_type      TEXT,     -- 'kitchen' | 'coach'
  p_target_id        UUID,
  p_area_slug        TEXT DEFAULT NULL,
  p_package_interest TEXT DEFAULT NULL,
  p_demo_code        TEXT DEFAULT NULL,
  p_utm_source       TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_whatsapp         TEXT;
  v_fb_page_url      TEXT;
  v_instagram_url    TEXT;
  v_instructions     TEXT;
  v_target_name      TEXT;
  v_reveal_id        UUID;
  v_final_code       TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'UNAUTHORIZED');
  END IF;

  v_final_code := COALESCE(
    NULLIF(TRIM(p_demo_code), ''),
    'HK-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', '') FROM 1 FOR 6))
  );

  IF p_target_type = 'kitchen' THEN
    SELECT k.name, kc.whatsapp_number, kc.fb_page_url, kc.instagram_url, kc.order_instructions
    INTO v_target_name, v_whatsapp, v_fb_page_url, v_instagram_url, v_instructions
    FROM public.kitchens k
    JOIN public.kitchen_contacts kc ON kc.kitchen_id = k.id
    WHERE k.id = p_target_id AND k.is_active = TRUE;

    IF v_whatsapp IS NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'KITCHEN_NOT_FOUND');
    END IF;
  ELSIF p_target_type = 'coach' THEN
    SELECT c.name, cc.whatsapp_number, NULL, NULL, cc.booking_note
    INTO v_target_name, v_whatsapp, v_fb_page_url, v_instagram_url, v_instructions
    FROM public.coaches c
    JOIN public.coach_contacts cc ON cc.coach_id = c.id
    WHERE c.id = p_target_id AND c.is_active = TRUE;

    IF v_whatsapp IS NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'COACH_NOT_FOUND');
    END IF;
  ELSE
    RETURN jsonb_build_object('ok', FALSE, 'error', 'UNSUPPORTED_TARGET_TYPE');
  END IF;

  INSERT INTO public.lead_reveals (
    user_id, target_type, target_id, area_slug,
    package_interest, demo_code, utm_source
  )
  VALUES (
    p_user_id, p_target_type, p_target_id, p_area_slug,
    p_package_interest, v_final_code, p_utm_source
  )
  RETURNING id INTO v_reveal_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'lead_reveal_id', v_reveal_id,
    'target_name', v_target_name,
    'demo_code', v_final_code,
    'whatsapp_number', v_whatsapp,
    'fb_page_url', v_fb_page_url,
    'instagram_url', v_instagram_url,
    'order_instructions', v_instructions
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 2: CHECK REVIEW REWARD ELIGIBILITY (ANTI-FRAUD VELOCITY CAPS)
-- Enforces:
--   (a) User is NOT the kitchen owner (self-review block)
--   (b) Max 1 rewarded review per (user_id, kitchen_id) in rolling 7 days
--   (c) Max 3 rewarded reviews total per user_id in rolling 7 days
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_review_reward_eligibility(
  p_user_id    UUID,
  p_kitchen_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_self_review BOOLEAN;
  v_kitchen_recent INT;
  v_weekly_total   INT;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.kitchen_contacts kc ON kc.kitchen_id = p_kitchen_id
    WHERE u.id = p_user_id AND u.whatsapp_number = kc.whatsapp_number
  ) INTO v_is_self_review;

  IF v_is_self_review THEN
    RETURN FALSE;
  END IF;

  SELECT COUNT(*) INTO v_kitchen_recent
  FROM public.reviews
  WHERE user_id = p_user_id
    AND kitchen_id = p_kitchen_id
    AND reward_eligible = TRUE
    AND status <> 'rejected'
    AND created_at >= NOW() - INTERVAL '7 days';

  IF v_kitchen_recent >= 1 THEN
    RETURN FALSE;
  END IF;

  SELECT COUNT(*) INTO v_weekly_total
  FROM public.reviews
  WHERE user_id = p_user_id
    AND reward_eligible = TRUE
    AND status <> 'rejected'
    AND created_at >= NOW() - INTERVAL '7 days';

  IF v_weekly_total >= 3 THEN
    RETURN FALSE;
  END IF;

  RETURN TRUE;
END;
$$;

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 3: SUBMIT REVIEW WITH REWARD (RACE-CONDITION-PROOF CAP ENFORCEMENT)
-- Serializes concurrent submissions per user so two parallel POST /api/reviews
-- requests cannot both pass the 7-day cap check.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_review_with_reward(
  p_user_id         UUID,
  p_kitchen_id      UUID,
  p_lead_reveal_id  UUID,
  p_demo_code       TEXT,
  p_rating_overall  SMALLINT,
  p_rating_taste    SMALLINT,
  p_rating_hygiene  SMALLINT,
  p_rating_portion  SMALLINT,
  p_rating_delivery SMALLINT,
  p_comment         TEXT,
  p_meal_photo_url  TEXT,
  p_receipt_path    TEXT,
  p_photo_sha256    TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_self_review BOOLEAN;
  v_eligible       BOOLEAN;
  v_review_id      UUID;
BEGIN
  -- Serialize review submissions per user to lock the 7-day rolling reward window.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('review:' || p_user_id::text));

  IF NOT EXISTS (SELECT 1 FROM public.kitchens WHERE id = p_kitchen_id AND is_active = TRUE) THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'KITCHEN_NOT_FOUND');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.kitchen_contacts kc ON kc.kitchen_id = p_kitchen_id
    WHERE u.id = p_user_id AND u.whatsapp_number = kc.whatsapp_number
  ) INTO v_is_self_review;

  IF v_is_self_review THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'SELF_REVIEW_FORBIDDEN');
  END IF;

  v_eligible := public.check_review_reward_eligibility(p_user_id, p_kitchen_id);

  INSERT INTO public.reviews (
    user_id, kitchen_id, lead_reveal_id, demo_code,
    rating_overall, rating_taste, rating_hygiene, rating_portion, rating_delivery,
    comment, meal_photo_url, receipt_path, photo_sha256,
    hygiene_flag, status, reward_eligible
  )
  VALUES (
    p_user_id, p_kitchen_id, p_lead_reveal_id, p_demo_code,
    p_rating_overall, p_rating_taste, p_rating_hygiene, p_rating_portion, p_rating_delivery,
    p_comment, p_meal_photo_url, p_receipt_path, p_photo_sha256,
    COALESCE(p_rating_hygiene <= 2, FALSE), 'pending', v_eligible
  )
  RETURNING id INTO v_review_id;

  IF v_eligible THEN
    INSERT INTO public.wallet_ledger (
      user_id, amount_bdt, entry_type, reference_id, status
    )
    VALUES (
      p_user_id, 10, 'review_reward', v_review_id, 'pending'
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'review_id', v_review_id,
    'reward_eligible', v_eligible,
    'pending_reward_bdt', CASE WHEN v_eligible THEN 10 ELSE 0 END
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'DUPLICATE_PHOTO');
END;
$$;

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 4: REQUEST WALLET REDEMPTION (DOUBLE-SPEND PROOF)
-- Uses BOTH pg_advisory_xact_lock AND SELECT ... FOR UPDATE on public.users
-- so two simultaneous taps on "Withdraw ৳100" serialize cleanly and cannot overdraw.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_wallet_redemption(
  p_user_id       UUID,
  p_entry_type    TEXT,   -- 'voucher_redeem' or 'withdrawal_request'
  p_amount_bdt    INT,    -- Positive requested amount (stored as negative debit)
  p_payout_method TEXT DEFAULT NULL,
  p_payout_number TEXT DEFAULT NULL,
  p_reference_id  UUID DEFAULT NULL,
  p_voucher_code  TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_available_balance INT;
  v_new_id            UUID;
BEGIN
  IF p_entry_type NOT IN ('voucher_redeem', 'withdrawal_request') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'INVALID_REDEMPTION_TYPE');
  END IF;

  -- Serialize all wallet debits for this specific user until transaction commits.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet:' || p_user_id::text));
  PERFORM 1 FROM public.users WHERE id = p_user_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'USER_NOT_FOUND');
  END IF;

  -- Validate minimum thresholds and required fields matching business rules.
  IF p_entry_type = 'voucher_redeem' THEN
    IF p_amount_bdt < 20 OR p_amount_bdt > 50 THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'MIN_VOUCHER_20_BDT');
    END IF;
    IF p_reference_id IS NULL THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'KITCHEN_REQUIRED');
    END IF;
  END IF;

  IF p_entry_type = 'withdrawal_request' THEN
    IF p_amount_bdt < 100 THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'MIN_WITHDRAWAL_100_BDT');
    END IF;
    IF p_payout_method NOT IN ('bkash', 'nagad') OR p_payout_number IS NULL OR p_payout_number !~ '^\+8801[3-9][0-9]{8}$' THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'INVALID_PAYOUT_DETAILS');
    END IF;
  END IF;

  -- Available balance = approved credits + all non-reversed negative debits.
  SELECT COALESCE(SUM(amount_bdt), 0) INTO v_available_balance
  FROM public.wallet_ledger
  WHERE user_id = p_user_id
    AND status IN ('available', 'processing', 'completed');

  IF v_available_balance < p_amount_bdt THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'error', 'INSUFFICIENT_BALANCE',
      'available_bdt', v_available_balance
    );
  END IF;

  INSERT INTO public.wallet_ledger (
    user_id, amount_bdt, entry_type, reference_id,
    status, voucher_code, payout_method, payout_number
  )
  VALUES (
    p_user_id,
    -ABS(p_amount_bdt),
    p_entry_type,
    p_reference_id,
    CASE WHEN p_entry_type = 'voucher_redeem' THEN 'completed' ELSE 'processing' END,
    p_voucher_code,
    p_payout_method,
    p_payout_number
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'ledger_id', v_new_id,
    'remaining_balance_bdt', v_available_balance - p_amount_bdt
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 5: ADMIN REVIEW MODERATION (STATUS + LEDGER + AUDIT LOG)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.moderate_review_atomic(
  p_admin_id  UUID,
  p_review_id UUID,
  p_decision  TEXT, -- 'approve' | 'reject'
  p_reason    TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review_status TEXT;
  v_new_status    TEXT;
  v_ledger_status TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_admin_id AND role = 'admin') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'FORBIDDEN');
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'INVALID_DECISION');
  END IF;

  SELECT status INTO v_review_status
  FROM public.reviews
  WHERE id = p_review_id
  FOR UPDATE;

  IF v_review_status IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'REVIEW_NOT_FOUND');
  END IF;

  IF v_review_status <> 'pending' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'ALREADY_MODERATED');
  END IF;

  v_new_status := CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END;
  v_ledger_status := CASE WHEN p_decision = 'approve' THEN 'available' ELSE 'reversed' END;

  UPDATE public.reviews
  SET status = v_new_status,
      moderation_note = p_reason,
      moderated_at = NOW()
  WHERE id = p_review_id;

  UPDATE public.wallet_ledger
  SET status = v_ledger_status
  WHERE reference_id = p_review_id
    AND entry_type = 'review_reward'
    AND status = 'pending';

  INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, metadata)
  VALUES (
    p_admin_id,
    CASE WHEN p_decision = 'approve' THEN 'review_approved' ELSE 'review_rejected' END,
    'review',
    p_review_id,
    jsonb_build_object('reason', p_reason)
  );

  RETURN jsonb_build_object('ok', TRUE, 'review_id', p_review_id, 'status', v_new_status);
END;
$$;

-- Revoke direct client execution on ALL privileged RPCs; allow only server service_role.
REVOKE ALL ON FUNCTION public.reveal_contact_and_log(UUID, TEXT, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_review_reward_eligibility(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_review_with_reward(UUID, UUID, UUID, TEXT, SMALLINT, SMALLINT, SMALLINT, SMALLINT, SMALLINT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.request_wallet_redemption(UUID, TEXT, INT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.moderate_review_atomic(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reveal_contact_and_log(UUID, TEXT, UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_review_reward_eligibility(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.submit_review_with_reward(UUID, UUID, UUID, TEXT, SMALLINT, SMALLINT, SMALLINT, SMALLINT, SMALLINT, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.request_wallet_redemption(UUID, TEXT, INT, TEXT, TEXT, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.moderate_review_atomic(UUID, UUID, TEXT, TEXT) TO service_role;
```

### Private Supabase Storage Buckets Setup

Create two buckets in Supabase Storage:

1. **`public-media` (Public Read):** Stores compressed kitchen hero photos, menu photos, and approved community meal photos (`max 3MB`, `image/jpeg, image/png, image/webp`).
2. **`private-uploads` (Private — Zero Public Access):** Stores sensitive bKash/Nagad receipt proofs and user-uploaded diet chart PDFs/images. Accessed strictly via short-lived `60-second` server-generated signed URLs for the owning user or `/admin`.

---

## 5. Migration `003_seed_dhaka_areas_and_sample_data.sql`

Save as `supabase/migrations/003_seed_dhaka_areas_and_sample_data.sql`. Notice the sample kitchen & coach are explicitly tagged `[SAMPLE]` so you replace them with real tasted partners before the January 1, 2027 launch.

```sql
-- ============================================================================
-- Migration 003: Dhaka Co-Op Ad Clusters & Sample Dev Seed Data
-- ============================================================================

INSERT INTO public.areas (slug, name_en, name_bn, cluster_id) VALUES
  -- Cluster 1: Dhanmondi / Mohammadpur / Farmgate
  ('dhanmondi',     'Dhanmondi',     'ধানমন্ডি',       'cluster_dhanmondi'),
  ('mohammadpur',   'Mohammadpur',   'মোহাম্মদপুর',    'cluster_dhanmondi'),
  ('lalmatia',      'Lalmatia',      'লালমাটিয়া',     'cluster_dhanmondi'),
  ('farmgate',      'Farmgate',      'ফার্মগেট',       'cluster_dhanmondi'),
  -- Cluster 2: Mirpur Belt
  ('mirpur-10',     'Mirpur 10',     'মিরপুর ১০',      'cluster_mirpur'),
  ('mirpur-1',      'Mirpur 1',      'মিরপুর ১',       'cluster_mirpur'),
  ('kazipara',      'Kazipara',      'কাজীপাড়া',      'cluster_mirpur'),
  ('shewrapara',    'Shewrapara',    'শেওড়াপাড়া',    'cluster_mirpur'),
  -- Cluster 3: Gulshan / Banani / Bashundhara / Badda
  ('gulshan',       'Gulshan',       'গুলশান',         'cluster_gulshan'),
  ('banani',        'Banani',        'বনানী',          'cluster_gulshan'),
  ('mohakhali',     'Mohakhali',     'মহাখালী',        'cluster_gulshan'),
  ('bashundhara',   'Bashundhara R/A','বসুন্ধরা আ/এ',  'cluster_gulshan'),
  ('badda',         'Badda',         'বাড্ডা',         'cluster_gulshan'),
  -- Cluster 4: Uttara / Nikunja
  ('uttara',        'Uttara',        'উত্তরা',         'cluster_uttara'),
  ('nikunja',       'Nikunja',       'নিকুঞ্জ',        'cluster_uttara'),
  -- Cluster 5: Motijheel / Khilgaon / Rampura
  ('motijheel',     'Motijheel',     'মতিঝিল',        'cluster_central'),
  ('khilgaon',      'Khilgaon',      'খিলগাঁও',        'cluster_central'),
  ('rampura',       'Rampura',       'রামপুরা',        'cluster_central'),
  ('bailey-road',   'Bailey Road',   'বেইলি রোড',      'cluster_central')
ON CONFLICT (slug) DO NOTHING;

-- [SAMPLE DEV SEED DATA — DELETE/REPLACE WITH REAL TASTED KITCHENS BEFORE JAN 1 LAUNCH]
WITH seeded_kitchen AS (
  INSERT INTO public.kitchens (
    slug, name, tagline, description, hero_image_url,
    area_slugs, min_meal_price, demo_price, demo_offer_text,
    diet_tags, delivery_slots, verification_tier, agreement_signed_at, is_active
  )
  VALUES (
    'sample-fit-tiffin-mirpur',
    '[SAMPLE] Fit Tiffin Mirpur',
    'Low-oil high-protein homemade boxes for students & gym bros',
    'Sample seed kitchen for local development & Playwright testing. Replace with real tasted partner before launch.',
    '/images/sample-meal-1.webp',
    ARRAY['mirpur-10', 'mirpur-1', 'kazipara', 'shewrapara'],
    155, 135, 'First Demo: ৳135 · Save ৳20',
    ARRAY['high_protein', 'budget_student', 'low_oil'],
    ARRAY['lunch', 'dinner'],
    'tasted', NOW(), TRUE
  )
  ON CONFLICT (slug) DO NOTHING
  RETURNING id
),
inserted_contact AS (
  INSERT INTO public.kitchen_contacts (kitchen_id, whatsapp_number, fb_page_url)
  SELECT id, '+8801700000001', 'https://facebook.com/sample-fit-tiffin'
  FROM seeded_kitchen
)
INSERT INTO public.menu_items (kitchen_id, name, description, category, price_bdt, calories_est, protein_g_est)
SELECT id, 'First-Time Demo Grilled Chicken Box', '150g grilled chicken breast, 1 cup brown/miniket rice, sauteed seasonal veg (1 tsp olive/soy oil)', 'demo', 135, 510, 39
FROM seeded_kitchen
UNION ALL
SELECT id, '5-Day Student Gym Lunch Plan', 'Mon–Fri high-protein deshi lunch box delivered to Mirpur 10 / Kazipara', 'weekly', 750, 520, 38
FROM seeded_kitchen;

WITH seeded_coach AS (
  INSERT INTO public.coaches (name, specialty, fee_bdt, bio, is_active)
  VALUES (
    '[SAMPLE] Coach Arafat',
    'Fat Loss & Deshi Hostel Macros',
    1500,
    'Sample dev coach entry for testing Option 3 Diet tab & polymorphic WhatsApp reveal.',
    TRUE
  )
  RETURNING id
)
INSERT INTO public.coach_contacts (coach_id, whatsapp_number, booking_note)
SELECT id, '+8801700000002', 'Message with your Ojon goal and daily food budget.'
FROM seeded_coach;
```
