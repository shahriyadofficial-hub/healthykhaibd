-- Migration 007: Hide [SAMPLE] dev seed listings before launch.
-- Non-destructive: rows are deactivated, not deleted, so dev and E2E fixtures can be re-enabled
-- locally with `UPDATE ... SET is_active = true`. Real tasted kitchens replace them via /admin.
UPDATE public.kitchens
SET is_active = false
WHERE name LIKE '[SAMPLE]%';

UPDATE public.coaches
SET is_active = false
WHERE name LIKE '[SAMPLE]%';
