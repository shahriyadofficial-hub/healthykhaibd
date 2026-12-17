# HealthyKhai (by Ojon) — Product Requirements Document (PRD)

**Document ID:** `docs/02-PRD.md` (`context/02-prd.md`)\
**Version:** 1.1 (MVP Feature Lock)\
**Date:** December 17, 2026\
**Launch Target:** January 1, 2027\
**Dependencies:** `context/01-market-research-and-growth-strategy.md`, `context/01-branding-design.md`, `context/02-srs-and-scalable-architecture.md`

> **How PRD & SRS Complement Each Other:** This PRD (`02-prd.md`) is the **MVP execution contract** for the January 1, 2027 launch—defining user stories, strict Given/When/Then acceptance criteria, Bangladesh edge cases, PostHog event telemetry, and the hard MVP scope cut. The companion SRS (`02-srs-and-scalable-architecture.md`) defines the **system-wide functional IDs (`FR-101`–`FR-118`)**, non-functional performance/security targets, modular `src/modules/` boundaries, and Phase 2–3 schema expansion hooks.

---

## 1. Product Objectives, Non-Negotiable Guardrails & Open `[TBD]` Slots

**Primary Goal (Jan 1 – Jan 31, 2027):** Convert cold Dhaka mobile visitors (from Facebook groups, Reels, Meme group, and Co-Op Meta Ads) into **first-time Demo Meal WhatsApp orders** from nearby home kitchens, and capture **verified meal-photo reviews** to ignite our trust and organic referral flywheel.

### Non-Negotiable Phase 1 Operating Guardrails
1. **Zero Delivery & Zero Escrow:** HealthyKhai never processes food payments, holds escrow, or dispatches riders in Phase 1. Every kitchen owns food prep, hygiene, packaging, delivery, and direct bKash/Nagad/COD collection under a signed 1-page Kitchen Responsibility Acknowledgment, backed by sample tasting before publishing and rapid delisting on repeated complaints.
2. **Zero-Wall Discovery -> WhatsApp-Gated Reveal:** All public browsing (`/`, `/dhaka/[area]`, `/kitchen/[slug]`, `/diet`, `/calories`, `/ojon`) works without login. Authentication triggers only at high-intent actions (revealing kitchen/coach WhatsApp, submitting a review, saving private diet uploads, or redeeming wallet credits).
3. **Open Founder `[TBD]` Slots:** Preserve `[OFFICIAL_WHATSAPP_NUMBER_TBD]`, `[COOP_AD_PRICE_TBD]`, `[DEMO_DISCOUNT_STANDARD_TBD]`, `[LOGO_SVG_TBD]`, and `[OFFICIAL_FB_PAGE_URL_TBD]` until the founder supplies final production values.

### North Star & Funnel Metrics (First 30 Days)

| Metric | Definition | Target Signal |
| :--- | :--- | :--- |
| **North Star: Verified Demo Orders / Reviews** | Total verified photo reviews + confirmed demo meal leads logged via HealthyKhai | Build repeat proof across all 15 launch kitchens |
| **Activation Rate (Hero -> Explore)** | % of landing visitors who interact with the *"Apnar Ojon Koto?"* dial or pick a Dhaka area | `>= 55%` |
| **Lead Conversion (Kitchen View -> WhatsApp Reveal)** | % of kitchen detail visitors who complete WhatsApp verification to reveal contact + demo code | `>= 18%` |
| **Review Loop Conversion (Reveal -> Verified Review)** | % of WhatsApp reveal users who submit a verified photo review after the 36-hour knock | `>= 15%` |
| **Kitchen Retention (Co-Op Ad Renewal)** | % of launch kitchens renewing weekly Co-Op Meta Ads after receiving weekly lead reports | `>= 70%` |

---

## 2. MVP Functional Epics, User Stories & Acceptance Criteria

### Epic 1: Interactive "Apnar Ojon Koto?" Hook & Ojon Habit Profile

#### Story 1.1 — Zero-Login Tactile Weight Dial & Instant Area Match

*As a first-time Dhaka mobile visitor, I want to drag a playful weight slider and tap my goal and area so I immediately see my daily calorie/protein ballpark and nearby healthy kitchens without creating an account.*

* **Given** a visitor lands on `/` on a mobile (`390x844`) or desktop browser,\
  **When** the page loads,\
  **Then** the *"Apnar ojon koto?"* weight dial (`38 kg`–`130 kg`, default `68 kg`) renders above the fold with zero login wall, and dragging it updates the gradient `kg` counter (`tabular-nums`) and swaps the Banglish reaction pill dynamically per `docs/01-BRANDING-DESIGN.md`.
* **Given** the visitor taps a Goal pill (`Fat Loss (Tel Kom)`, `Gym & Muscle`, `Hostel / Budget Clean`, `Office Everyday Fit`) and selects a Dhaka Area,\
  **When** both selections are active,\
  **Then** the app computes an estimated daily calorie and protein target client-side (Mifflin-St Jeor baseline), persists the selection in `localStorage` (so refreshing or returning never loses it), and smoothly filters/re-ranks the kitchen list via GIN-indexed `area_slugs` without a full page reload.
* **Given** a guest later completes WhatsApp sign-in,\
  **When** their session initializes,\
  **Then** their `localStorage` Ojon state syncs cleanly to `ojon_profiles` without losing their selected weight or goal.

#### Story 1.2 — Playful Gen-Z Habit Profile & Shareable Dhaka Health Score Card

*As a curious user exploring the Ojon tab, I want to answer quick Banglish lifestyle questions and download a shareable Dhaka Health Score card for my Instagram/Facebook Story.*

* **Given** a user opens the **Ojon** tab,\
  **When** they complete optional habit cards (daily screen time, push-up count, sleep hours, cha/sugar cups per day, water liters),\
  **Then** the app calculates an **Ojon Score (0–100)** with a witty Banglish archetype label (e.g., *Mirpur Protein Hunter*, *Cha-Powered Hustler*), displays dual Apple Health-style progress rings, and saves the profile to `ojon_profiles` if signed in (or `localStorage` if guest).
* **Given** the user taps **"Download Story Card"**,\
  **When** the image generates client-side via dynamically imported `html-to-image` (avoiding initial bundle bloat),\
  **Then** a crisp `9:16` PNG downloads with their Ojon Score, playful stats, and `healthykhaibd.com` footer watermark (strictly excluding phone numbers or private PII).

---

### Epic 2: Zero-Login Hyper-Local Kitchen Directory & Detail Pages

#### Story 2.1 — Area, Budget & Diet Filtering

*As a Dhaka student or professional, I want to filter kitchens by my neighborhood, budget per meal, and diet goal so I only see kitchens that deliver to me at prices I can afford.*

* **Given** a visitor is on `/` or `/dhaka/[area]`,\
  **When** they apply any combination of Area, Price Tier (`Under ৳150`, `৳150–৳220`, `৳220+`), Diet Tag (`High Protein`, `Low Oil / Fat Loss`, `Balanced Deshi`, `Budget Student`), or Meal Slot (`Lunch`, `Dinner`),\
  **Then** matching active kitchens render in under `300ms` showing food photo, `HealthyKhai Tasted` badge (if tasted), Demo Meal price badge, star rating, review count, and starting meal price.
* **Given** an area currently has zero active kitchens,\
  **When** a user selects that area,\
  **Then** the page renders the Empty Area State from `docs/01-BRANDING-DESIGN.md` with a 1-tap **"Vote for My Area"** button (logging demand into `area_requests` and displaying nearby cluster kitchens as fallback).

#### Story 2.2 — Kitchen Profile, Menu & Operational Clarity

*As a potential buyer, I want to inspect a kitchen's full demo/weekly/monthly menu, calorie estimates, and real buyer photo reviews before revealing their WhatsApp number.*

* **Given** a visitor opens `/kitchen/[slug]`,\
  **When** the page renders (SSR/ISR with dynamic Facebook/WhatsApp Open Graph metadata),\
  **Then** it displays: kitchen hero image, tasting verification badge, covered Dhaka areas, Demo/Daily/Weekly/Monthly menu items with prices and estimated calories/protein, approved community photo reviews, and the explicit **Direct Kitchen Order Disclaimer** (*cooking, delivery, and bKash/Nagad/Cash payments handled directly by the kitchen*).
* **Given** the page HTML, Next.js RSC flight payload, and network JSON responses are inspected before reveal,\
  **When** checking page source or DevTools Network responses,\
  **Then** the kitchen's raw WhatsApp number, phone number, and private Facebook inbox link (stored in locked `kitchen_contacts` with zero public RLS `SELECT` access) are **strictly absent**.

---

### Epic 3: WhatsApp-Gated Contact Reveal & Lead Attribution

#### Story 3.1 — Frictionless WhatsApp Verification & Contact Unlock

*As a visitor ready to order a demo meal, I want to unlock the kitchen's WhatsApp contact and demo discount code quickly using only my WhatsApp number.*

* **Given** an unauthenticated visitor clicks **"Reveal Kitchen WhatsApp & Demo Code"** on a kitchen page,\
  **When** the glassmorphic bottom sheet opens,\
  **Then** it displays the Direct Kitchen Order disclaimer, asks only for their **Name** and **Bangladeshi WhatsApp Number** (`01XXXXXXXXX`, `+8801XXXXXXXXX`, or Bengali digits `০১...`), and includes a hidden bot honeypot field (`company_website`).
* **Given** the visitor completes verification (`AUTH_MODE="whatsapp_inbound"` using a 5-min `HK-XXXX` nonce sent via `wa.me/[OFFICIAL_WHATSAPP_NUMBER_TBD]`, OR Day-1 fallback `AUTH_MODE="instant_soft_verify"` with Upstash IP rate limiting),\
  **When** `POST /api/kitchens/[id]/reveal` succeeds,\
  **Then** the server: (a) issues a signed `HttpOnly` `hk_session` JWT cookie (30-day TTL), (b) inserts a row into polymorphic `lead_reveals` (`user_id`, `target_type='kitchen'`, `target_id`, `area_slug`, `package_interest`, `demo_code`, `utm_source`, `revealed_at`), (c) reads `kitchen_contacts` via server-side `service_role` and returns the unlocked WhatsApp number, Facebook page link, pre-filled `wa.me` deep-link, and unique Demo Code (e.g., `HK-MIR42`), (d) displays **both** `Open WhatsApp` and `1-Tap Copy Phone + Copy Demo Message` buttons for FB in-app browser safety, and (e) fires an async webhook payload to **n8n** to schedule the 36-hour review follow-up knock.
* **Given** an already-authenticated user clicks reveal on another kitchen,\
  **When** they tap **"Reveal Kitchen WhatsApp & Demo Code"**,\
  **Then** it unlocks in **1 tap** without re-verifying their phone number, while still logging a new `lead_reveals` entry for that kitchen.

---

### Epic 4: Verified Photo Reviews & Anti-Fraud HealthyWallet (৳10 -> ৳100)

#### Story 4.1 — Submitting a Verified Meal Review

*As a buyer who ordered from a listed kitchen, I want to post an honest rating with my meal photo and earn ৳10 wallet credit.*

* **Given** an authenticated user visits `/kitchen/[slug]` or clicks their 36-hour WhatsApp follow-up link (`/review/[kitchenSlug]?code=...`),\
  **When** they submit ratings (`rating_overall`, plus `taste`, `hygiene`, `portion`, `delivery`), a written comment (`>= 20 characters`), and upload a **meal photo** (`<= 3MB`, magic-byte verified `JPEG/PNG/WebP`, client-compressed with EXIF GPS stripped) plus optional bKash/order receipt screenshot or demo code,\
  **Then** the review is saved with `status='pending'` (meal photo in `public-media`, optional receipt strictly in `private-uploads`), and if eligible under velocity rules (`check_review_reward_eligibility`), a `pending` `+৳10` credit row is created in immutable `wallet_ledger` (not yet withdrawable until admin approval).

#### Story 4.2 — Anti-Fraud Guards on Rewards

*As the platform founder, I want automated caps so bots or friends cannot farm ৳100 withdrawals with fake reviews.*

* **Given** a user submits a review for a kitchen they already received a rewarded review for within the last **7 days** (or has already earned **3 rewarded reviews** this rolling week),\
  **When** they submit,\
  **Then** the review is still accepted as an unrewarded community review (`reward_eligible=false`) with the polite Banglish cap message from `docs/01-BRANDING-DESIGN.md`, and `৳0` is added to `wallet_ledger`.
* **Given** a user uploads an image whose SHA-256 hash matches a previously submitted `reviews.photo_sha256` on the platform,\
  **When** `POST /api/reviews` validates the upload,\
  **Then** the server returns `HTTP 409 DUPLICATE_PHOTO` with a clear prompt asking for an original photo of their meal.
* **Given** a kitchen owner attempts to review their own listing (`kitchen_contacts.whatsapp_number === user.whatsapp_number`),\
  **When** `POST /api/reviews` checks ownership server-side,\
  **Then** the self-review is blocked (`HTTP 403`) so kitchens cannot farm `৳10` credits or inflate ratings.

#### Story 4.3 — HealthyWallet Redemption (Partner Voucher or ৳100 bKash/Nagad Payout)

*As a repeat reviewer, I want to check my pending/available wallet balance and redeem it either as a discount voucher or withdraw via bKash/Nagad once I reach ৳100.*

* **Given** a signed-in user opens the **Wallet** tab,\
  **When** the page loads,\
  **Then** they see: `Available Balance (৳)`, `Pending Approval (৳)`, progress bar toward `৳100`, and an itemized transaction ledger.
* **Given** `available_bdt >= 20`,\
  **When** they tap **"Redeem as Kitchen Voucher"**,\
  **Then** they can convert `৳20`–`৳50` immediately into a single-use kitchen discount voucher code.
* **Given** `available_bdt >= 100`,\
  **When** they tap **"Withdraw via bKash / Nagad"** and enter their personal wallet number (`+8801...`),\
  **Then** the advisory-locked `request_wallet_redemption` Postgres RPC (`pg_advisory_xact_lock`) checks `SUM(amount_bdt) >= 100`, creates a `withdrawal_request` debit entry of `-৳100` (`status='processing'`) immediately inside the same transaction (preventing double-withdrawal), flags `/admin` if multiple distinct user accounts share that `payout_number`, and queues it for manual payout within 48 hours.

---

### Epic 5: 3-Option Diet Plan Tab, Deshi Calorie Lookup & Health Insights

#### Story 5.1 — Option 1: Upload Existing Diet Plan

*As a user who already has a doctor or coach diet chart, I want to upload it so HealthyKhai saves it and suggests nearby kitchens that cook matching items.*

* **Given** a signed-in user opens **Diet -> Upload My Plan**,\
  **When** they upload a PDF/image (`<= 5MB`, magic-byte verified `JPEG/PNG/WebP/PDF`) or paste meal text and tag 2–4 core items (`Grilled Chicken`, `Boiled Egg`, `Brown Rice`, `Mixed Veg`, `Low Oil Fish`),\
  **Then** the file is stored in the private `private-uploads` bucket (accessible only via `60-second` server-generated signed URLs to the owner) and the app immediately displays top nearby kitchens matching those tags.

#### Story 5.2 — Option 2: Zero-Cost Smart Diet Blueprint + Copyable AI Prompt (+ Optional Gemini Flash)

*As a budget-conscious user without a diet plan, I want a tailored Dhaka diet blueprint and nearby kitchen matches without paying a fee.*

* **Given** a user opens **Diet -> Build My Diet Plan**,\
  **When** they fill a 5-field form (weight, height, age, goal, daily food budget in BDT, deshi meal preference),\
  **Then** the app immediately generates: (a) a zero-API-cost structured **Deshi Macro & Meal Blueprint** (Breakfast / Lunch / Snack / Dinner with BDT cost estimate), (b) a **1-click Copyable Master AI Prompt** pre-filled with their exact metrics to paste into free AI tools, (c) an optional rate-limited **"Generate Custom AI Plan"** button (capped at 1 free Gemini Flash generation per user per week), and (d) the **top 3 nearby Dhaka kitchens** fitting their daily budget and macro target.

#### Story 5.3 — Option 3: Expert Online Coach Consultation

*As a user wanting personal coaching, I want to browse vetted Bangladeshi online fitness coaches and connect directly.*

* **Given** a user opens **Diet -> Expert Coaches**,\
  **When** they browse partnered coaches (name, specialty, monthly fee in BDT, client focus),\
  **Then** clicking **"Connect on WhatsApp"** triggers the same WhatsApp reveal gate, reads locked `coach_contacts` server-side only, and logs `lead_reveals(target_type='coach')` so coach referral attribution works from Day 1.

#### Story 5.4 — Deshi Calorie Lookup & Daily Health Insights

*As a daily user, I want to quickly check calories/protein in common Bangladeshi foods and log my meals against my Apple Health rings.*

* **Given** a user opens the **Calories** tab,\
  **When** they search a curated local JSON dataset of 80+ common Bangladeshi foods (`1 cup bhat`, `1 plate dal`, `2 boiled eggs`, `100g chicken breast`, `1 singara`, `1 cup milk cha`, `1 ruti`, `1 plate khichuri`) and tap `+ Log`,\
  **Then** their daily Apple Health calorie & protein rings animate smoothly, persisted locally (and synced to `calorie_logs` via `POST /api/calories/log` if signed in), alongside 3–5 concise Bangla/Banglish health insight cards below.

---

### Epic 6: Admin Operations & Kitchen Self-Onboarding

#### Story 6.1 — Public Kitchen Application (`/list-your-kitchen`)

* **Given** a Dhaka home kitchen owner opens `/list-your-kitchen`,\
  **When** they submit Kitchen Name, Owner WhatsApp (`+8801...`), Covered Areas, Sample Menu + Demo Offer (baseline target `[DEMO_DISCOUNT_STANDARD_TBD]`), and check the mandatory **1-Page Kitchen Responsibility Acknowledgment** (confirming kitchen owns food prep, hygiene, delivery, direct payments, and local food compliance),\
  **Then** a draft record is saved (`is_active=false`, `agreement_signed_at=NOW()`) and admins receive a notification to schedule sample tasting before publishing.

#### Story 6.2 — Admin Moderation & Lead Reporting (`/admin`)

* **Given** an authenticated `admin` user opens `/admin` (verified against `users.role === 'admin'` in Postgres on every request),\
  **Then** they can: (a) approve/edit/pause/delist kitchens (with automatic alert highlight if `complaint_count >= 2`) and trigger `revalidateTag('kitchens')`, (b) review pending photo reviews side-by-side with `60s` signed receipt proof URLs and click **Approve (+৳10)** or **Reject**, (c) inspect shared `payout_number` fraud warnings and mark `৳100` bKash/Nagad withdrawal requests as `Paid` with `provider_txn_id`, (d) export per-kitchen weekly WhatsApp reveal counts as CSV/WhatsApp-ready summary text, and (e) publish weekly transparent Co-Op Meta Ad pool breakdowns (`[COOP_AD_PRICE_TBD]` per cluster kitchen, visible on `/partners/ads`), with all moderation/payout actions recorded in `admin_audit_logs`.

---

## 3. Critical Bangladesh Edge Cases & Failure Modes

| Edge Case | Required System Behavior |
| :--- | :--- |
| **BD Phone Input Variations** | Normalize `01712-345678`, `8801712345678`, `+8801712345678`, and Bengali digits (`০১৭...`) strictly into canonical E.164 `+8801[3-9]XXXXXXXX` before saving or checking uniqueness. Reject invalid prefixes cleanly. |
| **Facebook / Instagram In-App Browser `wa.me` Blocking** | Some Android Facebook in-app browsers block `wa.me` redirects or strip URLs. On the Unlocked Reveal Sheet, ALWAYS display BOTH a primary `Open WhatsApp` button AND a **1-tap Copy Phone Number + Copy Demo Message** fallback button. |
| **Kitchen Delisted After Complaints** | Setting `is_active=false` immediately hides the kitchen from directory/search and blocks new reveals, while preserving historical `lead_reveals`, `reviews`, and `wallet_ledger` rows without breaking user wallet history. |
| **Concurrent ৳100 Withdrawal Double-Click** | Wrap withdrawal submission in a PostgreSQL serializable/row-locked transaction checking `SUM(amount_bdt) >= 100` before inserting `-100` so rapid double-taps can never overdraw a wallet. |
| **Unstable Dhaka 4G Image Uploads & WebP Fallback** | Compress meal/receipt photos client-side (Canvas resize max `1200px`, WebP/JPEG `<= 450KB` target, EXIF stripped) before uploading to Supabase Storage; show upload progress + retry button on timeout. For public meal cards, serve WebP/AVIF via `next/image` / Cloudinary with automatic JPEG fallback and warm-sand shimmer (`#EFECE6`) so slow 4G connections never break layout (`CLS < 0.1`). |
| **Zero-Cost AI Rate Exhaustion** | If the free Gemini Flash API quota hits a daily cap (or exceeds 1 req/7d/user), gracefully fall back to the local zero-cost Deshi Macro Blueprint + 1-click Copyable Master Prompt with zero error screen shown to the user. |
| **WhatsApp Webhook Delay / Meta API Downtime** | If `AUTH_MODE="whatsapp_inbound"` experiences Meta Cloud API or n8n webhook latency, toggling `AUTH_MODE="instant_soft_verify"` in Vercel env vars switches new reveals seamlessly to Upstash rate-limited soft verification with zero code deploy. |

---

## 4. PostHog Analytics & Event Taxonomy

Track these exact events from Day 1 (free tier: 1M events/month) so every marketing and CRO decision is grounded in data.

* **Primary 4-Step PostHog Funnel:** `ojon_dial_interacted` -> `kitchen_detail_viewed` -> `whatsapp_reveal_completed` -> `review_submitted` (segmented by `area_slug` and `utm_source`).
* **Meta Pixel Conversion Mapping:** Fire Meta standard event **`Lead`** simultaneously with `whatsapp_reveal_completed` (passing `content_name: kitchen_name`, `content_category: area_slug`).

| Event Name | Trigger | Key Properties |
| :--- | :--- | :--- |
| `ojon_dial_interacted` | User drags weight slider or picks goal/area | `weight_kg`, `goal_type`, `area_slug` |
| `ojon_score_shared` | User downloads/shares Dhaka Health Score card | `ojon_score`, `area_slug` |
| `kitchen_list_filtered` | User changes area, budget, or diet filter | `area_slug`, `price_tier`, `diet_tag`, `results_count` |
| `empty_area_voted` | User requests a kitchen in an uncovered area | `area_slug` |
| `kitchen_detail_viewed` | User opens `/kitchen/[slug]` | `kitchen_id`, `area_slug`, `demo_price`, `utm_source` |
| `whatsapp_reveal_started` | User taps masked WhatsApp CTA | `kitchen_id`, `target_type`, `is_returning_user` |
| `whatsapp_reveal_completed` | Contact unlocked & logged in `lead_reveals` | `kitchen_id`, `target_type`, `area_slug`, `demo_code`, `utm_source` |
| `whatsapp_deeplink_clicked` | User taps unlocked `Open WhatsApp` or `Copy` | `kitchen_id`, `action_type ('wa_link'\|'copy_num')` |
| `review_submitted` | User submits review form | `kitchen_id`, `rating_overall`, `has_photo`, `reward_eligible` |
| `wallet_redeemed` | User requests voucher or bKash/Nagad payout | `redemption_type ('voucher'\|'bkash'\|'nagad')`, `amount_bdt` |
| `diet_plan_generated` | User completes any of the 3 diet options | `option_type ('upload'\|'local_blueprint'\|'ai_generated'\|'prompt_copy'\|'coach')` |
| `calorie_food_logged` | User logs a Deshi food item on `/calories` | `food_slug`, `calories_est`, `protein_g_est` |
| `kitchen_application_submitted` | Kitchen owner submits `/list-your-kitchen` | `area_count`, `has_demo_offer` |

---

## 5. Strict MVP Scope Gate (Jan 1 Launch vs. Phase 2–3 Stubs)

To guarantee shipping by **January 1, 2027**, enforce this hard cut line:

| Ships in MVP (Phase 1 — Jan 1, 2027) | Explicitly Deferred to Phase 2–3 (Schema/Tab Stub Only) |
| :--- | :--- |
| *"Apnar Ojon Koto?"* interactive hero + Goal/Area live matcher + Ojon Habit Profile + Shareable Card | Full Workout / Fitness Roadmap Generator & Daily Streak Leaderboards |
| Public Area Kitchen Directory + Editorial Kitchen Pages + Empty Area Voting | Kitchen Self-Serve Portal Login (Phase 1 uses `/admin` + weekly WhatsApp lead reports) |
| WhatsApp-Gated Reveal + Lead Logging + Demo Codes + n8n 36h Webhook | In-App Order Checkout / Payment Gateway / Rider Tracking (intentionally excluded!) |
| Verified Photo Reviews + Anti-Fraud Caps + ৳10 HealthyWallet + Voucher/৳100 Withdrawal Queue | Automated bKash Disbursement API (Phase 1 pays verified ৳100 requests manually via bKash app) |
| 3-Option Diet Tab (Upload / Local + Prompt + Rate-Limited AI / Coach Directory) + 80-item Deshi Calorie Tracker | In-App Gym Gear & Health Products Marketplace (`src/modules/store` stubbed for Phase 3) |
| Lightweight `/admin` + `/list-your-kitchen` form + Transparent Co-Op Ad weekly summary view | Local Gym QR Co-Branding Portal & Automated Revenue-Share Billing |