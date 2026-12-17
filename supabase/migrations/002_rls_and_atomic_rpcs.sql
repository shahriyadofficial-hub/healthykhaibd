-- ============================================================================
-- Migration 002: Strict Row-Level Security (RLS) & Atomic Security RPCs
-- Reference: docs/04-DATABASE-RLS.md (§4)
-- Security Guarantees:
--   1. kitchen_contacts & coach_contacts have ZERO anon/authenticated policies
--      AND explicit REVOKE ALL privileges (defense-in-depth).
--   2. Contact reveal executes atomically inside reveal_contact_and_log RPC
--      after logging lead_reveals.
--   3. wallet_ledger cannot be inserted/modified by clients (enforced by RLS +
--      trg_wallet_ledger_immutable from Migration 001); all debits run through
--      pg_advisory_xact_lock + FOR UPDATE atomic RPCs.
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
