-- HealthyKhai — Migration 009: Kitchen Reports & Trust Signals (U11)
-- Creates `public.kitchen_reports` with RLS enabled and zero public/anon/authenticated
-- direct access. Writes and reads go strictly through server `service_role` routes.

CREATE TABLE IF NOT EXISTS public.kitchen_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  reporter_user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  ip_hash text NOT NULL,
  reason text NOT NULL CHECK (reason IN (
    'wrong_price',
    'unreachable',
    'hygiene_concern',
    'misleading_menu',
    'spam_or_fake',
    'other'
  )),
  details text NULL CHECK (details IS NULL OR char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_reports_kitchen_created
  ON public.kitchen_reports (kitchen_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_kitchen_reports_status_created
  ON public.kitchen_reports (status, created_at DESC);

ALTER TABLE public.kitchen_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.kitchen_reports FROM PUBLIC;
REVOKE ALL ON TABLE public.kitchen_reports FROM anon;
REVOKE ALL ON TABLE public.kitchen_reports FROM authenticated;
