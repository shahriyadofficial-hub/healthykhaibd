-- ============================================================================
-- Migration 004: Revoke Direct RPC Execute on Trigger Function
-- Reference: Supabase Security Advisor (lint 0028/0029)
-- Trigger functions should not be directly callable by anon/authenticated roles.
-- ============================================================================

REVOKE ALL ON FUNCTION public.recalc_kitchen_stats() FROM PUBLIC, anon, authenticated;
