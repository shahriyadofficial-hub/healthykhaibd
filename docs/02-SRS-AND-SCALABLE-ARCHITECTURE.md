# Software Requirements Specification (SRS) & Scalable Architecture: HealthyKhai (by Ojon)

**Document ID:** `context/02-srs-and-scalable-architecture.md` (Architecture Blueprint)\
**Version:** 1.1\
**Date:** December 17, 2026\
**Dependencies:** `context/01-branding-design.md`, `context/02-prd.md`, `context/04-database-rls.md`\
**Architecture Goal:** Ship a blazing-fast, mobile-first Dhaka MVP by January 1, 2027, built on a **modular plug-in architecture** that expands cleanly into AI/Coach Diet Planning, Fitness Roadmaps, Gym Partnerships, and In-App Health Commerce without rewriting the core codebase.

> **How SRS Complements PRD:** `context/02-prd.md` governs the **January 1 MVP scope** (user stories, Given/When/Then acceptance criteria, edge cases, and PostHog telemetry). This SRS governs **system-wide functional IDs (`FR-101`–`FR-118`)**, non-functional engineering targets, strict `src/modules/` domain boundaries, and multi-phase schema extensibility. Where any detail evolves, `01-branding-design.md` owns design tokens and `04-database-rls.md` owns exact SQL DDL.

---

## 1. Product Vision & Architectural Philosophy

### 1.1 Purpose

**HealthyKhai** (`healthykhaibd.com`) is a hyper-local healthy homemade meal discovery, diet-matching, and community-review platform for Dhaka. Visitors explore area-matched kitchens freely without a login wall, engage with a playful Banglish/Gen-Z health check (*"Apnar Ojon Koto?"*), unlock direct kitchen WhatsApp contacts via frictionless WhatsApp verification, earn verified review credits, and gradually unlock diet planning, calorie insights, fitness roadmaps, and health gear commerce.

### 1.2 Core Architectural Principles (Built for Massive Future Expansion)

1. **Modular Vertical Domains (`src/modules/`):** Separate the codebase into clean domain modules matching `docs/03-TRD.md` (`src/modules/auth`, `src/modules/kitchens`, `src/modules/ojon-profile`, `src/modules/reviews-wallet`, `src/modules/diet-engine`, `src/modules/calories`, `src/modules/admin`, plus `src/modules/_future_stubs/` for `fitness-roadmap`, `gym-partners`, and `store`) so Phase 2 and Phase 3 verticals drop in without touching Phase 1 tables or UI.
2. **Zero-Friction Public Browsing, High-Intent Gated Actions:** Every discovery page is SSR/ISR-rendered for instant mobile load on Bangladeshi 4G networks and Google SEO indexing; authentication is triggered *only* at high-intent moments (revealing kitchen/coach WhatsApp, submitting a review, saving private diet uploads, or claiming/redeeming wallet credits).
3. **Zero-Escrow Operational Clarity:** No payment gateway or delivery tracking in Phase 1. Every kitchen detail page, reveal sheet, and `/list-your-kitchen` onboarding form explicitly states that meals are prepared, priced, delivered, and paid directly to the independent kitchen (backed by a signed 1-page responsibility acknowledgment, sample tasting, and rapid complaint delisting).
4. **Anti-AI-Slop Apple-Grade Craft:** Reject generic purple-blue SaaS templates, stock cards, and robotic copy. Build an editorial, tactile, responsive web app inspired by Apple Health + Apple Product Pages—with expressive typography, intentional gradients (including display gradient text), spring-physics micro-interactions, and warm Banglish wit (preserving `[LOGO_SVG_TBD]` and open founder `[TBD]` slots until locked).

---

## 2. User Personas & Core Journeys

| Persona | Profile | Primary Pain Point | Key Entry Hook |
| :--- | :--- | :--- | :--- |
| **1. Hostel / University Student ("Tanim, 22")** | Lives in Mirpur/Dhanmondi mess or hall; hits the gym 4x/week; tight budget (৳130–৳200/meal). | Mess food is all oil and rice; cannot cook chicken breast or eggs daily. | Meme Group -> *"Apnar Ojon Koto?"* -> Filters Mirpur under ৳180 -> Demo Meal Reveal. |
| **2. Busy Corporate Pro ("Nusrat, 27")** | Works 9–7 in Gulshan/Banani; wants clean weight management. | Foodpanda healthy bowls cost ৳450+; no time to meal-prep. | Co-Op Meta Ad -> Area filter Gulshan/Banani -> Verified reviews -> Weekly subscription. |
| **3. Solo Dieter at Home ("Rafiq, 25")** | Lives with family in Uttara; wants fat loss without making mom cook twice. | Family cooks rich traditional meals; hard to stay consistent alone. | Bangla "Day 1" Reel -> Diet Plan Tab -> Matches nearby kitchen with calorie-labeled boxes. |
| **4. Home Kitchen Owner ("Apa's Fit Kitchen")** | Cooks 20–50 healthy boxes/day in Mohammadpur; markets via Facebook. | High solo ad cost, poor graphics, zero review credibility, hates Foodpanda 25%+ cuts. | WhatsApp Outreach -> Free listing + Weekly lead report + Co-Op Meta Ad pool. |
| **5. Fitness Coach / Gym Partner (Phase 2–3)** | Online Bangladeshi coach or local neighborhood gym owner. | Wants steady leads for coaching/memberships & trusted meal partners for clients. | Coach Directory listing + Gym QR co-branding. |

---

## 3. Phased Functional Requirements (MVP -> Ecosystem)

### Phase 1: MVP Launch (Target: Jan 1, 2027)

#### Module 1.1: Interactive "Apnar Ojon Koto?" Onboarding & Ojon Profile

* **FR-101 (Hero Hook):** Homepage opens immediately with an interactive, tactile dial/slider widget asking **"Apnar ojon koto? (kg)"** with playful, culturally witty Banglish micro-reactions as the user drags the slider (never body-shaming—always playful, gym-positive, and supportive, e.g., *"Bulking season cholche?"*, *"Lean machine mode!"*, *"Ojon baraben naki komaben—amra achi!"*).
* **FR-102 (Quick Goal & Area Picker):** 2-tap continuation asking: (a) Goal (`Fat Loss`, `Lean Muscle / Gym`, `Clean Maintenance`, `Budget Hostel Survival`), and (b) Dhaka Area (`Dhanmondi`, `Mirpur`, `Uttara`, `Gulshan/Banani`, `Mohammadpur`, `Bashundhara/Badda`, `Motijheel/Khilgaon`, etc.).
* **FR-103 (Instant Personalized Output):** Without requiring sign-in, immediately displays an estimated daily calorie & protein target (using Mifflin-St Jeor formula with transparent assumptions) + dynamically re-ranks the **nearest matching healthy kitchens** below the fold.
* **FR-104 (Fun Extended Habit Profile — Optional & Gamified):** Signed-in or exploring users can answer bite-sized Gen-Z / Banglish lifestyle cards (daily screen time, push-up count, sleep hours, cha/sugar cups per day, water intake, step count) to generate a shareable `9:16` **"Dhaka Health Score Card"** PNG client-side via dynamically imported `html-to-image` (strictly excluding private PII/phone numbers -> organic viral loop).

#### Module 1.2: Hyper-Local Kitchen Directory & Detail Pages

* **FR-105 (Public Exploration):** Browse kitchens by Area, Price Range (৳100–150, ৳150–220, ৳220+), Diet Tag (`High Protein`, `Low Carb / Keto`, `Balanced Deshi`, `Budget Student`, `Calorie Counted`), Delivery Slot (`Lunch`, `Dinner`, `Both`), and Rating.
* **FR-106 (Kitchen Profile Page):** Displays:
  * Kitchen hero imagery, hygiene/tasting status badge (`HealthyKhai Tasted` / `Community Listed`), delivery coverage zones, and direct pricing (Demo Box price, Weekly plan, Monthly plan).
  * Transparent Menu Table with item descriptions, approximate calories/protein (when provided), and **Special First-Time Demo Discount** badge.
  * Verified Community Reviews with meal photos and aggregate star score.
  * Clear operational notice: *"Direct Kitchen Order — Pay via bKash/Nagad/Cash directly to the kitchen. HealthyKhai lists and verifies community feedback; food preparation and delivery are handled by the kitchen."*

#### Module 1.3: WhatsApp-Gated Contact Reveal & Attribution Tracking

* **FR-107 (Reveal Gate):** Kitchen phone number, WhatsApp deep-link (`wa.me/880...`), and Facebook page link remain masked behind a primary CTA: **"Reveal Kitchen WhatsApp & Unlock Demo Code"**.
* **FR-108 (Frictionless WhatsApp Sign-In):** Clicking the CTA opens a minimal glassmorphic bottom sheet requesting the user's Name + Bangladeshi WhatsApp number (`+8801[3-9]XXXXXXXX`, normalizing `01...`, `8801...`, and Bengali digits `০-৯`) plus a hidden bot honeypot (`company_website`). Supports dual-mode `AUTH_MODE`: (a) **`whatsapp_inbound` (Default):** zero-cost Click-to-WhatsApp 5-min nonce (`VERIFY HK-7392` sent to `[OFFICIAL_WHATSAPP_NUMBER_TBD]`) confirmed via n8n/Meta webhook, or (b) **`instant_soft_verify` (Day-1 Fallback):** Upstash IP rate-limited instant `HttpOnly` `hk_session` cookie. Unlocked sheets always render both `Open WhatsApp` and `1-Tap Copy Phone + Copy Demo Message` for FB/IG in-app browser compatibility.
* **FR-109 (Reveal Logging & Follow-Up Trigger):** Every `POST /api/kitchens/[id]/reveal` writes a row to polymorphic `lead_reveals` (`user_id`, `target_type`, `target_id`, `area_slug`, `package_interest`, `demo_code`, `utm_source`, `revealed_at`, `followup_sent_at`, `converted_to_order`). Fires an async webhook payload to **n8n** to trigger the 36-hour post-reveal review knock.

#### Module 1.4: Verified Review System & HealthyWallet (৳10/Review -> ৳100 Threshold)

* **FR-110 (Review Submission):** Authenticated users submit ratings (1–5 stars across Overall, Taste, Hygiene/Packaging, Portion/Macros, On-Time Delivery), written review (`>= 20 characters`), and **mandatory meal photo** (`<= 3MB`, magic-byte verified `JPEG/PNG/WebP`, client EXIF stripped, SHA-256 deduplicated against `reviews.photo_sha256`) plus optional bKash/receipt proof (stored in private `private-uploads` bucket, signed URLs only). Self-reviews where `user.whatsapp_number === kitchen_contacts.whatsapp_number` are blocked.
* **FR-111 (Anti-Fraud Wallet Engine):**
  * Immutable append-only `wallet_ledger` derives `pending_bdt`, `available_bdt`, and `redeemed_bdt` per user (`SUM(amount_bdt)`—no mutable balance column).
  * Each admin-approved verified review credits **+৳10** (strictly enforced via `check_review_reward_eligibility`: max 1 rewarded review per kitchen per 7 days, max 3/week per user).
  * Users can redeem credits via the advisory-locked `request_wallet_redemption` RPC (`pg_advisory_xact_lock`) as (a) **Partner Discount Vouchers** (`>= ৳20`) or (b) **bKash/Nagad payout requests** (`>= ৳100`), with shared `payout_number` multi-account warnings surfaced in `/admin`.
* **FR-112 (Quality Guardrail & Complaint Flagging):** Reviews with `<= 2 stars` or hygiene flags automatically increment a kitchen's risk counter and alert admins for tasting re-check or delisting.

#### Module 1.5: Diet Plan Tab (3-Tier Cost-Smart Engine) + Calorie & Health Insights

* **FR-113 (Option 1 — Upload Existing Diet Plan):** Users upload a PDF/image (`<= 5MB`, magic-byte verified) or paste text of their doctor/coach diet chart; app stores uploaded files privately in `private-uploads` (served only via `60-second` signed URLs) and maps key meal tags (e.g., *grilled chicken, brown rice, boiled egg, mixed veg*) to nearby kitchens serving matching items.
* **FR-114 (Option 2 — Smart Zero-Cost / Low-Cost AI Diet Generator):**
  * **Hybrid Cost-Zero Design:** Collects structured questionnaire inputs (weight, height, age, activity, budget in BDT, deshi food preferences, allergies). Generates (a) an instant rule-based **Deshi Macro & Meal Blueprint** locally on the server (৳0 API cost), PLUS (b) a **1-click Copyable Master AI Prompt** pre-filled with their exact stats (so users can paste into Gemini/ChatGPT free) OR optional rate-limited Gemini Flash API generation (1 free plan/user/7 days with silent fallback to local).
  * Automatically recommends the **top 3 nearby kitchens** matching their daily calorie & budget tier.
* **FR-115 (Option 3 — Expert Coach Consultation):** Curated directory of partnered online Bangladeshi fitness coaches/nutritionists showing specialty, fee, and credentials; clicking Connect triggers the same WhatsApp reveal gate, reads locked `coach_contacts` server-side only, and logs `lead_reveals(target_type='coach')`.
* **FR-116 (Calorie Tracker & Health Insights Tab):** Lightweight **Deshi Food Calorie Lookup** (bhat, dal, dim bhaji, murgir mangsho, ruti, singara, cha, grilled chicken, oats) with 1-tap daily meal logging, visual macro ring (Apple Health style), and bite-sized Bangla/Banglish health insight cards.

#### Module 1.6: Admin & Kitchen Operations Dashboard (Lightweight MVP)

* **FR-117 (Admin Panel):** Protected route `/admin` (verified server-side against `users.role === 'admin'` with audit logging) to: (a) add/edit/approve/delist kitchens (auto-flagged when `complaint_count >= 2`) and trigger `revalidateTag('kitchens')`, (b) view WhatsApp reveal logs & export weekly per-kitchen lead reports, (c) approve/reject pending photo reviews (`60s` signed receipt URLs) & `+৳10` wallet credits, (d) process `৳100` withdrawal requests (checking multi-account `payout_number` flags), and (e) publish Co-Op Ad transparent spend summaries (`[COOP_AD_PRICE_TBD]` cluster pool baseline).
* **FR-118 (Kitchen Application Form):** Public `/list-your-kitchen` page with menu summary, area selection, demo discount offer (`[DEMO_DISCOUNT_STANDARD_TBD]` baseline), and mandatory digital acceptance checkbox of the 1-page Kitchen Responsibility Acknowledgment (`agreement_signed_at`).

---

### Phase 2 & Phase 3: Modular Expansion Roadmap (Built Into the Schema Now)

| Phase | Module | Capabilities | Schema Hook Already Reserved |
| :--- | :--- | :--- | :--- |
| **Phase 2** | **Fitness Roadmap Engine** | AI + Coach workout splits (Home / Hostel / Gym), progressive overload tracker, push-up/strength milestones tied to Ojon Profile. | `fitness_plans`, `habit_checkins` (Migration `004`) |
| **Phase 2** | **Verified & Featured Kitchen Tiers** | Paid "HealthyKhai Verified" badges, area-top pinning, automated weekly ROI dashboard for kitchen owners, self-serve Co-Op Ad pool top-ups. | `kitchens.owner_user_id`, `kitchen_subscriptions`, `ad_pool_cycles` |
| **Phase 3** | **In-App Health & Gym Marketplace** | Curated store tab for food scales, whey protein, resistance bands, meal prep boxes, peanut butter, oats (affiliate or direct vendor reveals). | `products`, `product_contacts`, `lead_reveals (target_type='product')` |
| **Phase 3** | **Local Gym Partnership Network** | Area gym directory, exclusive member QR promo codes (`GYM-MIRPUR10`), revenue-share attribution per gym partner. | `gym_partners.referral_code`, `users.acquired_gym_id`, `lead_reveals.gym_partner_id` |
| **Phase 3** | **Community Challenges & Debates** | In-app 30-day streak leaderboards, weekly food/fitness polls, and user-submitted transformation stories. | `community_polls`, `habit_checkins` |

---

## 4. Non-Functional Requirements (Bangladesh-First Engineering)

* **Performance (Dhaka Mobile Reality):** 90%+ traffic arrives via Facebook/Instagram in-app browsers on mid-range Android phones (`390x844` first) over variable 4G. Target **LCP < 1.8s**, initial JS bundle `< 150KB gzipped` (enforced via `<LazyMotion features={domAnimation} strict>` and `next/dynamic`), **WebP/AVIF** primary images with **JPEG fallback** via `next/image` / Cloudinary (`aspect-[16/10]`, `CLS < 0.1`), and warm-sand shimmer skeletons (`#EFECE6`).
* **Touch & Accessibility Ergonomics:** Minimum **`44x44px`** touch targets with `>= 8px` spacing, `>= 4.5:1` text contrast, visible keyboard focus rings, and Lucide SVG icons only (no emoji icons).
* **Bilingual & Banglish First-Class Support:** Clean UTF-8 support for **Bangla (`Hind Siliguri`, `line-height >= 1.55`)** paired with `Plus Jakarta Sans` / `Bricolage Grotesque` + `DM Sans` and `tabular-nums`; zero font layout shift (`next/font`).
* **SEO & Social Sharing (OG Tags):** Every kitchen page (`/kitchen/[slug]`) and area page (`/dhaka/[area]`) generates dynamic Open Graph cards (`opengraph-image.tsx`) so sharing a link on Facebook/WhatsApp displays rich pricing, star rating, and demo offer previews.
* **Security & Privacy:**
  * Strict **Row-Level Security (RLS)** on all Supabase tables—`kitchen_contacts`, `coach_contacts`, and `whatsapp_verifications` have **zero** public client read policies; contacts are fetched *only* via server-side `service_role` after session & rate-limit validation.
  * Rate limiting (Upstash Redis free tier, fallback Supabase rate-limit table) on auth/reveal/review/redeem/AI endpoints to stop scraping and spam.
  * Input validation with **Zod**, magic-byte + EXIF-stripped review uploads (`<= 3MB` photos, `<= 5MB` diet PDFs in `private-uploads` served via `60s` signed URLs), `timingSafeEqual` webhook verification, and atomic advisory-locked wallet debits.

---

## 5. Scalable Database Blueprint (Supabase PostgreSQL)

Using **PostgreSQL (Supabase Free Tier: 500MB DB, 50k MAU, Row-Level Security, Edge Functions)** gives relational integrity for wallet ledgers, lead attribution, and multi-vertical expansion far more cleanly than NoSQL.

### Core Tables (Authoritative DDL in `context/04-database-rls.md`)

| Table | Key Columns | Purpose & Future Extensibility |
| :--- | :--- | :--- |
| `users` | `id (uuid)`, `whatsapp_number (unique +8801)`, `display_name`, `area_slug`, `role ('user'\|'kitchen'\|'coach'\|'admin')`, `whatsapp_opt_out`, `created_at`, `updated_at` | Unified identity across marketplace, reviews, diet plans, and future gym store (includes `STOP` opt-out compliance). |
| `whatsapp_verifications` | `id`, `whatsapp_number`, `display_name`, `nonce (unique)`, `status ('pending'\|'verified'\|'expired')`, `expires_at`, `verified_at` | Ephemeral 5-min tokens for zero-cost inbound WhatsApp verification (`RLS: server-only`). |
| `ojon_profiles` | `user_id (pk)`, `weight_kg`, `height_cm`, `goal_type`, `daily_calorie_target`, `daily_protein_g`, `habits_json (jsonb)`, `ojon_score`, `updated_at` | Stores weight, targets, and playful Gen-Z habits (screen time, push-ups, cha cups) in flexible JSONB. |
| `areas` & `area_requests` | `areas(slug pk, name_en, name_bn, cluster_id, is_active)` · `area_requests(id, area_name, whatsapp_optional, ip_hash)` | Powers hyper-local filtering, Co-Op Meta Ad clusters, and empty-area demand voting. |
| `kitchens` | `id`, `slug`, `name`, `tagline`, `description`, `hero_image_url`, `area_slugs (GIN text[])`, `min_meal_price`, `demo_price`, `demo_offer_text`, `diet_tags (GIN text[])`, `delivery_slots`, `verification_tier ('listed'\|'tasted'\|'verified_partner')`, `agreement_signed_at`, `avg_rating`, `review_count`, `complaint_count`, `is_active` | **Public table** (safe for SEO/browsing). Contains *zero* private WhatsApp/contact columns. |
| `kitchen_contacts` | `kitchen_id (pk/fk)`, `whatsapp_number`, `fb_page_url`, `instagram_url`, `order_instructions`, `updated_at` | **Locked table (RLS zero client read)**. Accessible only server-side after user auth + `lead_reveals` write. |
| `menu_items` | `id`, `kitchen_id`, `name`, `description`, `category ('demo'\|'daily'\|'weekly'\|'monthly')`, `price_bdt`, `calories_est`, `protein_g_est`, `image_url`, `is_available` | Powers menu display and AI diet-to-kitchen matching. |
| `lead_reveals` | `id`, `user_id`, `target_type ('kitchen'\|'coach'\|'product')`, `target_id`, `area_slug`, `package_interest`, `demo_code`, `utm_source`, `revealed_at`, `followup_sent_at`, `converted_to_order` | Polymorphic lead tracker—works for kitchens today, coaches & gym products tomorrow. |
| `reviews` | `id`, `user_id`, `kitchen_id`, `lead_reveal_id`, `rating_overall`, `rating_taste`, `rating_hygiene`, `rating_portion`, `rating_delivery`, `comment`, `meal_photo_url`, `receipt_path`, `photo_sha256 (unique)`, `hygiene_flag`, `status ('pending'\|'approved'\|'rejected')`, `reward_eligible`, `moderation_note`, `created_at`, `moderated_at` | Anti-fraud verified review store with SHA-256 photo dedupe and stats recalc trigger. |
| `wallet_ledger` | `id`, `user_id`, `amount_bdt`, `entry_type ('review_reward'\|'voucher_redeem'\|'withdrawal_request'\|'withdrawal_paid'\|'reversal')`, `reference_id`, `status ('pending'\|'available'\|'processing'\|'completed'\|'reversed')`, `voucher_code`, `payout_method`, `payout_number`, `provider_txn_id`, `created_at`, `updated_at` | Immutable append-only ledger (balance = `SUM(amount_bdt)`—never store mutable balance!). |
| `diet_plans` | `id`, `user_id`, `source_type ('uploaded'\|'local_blueprint'\|'ai_generated'\|'coach_assigned')`, `plan_json`, `private_file_path`, `matched_kitchen_ids (uuid[])`, `created_at` | Supports all 3 diet plan tiers with `private-uploads` 60s signed URLs. |
| `calorie_logs` | `id`, `user_id`, `logged_date`, `food_id`, `calories_kcal`, `protein_g` | Syncs daily Deshi calorie & protein logs from `/calories` for signed-in users (`RLS: owner-only`). |
| `coaches` & `coach_contacts` | `coaches(id, name, specialty, fee_bdt, bio, avatar_url, is_active)` · `coach_contacts(coach_id pk, whatsapp_number, booking_note)` | Powers Expert Consultation tab (Option 3) using the same locked-contact pattern as kitchens. |
| `ad_pool_cycles` | `id`, `cluster_id`, `week_start`, `total_spend_bdt`, `participating_kitchens (jsonb)`, `leads_generated`, `proof_screenshot_url`, `published_at` | Powers transparent Co-Op Meta Ads reporting for kitchens (`/partners/ads`). |
| `admin_audit_logs` | `id`, `admin_id`, `action`, `target_type`, `target_id`, `metadata`, `created_at` | Immutable server-only audit trail of review moderations, kitchen delistings, and payouts (`RLS: server-only`). |
| `gym_partners` & `products` | `gym_partners(id, name, area_slug, referral_code, is_active)` · `products(id, slug, title, category, price_bdt, vendor_name, is_active)` | Reserved Phase 2–3 schema stubs (zero runtime overhead in MVP). |

### System Architecture Flow

```mermaid
flowchart LR
    U["Mobile User (FB/IG/Web)"] --> N["Next.js App Router (Vercel Free)"]
    N -->|"Public Read (SSR/ISR)"| SB_PUB["Supabase Postgres (Public Kitchens & Reviews)"]
    N -->|"POST /reveal (WhatsApp Verified)"| SB_SEC["Supabase RPC + Locked Contacts + Lead Log"]
    SB_SEC -->|"Webhook"| N8N["n8n Automation (Free Self-Hosted / Cloud)"]
    N8N -->|"Wait 36 Hours"| WA["WhatsApp Follow-Up Knock"]
    WA -->|"Photo Review Link"| N
    N -->|"Admin Approve"| WL["Wallet Ledger (+10 BDT / 100 BDT Payout)"]
```

---

## 6. Apple-Inspired, Anti-AI-Slop UI/UX Design Specification

To guarantee the site feels like a **bespoke consumer health brand** (think Apple Health + Kinfolk editorial food photography + Dhaka Gen-Z warmth) rather than a generic LLM dashboard:

### 6.1 Anti-Patterns Strictly Banned

* **NO** generic indigo/purple/violet dark-mode SaaS gradients (`#6366f1` / `#8b5cf6`).
* **NO** robotic Inter/Roboto everywhere with uniform 3-column icon cards or emojis used as UI icons (`🚀`, `✨`, `🔥`) — use Lucide SVG icons only.
* **NO** cluttered text walls, pure `#000000` black text, or login gates blocking the first screen.

### 6.2 Visual Identity Tokens (Canonical Definitions in `context/01-branding-design.md`)

* **Color Palette (Fresh Organic Light-First + Rich Contrast):**
  * Primary Surface (`--bg-canvas`): `#FAF9F6` (Warm Alabaster / Porcelain Paper — feels appetizing and Apple-clean)
  * Card Surface (`--bg-surface`): `#FFFFFF`
  * Elevated Glass Surface (`--bg-glass`): `rgba(255, 255, 255, 0.78)` with `backdrop-filter: blur(20px) saturate(160%)` and `1px solid rgba(17, 24, 21, 0.08)` hairline border
  * Primary Ink (`--ink-primary`): `#111815` (Deep Forest Charcoal — softer & warmer than harsh `#000000`, `16.8:1` contrast)
  * Secondary Ink (`--ink-secondary`): `#4B5953` (`7.1:1`) · Muted Ink (`--ink-muted`): `#6B7872` (`4.6:1`)
  * Brand Accent (Fresh Vitality): `#0F766E` (`--brand-emerald`) -> `#064E3B` (`--brand-emerald-deep`) & `#10B981` (`--brand-mint`)
  * Warm Appetite Highlight: `#EA580C` (`--accent-terracotta`) & `#D97706` (`--accent-turmeric`)
  * **Signature Display Text Gradient (`--grad-ojon-text`):** `linear-gradient(135deg, #064E3B 0%, #0F766E 48%, #EA580C 100%)` applied selectively to hero display headlines and score numbers (`bg-clip-text text-transparent`).
* **Typography Pairing:**
  * Display Headings (English/Banglish): **`Plus Jakarta Sans`** primary (`-0.03em` tracking) with **`Bricolage Grotesque`** approved for editorial Story Card accents
  * Body UI: **`DM Sans`** (`>= 16px` base readability on budget Android screens)
  * Bangla Script: **`Hind Siliguri`** (`line-height >= 1.55` so Bengali *matra* never clip)
  * Numeric Data (Calories, Weight, BDT Prices): **`tabular-nums`** (`.tnum`) enforced everywhere so sliders and price tags never jitter.
* **Motion & Tactile Transitions (Framer Motion):**
  * `<LazyMotion features={domAnimation} strict>` + `m` component + `<MotionConfig reducedMotion="user">` at root; constants from `src/lib/motion.ts` (`APPLE_SPRING`, `SNAPPY_PILL`, `SHEET_SPRING`).
  * Use `useMotionValue` + `useTransform` on the *"Apnar Ojon Koto?"* dial and keep animations GPU-composited (`transform`, `opacity`, SVG `pathLength` only) so budget Android devices stay at 60fps.
* **Mobile-First Navigation:**
  * Sticky translucent bottom tab bar (`64px` height, `>= 44x44px` touch targets, `>= 8px` spacing) on mobile (`390x844` first) with 5 crisp Lucide-icon tabs: **Explore**, **Diet**, **Calories**, **Ojon**, and **Wallet** (with **Shop** tab pluggable in Phase 3).