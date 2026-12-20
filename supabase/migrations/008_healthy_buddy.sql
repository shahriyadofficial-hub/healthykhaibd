-- =============================================================================
-- Migration 008: HealthyBuddy Accountability & Privacy-First Matching Tables
-- Implements docs/MVP-EVOLUTION-PLAN.md (§3.B, §3.C)
--
-- Security invariants:
--   * ENABLE ROW LEVEL SECURITY on all 4 tables.
--   * REVOKE ALL FROM PUBLIC, anon (and authenticated direct access is blocked
--     because no client RLS policies are granted — all reads/writes route through
--     authenticated Next.js API routes using service_role after getSessionUser()).
--   * Zero PII: buddy_profiles never stores whatsapp_e164, real names, or exact
--     weight (only bucketed weight_zone like '60-69 kg').
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.buddy_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  handle text NOT NULL UNIQUE CHECK (char_length(handle) BETWEEN 3 AND 24),
  avatar_id text NOT NULL CHECK (avatar_id IN ('bowl', 'dumbbell', 'tea_cup', 'boiled_egg', 'running_shoe')),
  goal_type text NOT NULL CHECK (goal_type IN ('fat_loss', 'muscle_gain', 'budget_clean', 'everyday_fit')),
  weight_zone text NOT NULL CHECK (char_length(weight_zone) BETWEEN 3 AND 20),
  area_slug text REFERENCES public.areas(slug) ON DELETE SET NULL,
  bio_short text CHECK (bio_short IS NULL OR char_length(bio_short) <= 80),
  streak_count integer NOT NULL DEFAULT 0 CHECK (streak_count >= 0),
  ojon_score integer CHECK (ojon_score IS NULL OR (ojon_score BETWEEN 0 AND 100)),
  is_discoverable boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_buddy_profiles_discoverable
  ON public.buddy_profiles (is_discoverable, goal_type, area_slug);

CREATE TABLE IF NOT EXISTS public.buddy_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id)
);

-- Enforce a single connection record per unordered pair regardless of who initiated.
CREATE UNIQUE INDEX IF NOT EXISTS idx_buddy_connections_unique_pair
  ON public.buddy_connections (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS idx_buddy_connections_requester
  ON public.buddy_connections (requester_id, status);

CREATE INDEX IF NOT EXISTS idx_buddy_connections_addressee
  ON public.buddy_connections (addressee_id, status);

CREATE TABLE IF NOT EXISTS public.buddy_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  message_type text NOT NULL CHECK (message_type IN ('text', 'cheer')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 280),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_buddy_messages_pair_created
  ON public.buddy_messages (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id), created_at DESC);

CREATE TABLE IF NOT EXISTS public.buddy_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reported_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 2 AND 80),
  details text CHECK (details IS NULL OR char_length(details) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reporter_id <> reported_user_id)
);

CREATE INDEX IF NOT EXISTS idx_buddy_reports_reported_user
  ON public.buddy_reports (reported_user_id, created_at DESC);

-- Enable RLS on every HealthyBuddy table.
ALTER TABLE public.buddy_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buddy_reports ENABLE ROW LEVEL SECURITY;

-- Block direct client access; all access flows exclusively through authenticated
-- Next.js server routes using service_role after getSessionUser().
REVOKE ALL ON TABLE public.buddy_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.buddy_connections FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.buddy_messages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.buddy_reports FROM PUBLIC, anon, authenticated;
