# HealthyKhai (by Ojon) — MVP Update 1 (`MVP-UPDATE-1.md`)

> **Date:** December 18, 2026  
> **Scope:** Post-baseline additions, design/brand refinements, and locked Phase 2 architectural extensions added on top of the original planning documents (`docs/02-SRS-AND-SCALABLE-ARCHITECTURE.md`, `docs/02-PRD.md`, `docs/03-TRD.md`, `docs/04-DATABASE-RLS.md`, `docs/01-BRANDING-DESIGN.md`).

---

## 1. Executive Summary: Active MVP vs. Locked Upcoming Features

HealthyKhai (`healthykhaibd.com`, featuring the **Ojon** health engine) ships for Phase 1 launch with a fast, zero-commission, zero-escrow discovery and retention loop, while pre-building and **feature-flag locking** three Phase 2 expansion workflows so they cannot accidentally activate in production before launch readiness:

| Area | Status in Phase 1 MVP | Implementation & Guard |
| :--- | :--- | :--- |
| Animated Kitchen Listings, Filters & Area Voting (`/`, `/dhaka/[area]`, `/kitchen/[slug]`) | **ACTIVE** | Public ISR (`revalidate = 300`), explicit `PublicKitchenDTO` projections, zero phone leakage before reveal |
| Interactive Ojon Weight Dial, Habit Quiz & 9:16 PNG Card (`/`, `/ojon`) | **ACTIVE** | `OjonHeroDial` (`38–130 kg`), `HabitQuiz` + `ShareableScoreCard` (`1080×1920` dynamic `html-to-image`, zero PII) |
| Basic Calorie Tracker & Health Insights (`/calories`) | **ACTIVE** | 91 Deshi foods (`deshi-foods.json`), `MacroRing`, guest `localStorage` + signed-in `/api/calories/log` sync |
| 3-Mode Diet Plans (`/diet`) | **ACTIVE** | Option 1 private upload (`private-uploads`, 60s signed URL), Option 2 zero-cost Deshi blueprint + prompt + optional Gemini Flash fallback, Option 3 Coach Directory |
| Verified Photo Reviews & HealthyWallet (`/review/[kitchenSlug]`, `/wallet`) | **ACTIVE** | Magic-byte + EXIF strip, `photo_sha256` dedupe, `1/kitchen/7d` & `3/wk` velocity caps, immutable `wallet_ledger`, atomic `request_wallet_redemption` RPC |
| Kitchen Application & Admin Approval (`/list-your-kitchen`, `/admin`) | **ACTIVE** | Self-apply draft (`is_active = false`, `agreement_signed_at`), admin approval (`Pending Applications` filter + `Approve & Go Live`), 60s signed receipt viewer |
| **Seller Inventory Management** (`/seller` + `/api/seller/inventory`) | **LOCKED (Upcoming · Phase 2)** | `UPCOMING_FEATURE_FLAGS.sellerInventory = false` → HTTP `423 FEATURE_LOCKED_UPCOMING` |
| **Consumer Weekly/Monthly Custom-Date Subscriptions** (`/subscriptions` + `/api/subscriptions`) | **LOCKED (Upcoming · Phase 2)** | `UPCOMING_FEATURE_FLAGS.customSubscriptions = false` → HTTP `423 FEATURE_LOCKED_UPCOMING` |
| **Seller Self-Serve Profile & Menu Portal** (`/seller` + `/api/seller/profile`) | **LOCKED (Upcoming · Phase 2)** | `UPCOMING_FEATURE_FLAGS.sellerSelfPortal = false` → HTTP `423 FEATURE_LOCKED_UPCOMING` |

---

## 2. Updates to PRD (`docs/02-PRD.md`) & SRS (`docs/02-SRS-AND-SCALABLE-ARCHITECTURE.md`)

### 2.1 Feature Flag Locking Contract (`src/lib/feature-flags.ts`)
* Introduced `UPCOMING_FEATURE_FLAGS` (`sellerInventory`, `customSubscriptions`, `sellerSelfPortal`), all defaulting strictly to `false` (`status: "upcoming"`).
* On Vercel production (`process.env.VERCEL === "1"` and `NODE_ENV === "production"`), upcoming flags stay locked (`false`) even if env flags are misconfigured, guaranteeing zero accidental exposure of incomplete Phase 2 checkout/inventory flows.
* Locked API endpoints immediately return **HTTP `423 Locked`** with `{ ok: false, error: "FEATURE_LOCKED_UPCOMING", phase: "Phase 2" }` and `Cache-Control: no-store`.

### 2.2 New Flow A — Seller Inventory Management (Locked · Phase 2)
* **Files:** `src/modules/_future_stubs/seller-inventory/{calculator.ts,schemas.ts,components/LockedSellerPortalClient.tsx}`, `src/app/seller/page.tsx`, `src/app/api/seller/inventory/route.ts`.
* **Capabilities Designed & Previewed:**
  * **Order Volume & Capacity Tracking:** Daily batch counts (`orders_count` vs `max_boxes`) across `breakfast`, `lunch`, and `dinner` slots.
  * **Delivery Schedule ("When to Deliver"):** Time-window grouping (e.g., `12:30 PM – 1:15 PM`, `7:30 PM – 8:15 PM`) with prep status (`scheduled`, `prepping`, `dispatched`, `completed`).
  * **Smart Bazar / Ingredient Shopping List ("What to Buy"):** Deterministic BOM calculator (`computeDailyInventoryPlan`) multiplying scheduled box orders by `menu_item_ingredients.qty_per_serving`, subtracting `kitchen_ingredients.stock_qty`, and summing estimated daily procurement BDT (`totalBazarCostBdt`).

### 2.3 New Flow B — Consumer Weekly & Monthly Custom-Date Subscriptions (Locked · Phase 2)
* **Files:** `src/modules/_future_stubs/subscriptions/{calculator.ts,schemas.ts,components/LockedSubscriptionPreview.tsx}`, `src/app/subscriptions/page.tsx`, `src/app/api/subscriptions/route.ts`, subtle locked pill in `src/modules/kitchens/components/MenuSection.tsx`.
* **Capabilities Designed & Previewed:**
  * **Plan Cadence:** `weekly` (7 days) or `monthly` (30 days) across `lunch`, `dinner`, or `both` slots.
  * **Custom Delivery Calendar:** Pure `buildCustomDateSubscriptionPlan` planner supporting custom active weekdays, explicit `skipped_dates` (pause/skip individual days), active meal-day count, and direct-to-kitchen BDT estimate without activating online cart escrow in MVP.

### 2.4 Corrected Flow C — Kitchen Profile Creation & Admin Approval Flow
* **Clarified 3-Stage Lifecycle:**
  1. **Seller Self-Application (MVP Active):** `/list-your-kitchen` saves a `is_active = false`, `verification_tier = "listed"` draft with mandatory `agreement_signed_at` timestamp and locked `kitchen_contacts` row.
  2. **Admin Direct Creation & Approval (MVP Active):** `/admin` (`AdminDashboard.tsx`) now includes a dedicated **`Pending Applications`** filter badge and 1-click **`Approve & Go Live`** action (`PATCH /api/admin/kitchens/[id]`), alongside direct admin kitchen creation (`POST /api/admin/kitchens`).
  3. **Seller Self-Serve Post-Approval Portal (Locked · Phase 2):** `/seller` + `POST/PATCH /api/seller/profile` allow verified kitchen owners (`kitchen_owners.approved_at IS NOT NULL`) to edit their own menu items and inventory in Phase 2, currently locked behind `UPCOMING_FEATURE_FLAGS.sellerSelfPortal`.

---

## 3. Updates to Database & RLS (`docs/04-DATABASE-RLS.md`)

### 3.1 Migration `004_harden_recalc_trigger_execute.sql`
* Revoked direct `EXECUTE` privilege on trigger function `public.recalc_kitchen_stats()` from `PUBLIC`, `anon`, and `authenticated`, resolving Supabase Security Advisor lints `0028` and `0029`.

### 3.2 Migration `005_upcoming_locked_phase2_features.sql`
Added 5 strictly RLS-protected Phase 2 tables in `supabase/migrations/005_upcoming_locked_phase2_features.sql` (and mirrored in `src/lib/supabase/types.ts`):
1. `public.kitchen_owners` (`user_id`, `kitchen_id`, `role`, `approved_by_admin_id`, `approved_at`) — maps verified users to approved kitchens; writes restricted to `service_role`.
2. `public.kitchen_inventory_batches` (`kitchen_id`, `batch_date`, `delivery_slot`, `delivery_window_label`, `max_boxes`, `orders_count`, `prep_status`).
3. `public.kitchen_ingredients` (`kitchen_id`, `name`, `unit`, `stock_qty`, `reorder_threshold`, `unit_cost_bdt`).
4. `public.menu_item_ingredients` (`menu_item_id`, `ingredient_id`, `qty_per_serving`) — `WITH CHECK` enforces that `ingredient_id` belongs to the same `kitchen_id` as `menu_item_id`.
5. `public.meal_subscriptions` (`user_id`, `kitchen_id`, `plan_type`, `meal_slot`, `start_date`, `end_date`, `custom_dates`, `skipped_dates`, `status`, `estimated_total_bdt`).
* **Security Proof:** `ENABLE ROW LEVEL SECURITY` + `REVOKE ALL FROM PUBLIC, anon` applied on all 5 tables; verified live against Supabase (`pkwkqieexzjosrkmktrm`) where `anon` requests return `401` and Supabase Security Advisor shows 0 warnings/errors.

### 3.3 Migration `006_storage_buckets_and_policies.sql`
* Provisioned `public-media` (`public = true`, `3MB` cap, JPEG/PNG/WebP) and `private-uploads` (`public = false`, `5MB` cap, JPEG/PNG/WebP/PDF) in live Supabase Storage.

---

## 4. Updates to TRD (`docs/03-TRD.md`) & Design System (`docs/01-BRANDING-DESIGN.md`)

### 4.1 Official Brand Logo & App Icons (`HealthyKhai-logo-high-res/`)
* Replaced `[LOGO_SVG_TBD]` placeholders in `TopNav.tsx`, `OjonHeroDial.tsx` mobile header, `ShareableScoreCard.tsx`, and `opengraph-image.tsx` (`src/lib/brand-og.ts`) using official transparent PNG assets copied into `public/brand/` plus `src/app/icon.png`, `src/app/apple-icon.png`, and `public/favicon.ico`.
* Preserved `HealthyKhai` as the top-level brand across headers and framed `Ojon ওজন` as HealthyKhai's internal health engine.

### 4.2 Design Guideline v1 WCAG AA & Visual Craft Updates
* **WCAG Contrast Corrections (`src/app/globals.css` & UI components):**
  * Small orange/terracotta badges & labels use `#9A3412` on `#FFF7ED` (`6.9:1`) instead of small `#EA580C` text (`3.6:1`).
  * Small green badges use `#065F46` on `#ECFDF5` instead of small `#10B981` text (`2.5:1`).
  * Secondary/caption ink on Warm Alabaster `#FAF9F6` uses `#4B5953` (`7.1:1`) instead of `#6B7872` (`4.4:1`).
* **Typography & Motion:** Added `Bricolage Grotesque` (`--font-bricolage`) in `src/app/layout.tsx` for Ojon Score story cards, fixed `<MacroRing />` 2-line metric tiles (`Calories` / `Protein` never truncate), added GPU-composited `SPRING_SNAPPY` entrance animations on `KitchenCard.tsx`, and enforced "punctuation, never wallpaper" (single gradient hero display & single primary gradient CTA per screen).

### 4.3 Security Headers, CI & Automation (`T-22` – `T-24`)
* `next.config.ts`: Added strict `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and scoped `images.remotePatterns`.
* `.github/workflows/ci.yml`: Added Node 22 PR/push gate running `lint`, `typecheck`, `test`, `NEXT_PUBLIC_` secret scan, `npm audit`, `build`, and `mobile-390` Playwright E2E.
* `automation/`: Exported `n8n-36h-review-knock.json`, `n8n-weekly-kitchen-report.json`, and `n8n-daily-reels-assistant.json` paired with `POST /api/webhooks/n8n/followup`.

---

## 5. Remaining Manual Founder Gates (`T-25` Launch Checklist)
1. **Replace `[TBD]` Environment & Launch Placeholders:** `[OFFICIAL_WHATSAPP_NUMBER_TBD]`, `[OFFICIAL_FB_PAGE_URL_TBD]`, `[COOP_AD_PRICE_TBD]`, `[DEMO_DISCOUNT_STANDARD_TBD]`, `SESSION_SECRET`, `WEBHOOK_SHARED_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
2. **Replace `[SAMPLE]` Seed Records:** Delete `[SAMPLE] Fit Tiffin Mirpur` & `[SAMPLE] Coach Arafat`, insert real tasted Dhaka kitchens & verified coaches, and promote founder WhatsApp account to `role = 'admin'`.
3. **Production Deployment & DNS:** Configure Vercel environment variables, connect `healthykhaibd.com`, verify Meta Sharing Debugger OG cards, import `automation/n8n-*.json` into n8n, and run final 10-point Dhaka 4G Facebook in-app browser smoke test.


---

## 6. Complete Feature Inventory (`T-01` – `T-34`)

| Milestone / Task Range | Capability | Status | Key Modules & Routes |
| :--- | :--- | :--- | :--- |
| `T-01` – `T-05` | Next.js 16.5 App Router scaffold, Organic Alabaster Tailwind v4 tokens, Supabase schema (`001`–`006`) + strict RLS, BD phone normalizer (`০-৯`), WhatsApp soft/inbound JWT auth | **ACTIVE** | `src/app/globals.css`, `src/lib/bd-phone.ts`, `src/modules/auth/*`, `supabase/migrations/*` |
| `T-06` – `T-10` | Dhaka kitchen directory, area pages (`/dhaka/[area]`), empty-area voting, kitchen detail & menu, `reveal_contact_and_log` WhatsApp reveal + 1-tap FB/IG copy fallbacks | **ACTIVE** | `src/modules/kitchens/*`, `src/app/dhaka/[area]/*`, `src/app/kitchen/[slug]/*` |
| `T-11` – `T-14` | Verified photo reviews (magic-byte + EXIF strip + `photo_sha256` dedupe + velocity caps), immutable `wallet_ledger`, advisory-locked voucher/bKash/Nagad redemptions, `/list-your-kitchen` draft onboarding | **ACTIVE** | `src/lib/file-security.ts`, `src/modules/reviews-wallet/*`, `src/app/wallet/*`, `src/app/list-your-kitchen/*` |
| `T-15` & `T-21` | DB-verified `/admin` operations console (review moderation, fraud-flagged payouts, kitchen approval, leads CSV export, Co-Op ad ledger) & public `/partners/ads` | **ACTIVE** | `src/modules/admin/*`, `src/app/admin/page.tsx`, `src/app/partners/ads/page.tsx` |
| `T-16` – `T-18` | 3-Mode Diet Hub (`/diet`): private upload (`60s` signed URL), instant Deshi Blueprint + zero-PII Master AI Prompt + optional weekly AI boost, and vetted Coach Directory | **ACTIVE** | `src/modules/diet-engine/*`, `src/app/diet/page.tsx` |
| `T-19` – `T-20` | Deshi 91-food Calorie Tracker (`/calories`), 5-tap Banglish Habit Quiz, 0–100 Ojon Score & `1080×1920` zero-PII Story PNG card | **ACTIVE** | `src/modules/calories/*`, `src/modules/ojon-profile/*` |
| `T-22` – `T-24` | Mobile (`390×844`) + Desktop (`1440×900`) Playwright E2E suite, OWASP CSP/HSTS headers, GitHub Actions CI gate, and 3 n8n automation workflows | **ACTIVE** | `playwright.config.ts`, `next.config.ts`, `.github/workflows/ci.yml`, `automation/*` |
| `T-26` | **Standalone Mobile-First PWA Foundation & Brand Scrub**: `manifest.webmanifest`, `public/sw.js` (`hk-v1`), `/offline`, `InstallAppCard`, `192/512/maskable/180` icons, `360/390` responsive sweep, third-party brand removal | **ACTIVE** | `src/app/manifest.ts`, `public/sw.js`, `src/components/{PwaRegister,InstallAppCard}.tsx`, `src/app/offline/page.tsx` |
| `T-27` | **Bespoke 5-Tab App Shell**: Custom animated SVG glyphs (`Khao`, `Diet Plan`, `Calorie` with live ring progress, `My Ojon`, `Join`/`Account`), `MobileAppBar` with Dhaka area chip & `InsightTicker`, `NotificationSheet`, Eater/Home Kitchen `RegisterSheet` | **ACTIVE** | `src/components/nav/NavGlyphs.tsx`, `src/components/{AppShellChrome,MobileAppBar,BottomNav,TopNav,NotificationSheet}.tsx`, `src/modules/auth/components/RegisterSheet.tsx` |
| `T-28` | **Sonic Intro & Picture-First `Khao` Home Feed**: WebAudio pentatonic chime on `"Let's start"`, first-visit `IntroExperience` (`?intro=1` replay, bot/webdriver skip, `<head>` flash guard), `listPublicDishFeed()`, `Dishes | Kitchens` toggle, Cravings photo rail & `Calorie Peek` tiles | **ACTIVE** | `src/lib/sonic-logo.ts`, `src/modules/ojon-profile/components/{IntroExperience,WeightRuler}.tsx`, `src/modules/kitchens/components/KhaoHome.tsx`, `public/images/food/*` |
| `T-29` | **`Ask Ojon` Prompt Bar & Discovery API**: Natural Banglish/English intent parser (Bengali digits, budget, Dhaka area, slot, diet tags, calorie math) + `POST /api/ojon/ask` (`30/day/IP`) | **ACTIVE** | `src/modules/ojon-profile/ask-service.ts`, `src/app/api/ojon/ask/route.ts`, `src/modules/ojon-profile/components/{AskOjonBar,AskOjonSheet}.tsx` |
| `T-30` | **5-Habit Streaks, Aura & Brutal-but-Kind Nudges**: `plate_drop`, `gym_receipt` (1 weekly freeze), `protein_era`, `log_lock_in`, `scale_check`, `+10`/`+50` Aura milestones, local `<=160px` photo history, Gen-Z Banglish habit nudges | **ACTIVE** | `src/modules/ojon-profile/{streaks,streak-store}.ts`, `src/modules/calories/nudges.ts` |
| `T-31` | **`Ojon Profile` Progressive Hub (`/ojon`)**: Optional local biometrics + personalized Mifflin-St Jeor × activity math, completeness ring, Weight Journey SVG sparkline, and 14 single-topic bottom-sheet/navigation rows | **ACTIVE** | `src/modules/ojon-profile/{calculations,store}.ts`, `src/modules/ojon-profile/components/OjonProfilePageClient.tsx` |
| `T-32` | **Calorie Track Revamp (`/calories`)**: `parseNaturalMealText` Banglish multi-item parser, 7-day Dhaka mini-ring week strip, kcal-left + macro bars, 4 meal slots, Snap Plate Drop, and daily water tracker | **ACTIVE** | `src/modules/calories/meal-parser.ts`, `src/modules/calories/components/CalorieTracker.tsx` |
| `T-33` | **Admin `Kitchen Studio` (`/admin`)**: Protected `POST /api/admin/media` (`public-media` magic-byte + EXIF strip), `/api/admin/kitchens/[id]/menu` CRUD + audit logs, mobile-usable hero & inline dish editor | **ACTIVE** | `src/modules/admin/studio-service.ts`, `src/modules/admin/components/KitchenStudio.tsx`, `src/app/api/admin/{media,kitchens/[id]/menu}/*` |

---

## 7. Page-by-Page & Route Architecture Map

* **`/` (`Khao` Home Feed + First-Visit `IntroExperience`)**:
  * **First visit (or `/?intro=1`)**: Full-screen `IntroExperience` with top progress loader, WebAudio marimba chime on `"Let's start"`, mute toggle, `WeightRuler` (`38–130 kg`), Goal picker, Dhaka area picker, and `"Cooking your feed…"` macro reveal (`Skip` always visible; skipped automatically for search crawlers and `navigator.webdriver`).
  * **Returning / post-intro view**: `AskOjonBar` prompt bar, horizontal circular Cravings photo rail (`All Plates`, `High Protein`, `Low Oil`, `Budget Clean`, `Balanced Deshi`), `Dishes | Kitchens` segmented toggle, 2-column mobile / 4-column desktop dish photo grid (padded to 8+ tiles with clearly badged `Calorie Peek` cards linking to `/calories?food=<id>`), `KitchenExplorer`, and Direct Kitchen Order disclaimer.
* **`/dhaka/[area]`**: SSG/ISR hyper-local Dhaka neighborhood landing pages (19 areas) with area-filtered `KitchenExplorer`, `EmptyAreaVoteCard` demand voting when uncovered, and dynamic OG social card.
* **`/kitchen/[slug]`**: Public kitchen storefront with hero banner, verification badge, `MenuSection` (`#menu-<id>` deep-link anchors from `Khao` dish tiles), approved photo `ReviewFeed`, and WhatsApp-gated `RevealWhatsAppSheet` (including 1-tap phone & demo-code copy fallbacks for FB/IG in-app browsers).
* **`/diet` (`Diet Plan`)**: 3-tab shell — (1) Private doctor/coach chart upload (`private-uploads`, 60s signed URL) + instant tag matcher, (2) Instant zero-cost Deshi Blueprint + zero-PII Master AI Prompt + optional weekly AI enhancement, (3) Verified Dhaka Coach Directory.
* **`/calories` (`Calorie`)**: Compact `AskOjonBar`, 7-day Dhaka mini-ring date scroller, Kcal-Left + `MacroRing` + Protein/Carb/Fat bars, `Breakfast / Lunch / Snacks / Dinner` slot cards, Water Glasses tracker, **Type or Snap** natural Banglish meal parser (`"2 atta ruti, 1 dim bhaji"`), 91-item Deshi food directory (`?food=<id>` deep-link prefill), and swipeable Dhaka Health Insights.
* **`/ojon` (`My Ojon` / `Ojon Profile`)**: Personal profile hub featuring avatar initial, archetype, 0–100 Ojon Score, Aura points, top streak, completeness ring, 4-stat bar, and progressive rows opening focused sheets: *About Ojon*, *Body Basics*, *Goals & Neighborhood*, *Food Preferences*, *Lifestyle Habits (5-Tap Check)*, *Streaks & Photo Drops*, *Weight Journey (SVG sparkline)*, *HealthyWallet*, *Story Card (9:16 PNG)*, *Install App*, *Cloud Sync*, *Sound Effects*, *Replay Intro*, and *Open a Home Kitchen*.
* **`/wallet`**: Authenticated HealthyWallet balance (`Available` vs `Pending` `৳10` photo review credits), immutable ledger history, `>= ৳20` kitchen voucher generator, and `>= ৳100` bKash/Nagad payout requester.
* **`/list-your-kitchen`**: 2-minute home-kitchen partner onboarding form with offline localStorage draft autosave, starter menu builder, mandatory responsibility clauses (`agreement_signed_at`), and `is_active = false` draft submission.
* **`/review/[kitchenSlug]`**: Verified photo review submission flow (`?code=HK-...` prefill, client Canvas compression + server magic-byte/EXIF/SHA-256 guard, optional private receipt upload).
* **`/partners/ads`**: Public read-only Co-Op Meta Ad Pool transparency ledger.
* **`/admin` (Direct URL Only — Never Linked in Public UI)**: DB-verified `role === 'admin'` operations console with 6 tabs: `Pending Reviews`, `Kitchens`, **`Kitchen Studio`** (hero photo upload + inline dish photo/price/kcal/protein/availability editor), `Payouts`, `Leads Export`, and `Co-Op Ads`. Mobile consumer chrome (`MobileAppBar` & `BottomNav`) hides automatically on `/admin`.
* **`/offline`, `/manifest.webmanifest`, `/sw.js`**: Standalone PWA install metadata, network-safe service worker (`hk-v1`), and branded offline recovery screen.
* **`/seller` & `/subscriptions`**: Phase 2 locked previews returning HTTP `423 FEATURE_LOCKED_UPCOMING` on their APIs (`UPCOMING_FEATURE_FLAGS = false`).

---

## 8. Post-Baseline Product, UX & Growth Strategies

1. **Picture-First `Khao` Discovery**: Modelled on familiar Bangladeshi quick-commerce food browsing habits (without copying or referencing any third-party brand), the home screen leads immediately with appetizing top-down photography of homemade Deshi dishes, round craving chips, and upfront `kcal` + `৳` price pills rather than making returning users scroll past an onboarding calculator every visit.
2. **Sonic Intro as a First-Visit Loading Ritual**: The weight/goal/neighborhood question moved into a one-time full-screen `IntroExperience` opening with a synthesized 5-note C-major pentatonic WebAudio chime triggered on `"Let's start"`. Users can replay it anytime via `/?intro=1` or mute sounds globally.
3. **`Ask Ojon` Prompt Discovery**: A low-friction prompt bar at the top of `Khao` and `Calorie` lets users ask natural Banglish/English questions (`"high protein lunch under ৳200 in Mirpur"`, `"calories in 2 ruti + dim bhaji"`) with deterministic 0ms local intent parsing and optional zero-PII AI phrasing polish.
4. **Multi-Track Streaks & Aura Points**: Five distinct habit streaks (`Plate Drop`, `Gym Receipt` with 1 weekly rest-day freeze, `Protein Era`, `Log Lock-In`, and weekly `Scale Check`) reward `+10` Aura per check-in and `+50` on 7-day milestones. Streak photos are compressed to `<=160px` EXIF-stripped thumbnails stored strictly on-device (`localStorage`) for zero storage cost and maximum privacy in Phase 1.
5. **Brutal-on-Habits, Kind-to-People Nudges**: Notification bar `InsightTicker` and `NotificationSheet` combine one daily Dhaka food-swap insight with candid Gen-Z/Alpha Banglish nudges (`"Protein target miss 3 din in a row"`, `"Plate Drop dies at midnight — don't fumble the aura"`) enforced by automated unit tests banning any body-shaming vocabulary.
6. **Brand Voice & Zero Competitor Naming**: Headlines, titles, and primary buttons remain crisp English for instant clarity, while descriptions, nudges, and tips use natural Dhaka Banglish (`lock in`, `no cap`, `W`, `aura +10`, `main character era`). All third-party tech/delivery brand names are scrubbed from user-facing copy and metadata.
7. **Hidden Admin & Frictionless `Kitchen Studio`**: Public navigation and `RegisterSheet` expose only **Eater** and **Home Kitchen** so consumers never see confusing admin login gates. Founders access `/admin` directly and publish kitchen hero photos and dish menus from a phone in seconds via `Kitchen Studio`.
8. **Zero-Play-Store Standalone PWA**: Installable directly from mobile browsers (`display: "standalone"`, maskable icons, safe-area inset cushioning, `>=16px` mobile inputs to prevent iOS zoom, and strict SW exclusion of `/api/*`, `/admin*`, `/seller*`, and `/wallet*`).

---

## 9. Phase 2 & Post-Launch Backlog

* **Web Push Notifications (VAPID)**: Opt-in evening streak-save reminders (`8:30 PM Dhaka`) and `36h` post-reveal review knocks via Web Push API once standalone PWA install cohorts mature.
* **AI Camera Plate Vision**: Upgrade `Snap Plate` from local streak check-in + manual confirm to optional multimodal dish & portion estimation on server route `/api/calories/vision`.
* **Cloud Sync for Streaks & Extended Biometrics**: Add optional Postgres columns / JSONB sync for `hk_streaks_v1`, `hk_weight_log_v1`, and extended `OjonProfile` preferences (`heightCm`, `ageYears`, `sex`, `allergies`) across devices.
* **Unlocking Flagged Phase 2 Modules**: Flip `UPCOMING_FEATURE_FLAGS` (`sellerSelfPortal`, `sellerInventory`, `customSubscriptions`) once partner kitchens complete Phase 1 manual concierge validation.

---

## 10. 30-Second SaaS Launch Video Storyboard (`390×844` Mobile Capture)

> **Recording Setup:** Open Chromium DevTools at `390×844` (`deviceScaleFactor: 3`), clear `localStorage` or navigate to `https://healthykhaibd.com/?intro=1`, unmute tab audio.

| Timecode | Screen / Action | Visual & Audio Focus | On-Screen / Voiceover Beat |
| :--- | :--- | :--- | :--- |
| `00:00 – 00:05` | `/?intro=1` Splash -> Tap **Let's start** | HealthyKhai symbol bloom + warm 5-note marimba sonic chime; drag `WeightRuler` smoothly to `72 kg`, tap **Gym & Muscle** + **Dhanmondi** | *"Healthy food in Dhaka, made at home."* |
| `00:05 – 00:11` | `"Cooking your feed…"` -> `Khao` Dish Grid | `1,980 kcal · 144g protein` locks in; 2-column photoreal homemade plates glide in; tap **High Protein** craving chip | *"Instant macro targets. Real home kitchens. Zero commission."* |
| `00:11 – 00:16` | Tap **Ask Ojon** bar | Select `"High protein lunch under ৳200 in Mirpur"` -> Banglish Ojon Pick + matched `৳135` dish cards appear | *"Just ask Ojon what you're craving and what's in your pocket."* |
| `00:16 – 00:22` | Tap **Calorie** tab | Live calorie ring + 7-day strip; type `"2 atta ruti, 1 dim bhaji"` -> 1-tap log + water glass `+` tap + **Aura +10** | *"Log Deshi plates in plain Banglish. Keep your daily streak alive."* |
| `00:22 – 00:27` | Tap **My Ojon** + Notification Bell | Completeness ring, 5-tap Habit Score `88/100`, Weight Journey sparkline, reality-check Banglish nudge, `9:16` Story Card download | *"Brutal on habits, kind to you — share your Dhaka Health Score."* |
| `00:27 – 00:30` | Tap **Install HealthyKhai** / Kitchen Reveal | Standalone home-screen launch + 1-tap WhatsApp direct kitchen order | *"HealthyKhai — lock in your neighborhood kitchen today."* |

---

## 11. Complete Developer & Founder Guide

### 11.1 Codebase Architecture & State Boundaries
* **Domain Modularity (`src/modules/<domain>/`)**:
  * `auth`: WhatsApp verification (`instant_soft_verify` & `whatsapp_inbound`), `hk_session` `jose` HttpOnly JWT cookies, and `RegisterSheet`.
  * `kitchens`: `listPublicKitchens`, `listPublicDishFeed` (`PublicKitchenDTO` / `PublicDishDTO` explicit column allow-lists), `reveal_contact_and_log` service-role wrapper, `KhaoHome`, `KitchenExplorer`, `MenuSection`, `KitchenApplyForm`.
  * `ojon-profile`: Mifflin-St Jeor target math (`calculations.ts`), 0–100 habit scoring (`score.ts`), `ask-service.ts`, 5-streak reducer (`streaks.ts`), React 19 `useSyncExternalStore` local stores (`store.ts`, `streak-store.ts`), `IntroExperience`, `OjonProfilePageClient`, `ShareableScoreCard`.
  * `calories`: `deshi-foods.json` (91 items), `insights-data.ts`, `meal-parser.ts`, `nudges.ts`, `local-log-store.ts`, `CalorieTracker`.
  * `diet-engine`: Private chart upload + signed URL viewer, deterministic `deshi-blueprint.ts`, `matcher.ts`, `coach-service.ts`.
  * `reviews-wallet`: Magic-byte/EXIF/SHA-256 verified review service, immutable `wallet_ledger` reader, advisory-locked redemption requester.
  * `admin`: `requireAdminSession` (DB-verified `users.role === 'admin'`), moderation/payout/leads/ad-pool `service.ts`, `studio-service.ts`, `AdminDashboard`, `KitchenStudio`.
  * `_future_stubs`: Phase 2 locked previews (`seller-inventory`, `subscriptions`, `fitness-roadmap`, `gym-partners`, `store`).
* **Local-First Keys vs Cloud Tables**:
  * Browser `localStorage` keys (zero-login instant UX, SSR-hydration safe): `hk_intro_done_v1`, `hk_sound_muted`, `hk_ojon_profile_v1`, `hk_ojon_habits_v1`, `hk_calorie_logs_v1:<YYYY-MM-DD>`, `hk_water_v1:<YYYY-MM-DD>`, `hk_streaks_v1`, `hk_weight_log_v1`, `hk_nudges_seen_v1`.
  * Supabase PostgreSQL tables: `areas`, `users`, `whatsapp_verifications`, `ojon_profiles`, `kitchens`, `kitchen_contacts` (service-role RPC only), `menu_items`, `coaches`, `coach_contacts` (service-role RPC only), `lead_reveals`, `reviews`, `wallet_ledger` (append-only trigger), `diet_plans`, `calorie_logs`, `area_votes`, `ad_pool_cycles`, `admin_audit_logs`, plus 5 RLS-locked Phase 2 tables in migration `005`.

### 11.2 End-to-End Core Operational Flows
1. **Consumer Discovery -> Direct Kitchen Order**:
   * User lands on `/` (`IntroExperience` sets weight/goal/area once -> `Khao` dish photo grid).
   * Taps a dish (`/kitchen/[slug]#menu-<id>`) -> taps **Reveal WhatsApp & Demo Code**.
   * If guest, verifies BD WhatsApp in `RevealWhatsAppSheet`; server calls `reveal_contact_and_log` RPC (atomic `lead_reveals` insert + `HK-XXXXXX` demo code + kitchen phone return).
   * User taps **Open WhatsApp** (or 1-tap **Copy Number + Copy Message** inside FB/IG Android WebViews) and pays the kitchen directly via bKash/Nagad/COD.
2. **36h Review Knock -> `+৳10` HealthyWallet Loop**:
   * 36 hours after `lead_reveals.revealed_at`, n8n workflow sends a polite WhatsApp review link (`/review/[slug]?code=HK-...`) unless `whatsapp_opt_out = true`, then hits `POST /api/webhooks/n8n/followup`.
   * Buyer uploads meal photo (+ optional private receipt); server checks magic bytes, strips EXIF, checks `photo_sha256` uniqueness & `1/kitchen/7d` + `3/wk` velocity caps, and credits `+৳10` (`status = 'pending'`).
   * Admin approves in `/admin` -> `moderate_review_atomic` moves `+৳10` to `available` and updates kitchen rating.
3. **Kitchen Onboarding & Admin `Kitchen Studio` Publishing**:
   * Seller applies at `/list-your-kitchen` (creates `is_active = false` draft + `kitchen_contacts`) OR founder creates kitchen directly in `/admin`.
   * After physical sample taste-check, founder opens `/admin` -> **Kitchen Studio**, uploads hero photo & dish photos (`POST /api/admin/media` -> `public-media`), sets prices/macros, and clicks **Approve & Go Live** (`Kitchens` tab) — instantly updating `Khao` via `revalidateTag("kitchens")`.

### 11.3 Non-Negotiable Security & Engineering Rules
* **Never leak `kitchen_contacts` or `coach_contacts`**: Never query contact tables outside `reveal_contact_and_log` via `service_role`. Keep explicit column allow-lists (`PUBLIC_KITCHEN_COLUMNS`, `PUBLIC_MENU_ITEM_COLUMNS`).
* **Never cache private routes in `public/sw.js`**: Keep `/api/*`, `/admin*`, `/seller*`, and `/wallet*` excluded from Service Worker caching.
* **Keep `wallet_ledger` immutable**: All redemptions must go through `request_wallet_redemption` (`pg_advisory_xact_lock` + `FOR UPDATE`).
* **Keep `private-uploads` private**: Receipts and uploaded diet charts must never enter `public-media` or `/_next/image`; serve only via 60-second server-signed URLs.

### 11.4 High-Leverage Automation Opportunities
1. **Already Built (`automation/n8n-*.json`)**:
   * `n8n-36h-review-knock.json`: Automated 36-hour post-reveal review invite + `followup_sent_at` webhook stamp.
   * `n8n-weekly-kitchen-report.json`: Sunday WhatsApp lead-count summary per partner kitchen.
   * `n8n-daily-reels-assistant.json`: Daily 10 AM Dhaka Reels/TikTok hook & script generator.
2. **Next High-ROI Automations to Wire**:
   * **WhatsApp Menu Intake -> `Kitchen Studio` Drafts**: Let home cooks WhatsApp dish photos & prices to an n8n webhook that pre-populates `is_available = false` menu drafts for 1-tap founder approval in `Kitchen Studio`.
   * **Automated Macro Estimation Helper**: Auto-suggest `calories_est` and `protein_g_est` inside `Kitchen Studio` from `deshi-foods.json` ingredient weights when adding new dishes.
   * **Fraud & Complaint Alert Webhook**: Trigger an instant Telegram/WhatsApp founder alert when `complaint_count >= 2` or when `isSharedPayoutFlagged` triggers on a `৳100` withdrawal request.
   * **Sunday Co-Op Meta Ad Insights Sync**: Pull weekly Meta Marketing API spend & impressions per Dhaka cluster into `/api/admin/ad-pool` draft cycles for 1-click founder verification.

### 11.5 Manual Founder Tasks Before Public Traffic (`T-25`)
1. **Supply Real `[TBD]` Secrets & Brand Values in Vercel Env**:
   * `NEXT_PUBLIC_OFFICIAL_WHATSAPP_NUMBER`, `NEXT_PUBLIC_OFFICIAL_FB_PAGE_URL`, `NEXT_PUBLIC_COOP_AD_PRICE`, `NEXT_PUBLIC_DEMO_DISCOUNT_STANDARD`, `FOUNDER_ADMIN_WHATSAPP`
   * `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET` (`>=32` random bytes), `WEBHOOK_SHARED_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, optional `GEMINI_API_KEY`.
2. **Promote Founder Admin Account**:
   * Sign in once via WhatsApp (`Join` -> `Eater`), then set `UPDATE public.users SET role = 'admin' WHERE whatsapp_e164 = '+8801XXXXXXXXX';` in Supabase SQL Editor. Bookmark `https://healthykhaibd.com/admin`.
3. **Replace `[SAMPLE]` Seed Records & Taste-Check First Kitchens**:
   * Delete `[SAMPLE] Fit Tiffin Mirpur` and `[SAMPLE] Coach Arafat`, onboard 5–10 taste-checked Dhaka home kitchens via `/admin` -> **Kitchen Studio** with real dish photos, and run the 10-point Dhaka 4G Facebook/Instagram in-app browser smoke test (`docs/09-DEPLOYMENT-RUNBOOK.md`).

### 11.6 Recommended Next Engineering Steps
1. Complete `T-25` live credential & DNS cutover on `healthykhaibd.com`.
2. Record the 30-second launch showreel using the §10 storyboard (`390×844`, `/?intro=1`).
3. Monitor `lead_reveals` -> `reviews` conversion in `/admin` (`Leads Export`) for 14 days, then enable VAPID Web Push streak reminders and evaluate unlocking `UPCOMING_FEATURE_FLAGS.sellerSelfPortal` for top `verified_partner` kitchens.
