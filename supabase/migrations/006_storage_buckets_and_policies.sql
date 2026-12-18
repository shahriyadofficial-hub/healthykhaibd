-- ============================================================================
-- Migration 006: Supabase Storage Buckets (T-25 Pre-Launch Prep)
-- Buckets:
--   1. public-media    (public read, 3MB limit, JPEG/PNG/WebP — meal photos)
--   2. private-uploads (private, 5MB limit, JPEG/PNG/WebP/PDF — receipts & diet charts)
--
-- Security Invariant (AGENTS.md §4.5):
--   - All uploads flow through Next.js API routes (magic-byte + EXIF validated)
--     using server service_role; anon/authenticated have zero direct upload rights.
--   - private-uploads has public=false and zero client read policies; receipts
--     and diet charts are served strictly via 60-second server signed URLs.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'public-media',
    'public-media',
    TRUE,
    3145728,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'private-uploads',
    'private-uploads',
    FALSE,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  )
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
