-- ============================================================================
-- Migration 003: Dhaka Co-Op Ad Clusters & Sample Dev Seed Data
-- Reference: docs/04-DATABASE-RLS.md (§5)
-- NOTE: Delete/replace [SAMPLE] entries with real tasted partners before Jan 1, 2027 launch.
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
  -- Cluster 5: Motijheel / Khilgaon / Rampura / Bailey Road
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

-- [SAMPLE DEV COACH SEED DATA — SAFE TO RE-RUN]
WITH seeded_coach AS (
  INSERT INTO public.coaches (name, specialty, fee_bdt, bio, is_active)
  SELECT
    '[SAMPLE] Coach Arafat',
    'Fat Loss & Deshi Hostel Macros',
    1500,
    'Sample dev coach entry for testing Option 3 Diet tab & polymorphic WhatsApp reveal.',
    TRUE
  WHERE NOT EXISTS (
    SELECT 1 FROM public.coaches WHERE name = '[SAMPLE] Coach Arafat'
  )
  RETURNING id
)
INSERT INTO public.coach_contacts (coach_id, whatsapp_number, booking_note)
SELECT id, '+8801700000002', 'Message with your Ojon goal and daily food budget.'
FROM seeded_coach;
