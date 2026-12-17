-- ============================================================================
-- Migration 005: Upcoming Phase 2 Schema (Locked Behind Feature Flags in MVP)
-- Covers:
--   1. kitchen_owners (seller-to-kitchen ownership & admin approval link)
--   2. kitchen_inventory_batches (daily slot capacity, orders count, delivery windows)
--   3. kitchen_ingredients & menu_item_ingredients (BOM recipe + bazar planner)
--   4. meal_subscriptions (custom-date weekly/monthly subscriptions)
--
-- Security Invariants (AGENTS.md §4, docs/04-DATABASE-RLS.md):
--   - Strict RLS enabled on ALL 5 tables (deny-by-default).
--   - Explicit REVOKE ALL FROM PUBLIC, anon to guarantee zero public/anon leakage.
--   - Owner/admin policies use TO authenticated + cached (select auth.uid()).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. KITCHEN OWNERS (SELLER PORTAL & ADMIN APPROVAL LINKAGE)
-- ----------------------------------------------------------------------------
CREATE TABLE public.kitchen_owners (
  user_id             UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kitchen_id          UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  role                TEXT NOT NULL DEFAULT 'owner'
                      CHECK (role IN ('owner', 'manager')),
  approved_by_admin_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, kitchen_id)
);

CREATE INDEX idx_kitchen_owners_kitchen_id
  ON public.kitchen_owners (kitchen_id);

-- ----------------------------------------------------------------------------
-- 2. KITCHEN INVENTORY BATCHES (ORDERS COUNT & DELIVERY TIME WINDOWS)
-- ----------------------------------------------------------------------------
CREATE TABLE public.kitchen_inventory_batches (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id            UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  batch_date            DATE NOT NULL,
  delivery_slot         TEXT NOT NULL CHECK (delivery_slot IN ('breakfast', 'lunch', 'dinner')),
  delivery_window_label TEXT NOT NULL CHECK (char_length(trim(delivery_window_label)) >= 3),
  max_boxes             INT NOT NULL CHECK (max_boxes > 0),
  orders_count          INT NOT NULL DEFAULT 0 CHECK (orders_count >= 0),
  prep_status           TEXT NOT NULL DEFAULT 'scheduled'
                        CHECK (prep_status IN ('scheduled', 'prepping', 'dispatched', 'completed')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (kitchen_id, batch_date, delivery_slot)
);

CREATE INDEX idx_kitchen_inventory_batches_kitchen_date
  ON public.kitchen_inventory_batches (kitchen_id, batch_date);

-- ----------------------------------------------------------------------------
-- 3. KITCHEN INGREDIENTS & MENU ITEM RECIPE BOM ("WHAT TO BUY" BAZAR PLANNER)
-- ----------------------------------------------------------------------------
CREATE TABLE public.kitchen_ingredients (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id         UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  name               TEXT NOT NULL CHECK (char_length(trim(name)) >= 1),
  unit               TEXT NOT NULL CHECK (char_length(trim(unit)) >= 1),
  stock_qty          NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  reorder_threshold  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (reorder_threshold >= 0),
  unit_cost_bdt      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (unit_cost_bdt >= 0),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (kitchen_id, name)
);

CREATE INDEX idx_kitchen_ingredients_kitchen_id
  ON public.kitchen_ingredients (kitchen_id);

CREATE TABLE public.menu_item_ingredients (
  menu_item_id     UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  ingredient_id    UUID NOT NULL REFERENCES public.kitchen_ingredients(id) ON DELETE CASCADE,
  qty_per_serving  NUMERIC(10,3) NOT NULL CHECK (qty_per_serving > 0),
  PRIMARY KEY (menu_item_id, ingredient_id)
);

CREATE INDEX idx_menu_item_ingredients_ingredient_id
  ON public.menu_item_ingredients (ingredient_id);

-- ----------------------------------------------------------------------------
-- 4. MEAL SUBSCRIPTIONS (WEEKLY / MONTHLY CUSTOM DATES & SKIPPED DATES)
-- ----------------------------------------------------------------------------
CREATE TABLE public.meal_subscriptions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kitchen_id           UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  plan_type            TEXT NOT NULL CHECK (plan_type IN ('weekly', 'monthly')),
  meal_slot            TEXT NOT NULL CHECK (meal_slot IN ('lunch', 'dinner', 'both')),
  start_date           DATE NOT NULL,
  end_date             DATE NOT NULL,
  custom_dates         DATE[] NOT NULL DEFAULT '{}',
  skipped_dates        DATE[] NOT NULL DEFAULT '{}',
  status               TEXT NOT NULL DEFAULT 'upcoming_preview'
                       CHECK (status IN ('upcoming_preview', 'paused', 'active', 'cancelled')),
  estimated_total_bdt  INT NOT NULL CHECK (estimated_total_bdt >= 0),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_meal_subscriptions_date_range CHECK (end_date >= start_date)
);

CREATE INDEX idx_meal_subscriptions_user_created
  ON public.meal_subscriptions (user_id, created_at DESC);
CREATE INDEX idx_meal_subscriptions_kitchen_status
  ON public.meal_subscriptions (kitchen_id, status);

-- ----------------------------------------------------------------------------
-- 5. STRICT ROW-LEVEL SECURITY (ZERO ANON/PUBLIC LEAKAGE)
-- ----------------------------------------------------------------------------
ALTER TABLE public.kitchen_owners            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_ingredients       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_ingredients     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_subscriptions        ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.kitchen_owners            FROM PUBLIC, anon;
REVOKE ALL ON public.kitchen_inventory_batches FROM PUBLIC, anon;
REVOKE ALL ON public.kitchen_ingredients       FROM PUBLIC, anon;
REVOKE ALL ON public.menu_item_ingredients     FROM PUBLIC, anon;
REVOKE ALL ON public.meal_subscriptions        FROM PUBLIC, anon;

-- Kitchen owners can read their own ownership records; admins can read all.
-- Writes remain restricted to server service_role so users cannot self-approve ownership.
CREATE POLICY "owner_or_admin_read_kitchen_owners"
  ON public.kitchen_owners FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = public.kitchen_owners.user_id
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  );

-- Approved kitchen owners and admins can manage inventory batches for their kitchen.
CREATE POLICY "kitchen_owner_or_admin_manage_batches"
  ON public.kitchen_inventory_batches FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.kitchen_owners ko
      WHERE ko.kitchen_id = public.kitchen_inventory_batches.kitchen_id
        AND ko.user_id = (select auth.uid())
        AND ko.approved_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.kitchen_owners ko
      WHERE ko.kitchen_id = public.kitchen_inventory_batches.kitchen_id
        AND ko.user_id = (select auth.uid())
        AND ko.approved_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  );

-- Approved kitchen owners and admins can manage ingredients for their kitchen.
CREATE POLICY "kitchen_owner_or_admin_manage_ingredients"
  ON public.kitchen_ingredients FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.kitchen_owners ko
      WHERE ko.kitchen_id = public.kitchen_ingredients.kitchen_id
        AND ko.user_id = (select auth.uid())
        AND ko.approved_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.kitchen_owners ko
      WHERE ko.kitchen_id = public.kitchen_ingredients.kitchen_id
        AND ko.user_id = (select auth.uid())
        AND ko.approved_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  );

-- Approved kitchen owners and admins can manage recipe BOM links for their menu items.
CREATE POLICY "kitchen_owner_or_admin_manage_menu_ingredients"
  ON public.menu_item_ingredients FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.menu_items mi
      JOIN public.kitchen_owners ko ON ko.kitchen_id = mi.kitchen_id
      WHERE mi.id = public.menu_item_ingredients.menu_item_id
        AND ko.user_id = (select auth.uid())
        AND ko.approved_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.menu_items mi
      JOIN public.kitchen_owners ko ON ko.kitchen_id = mi.kitchen_id
      JOIN public.kitchen_ingredients ki
        ON ki.id = public.menu_item_ingredients.ingredient_id
       AND ki.kitchen_id = mi.kitchen_id
      WHERE mi.id = public.menu_item_ingredients.menu_item_id
        AND ko.user_id = (select auth.uid())
        AND ko.approved_at IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  );

-- Consumers can read/manage only their own subscriptions; approved kitchen owners
-- can view subscriptions targeting their kitchen, and admins can inspect all.
CREATE POLICY "user_or_admin_manage_own_subscriptions"
  ON public.meal_subscriptions FOR ALL
  TO authenticated
  USING (
    (select auth.uid()) = public.meal_subscriptions.user_id
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  )
  WITH CHECK (
    (select auth.uid()) = public.meal_subscriptions.user_id
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid()) AND u.role = 'admin'
    )
  );

CREATE POLICY "kitchen_owner_read_kitchen_subscriptions"
  ON public.meal_subscriptions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.kitchen_owners ko
      WHERE ko.kitchen_id = public.meal_subscriptions.kitchen_id
        AND ko.user_id = (select auth.uid())
        AND ko.approved_at IS NOT NULL
    )
  );
