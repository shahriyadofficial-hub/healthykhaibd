# HealthyKhai (by Ojon) — Session Progress Log

> Append-only handoff log. Every coding session records completed tasks (`T-01`..`T-25`), files touched, gotchas, and the next unchecked task ID.

## [2026-12-17] Repo Bootstrap — Docs, Agent Rules & Workspace Skills Ready
- **Branch:** `main`
- **Status:** Initialized repository layout (`docs/`, `AGENTS.md`, `CLAUDE.md`, `TASKS.md`, `.agents/skills/`) excluding prompt files.
- **Next Unchecked Task:** `T-01`

## [2026-12-17] T-01 — Next.js App Router Scaffold, Strict TypeScript & Tailwind v4 Setup
- **Branch:** `feat/T-01-project-scaffold` (merged to `main`)
- **Status:** Completed & Verified (`lint`, `typecheck`, `build`, `test` green)
- **Files Created/Modified:** `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `.env.example`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/components/MotionProvider.tsx`, `src/modules/**`, `src/modules/_future_stubs/README.md`
- **Key Decisions / Gotchas:** Initialized Next.js 16.5.3 + React 19.3.1 + Tailwind v4 `@theme inline` tokens + `next/font/google` (`Plus Jakarta Sans`, `DM Sans`, `Hind Siliguri`) + `<MotionProvider>` (`LazyMotion` strict + `MotionConfig reducedMotion="user"`).
- **Next Unchecked Task:** `T-02` (parallel M1 batch: `T-02`, `T-03`, `T-04`)

## [2026-12-17] T-02 — Shared Apple-Grade UI Primitives & Mobile Bottom Navigation
- **Branch:** `feat/T-02-apple-ui-primitives` (merged to `main`)
- **Status:** Completed & Verified (`lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/lib/motion.ts`, `src/components/BottomNav.tsx`, `src/components/TopNav.tsx`, `src/components/GlassSheet.tsx`, `src/components/MacroRing.tsx`, `src/components/DisclaimerBanner.tsx`, `src/app/layout.tsx`, `src/app/page.tsx`
- **Key Decisions / Gotchas:** Used `onCloseRef` in `GlassSheet` so inline `onClose` callbacks don't re-run focus-trap effects on parent re-renders; all mobile interactive controls verified `>= 44x44px` with zero horizontal overflow.
- **Next Unchecked Task:** `T-04` (while awaiting Supabase project creation confirmation for `T-03`)

## [2026-12-17] T-04 — Bangladesh Phone Normalizer, Rate Limiter & PostHog Client
- **Branch:** `feat/T-04-core-utilities` (merged to `main`)
- **Status:** Completed & Verified (`test` 13/13, `lint`, `typecheck`, `build` green)
- **Files Created/Modified:** `src/lib/bd-phone.ts`, `src/lib/rate-limit.ts`, `src/lib/analytics.ts`, `src/lib/image-compress.ts`, `src/lib/__tests__/bd-phone.test.ts`, `vitest.config.ts`
- **Key Decisions / Gotchas:** Implemented Upstash Redis REST `EVAL` Lua sliding-window rate limiter with SHA-256 IP hashing and automatic in-memory dev fallback; Bengali digit `০-৯` normalization + `01[3-9]` validation covered by 13 Vitest tests.
- **Next Unchecked Task:** `T-03` (authoring SQL + typed Supabase clients while awaiting Supabase project creation confirmation)

## [2026-12-17] T-03 (Part 1: SQL & Typed Clients) — Supabase Clients, Migrations & Strict RLS Verification
- **Branch:** `feat/T-03-supabase-schema-rls` (merged to `main`; `T-03` stays `[ ]` until live Supabase MCP apply & RLS proof)
- **Status:** SQL Migrations (`001`–`003`) & Typed Clients Verified (`test`, `lint`, `typecheck`, `build` green); live remote RLS check pending user confirmation to create `healthykhaibd` in `Doors Developers`
- **Files Created/Modified:** `supabase/migrations/001_initial_schema.sql`, `supabase/migrations/002_rls_and_atomic_rpcs.sql`, `supabase/migrations/003_seed_dhaka_areas_and_sample_data.sql`, `src/lib/supabase/types.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`
- **Key Decisions / Gotchas:** 19 tables, `trg_wallet_ledger_immutable`, `REVOKE ALL` on `kitchen_contacts`/`coach_contacts`/`whatsapp_verifications`/`area_requests`/`admin_audit_logs`, 5 `SECURITY DEFINER` (`SET search_path = ''`) RPCs, and strict zero-`any` `Database` types + `import "server-only"` on `admin.ts`.
- **Next Unchecked Task:** `T-05` (while awaiting Supabase project creation confirmation to finalize `T-03`)

## [2026-12-17] T-05 — Dual-Mode Zero-Cost WhatsApp Auth & HttpOnly Session Layer
- **Branch:** `feat/T-05-whatsapp-auth` (merged to `main`)
- **Status:** Completed & Verified (`test` 23/23, `lint`, `typecheck`, `build` green)
- **Files Created/Modified:** `src/modules/auth/schemas.ts`, `src/modules/auth/session.ts`, `src/modules/auth/service.ts`, `src/modules/auth/__tests__/auth.test.ts`, `src/app/api/auth/whatsapp/init/route.ts`, `src/app/api/auth/whatsapp/status/route.ts`, `src/app/api/webhooks/whatsapp-verify/route.ts`, `src/app/api/auth/me/route.ts`
- **Key Decisions / Gotchas:** Implemented HS256 `hk_session` `HttpOnly` JWT cookie (`jose`), DB-verified `getSessionUser`, constant-time `verifyWebhookSecret`, sender-phone ownership check (`403 PHONE_MISMATCH`), honeypot silent rejection, and dual-mode `AUTH_MODE` preserving `[OFFICIAL_WHATSAPP_NUMBER_TBD]`.
- **Next Unchecked Task:** `T-03` (remote Supabase project creation, migrations `001`–`003` apply & live RLS verification) -> then `T-06`

## [2026-12-17] T-03 (Part 2: Live Supabase Provisioning & RLS Proof) — Supabase Clients, Migrations & Strict RLS Verification
- **Branch:** `main` (Supabase project `healthykhaibd` ref `pkwkqieexzjosrkmktrm` in `ap-southeast-1`)
- **Status:** Completed & Verified (Migrations `001`–`004` applied remotely; live REST RLS + Security Advisor green)
- **Files Created/Modified:** `supabase/migrations/004_harden_recalc_trigger_execute.sql`, `TASKS.md`
- **Key Decisions / Gotchas:** Verified all 19 tables have `rls_enabled = true`; live PostgREST `anon` requests returned `401` for `kitchen_contacts`, `coach_contacts`, and `POST wallet_ledger`, while `kitchens` (1 `[SAMPLE]` row) & `areas` (19 Dhaka areas) returned `200`. Added migration `004` to revoke `EXECUTE` on `recalc_kitchen_stats()` from `anon`/`authenticated`, clearing all Supabase Security Advisor warnings.
- **Next Unchecked Task:** `T-07`

## [2026-12-17] T-06 — Interactive "Apnar Ojon Koto?" Weight Dial & Instant Macro Matcher
- **Branch:** `feat/T-06-ojon-hero-dial` (merged to `main`)
- **Status:** Completed & Verified (`test` 31/31, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/ojon-profile/calculations.ts`, `src/modules/ojon-profile/store.ts`, `src/modules/ojon-profile/components/OjonHeroDial.tsx`, `src/modules/ojon-profile/__tests__/calculations.test.ts`, `src/app/page.tsx`
- **Key Decisions / Gotchas:** Built full-bleed daylight mesh hero with `.text-ojon-gradient` + `.tnum` kg readout, `38–130 kg` GPU-spring ruler slider, all 6 Banglish weight zones in fixed-min-height container (`CLS = 0.00048`), `useSyncExternalStore` `localStorage` persistence, Jan 1 urgency strip, and `<MacroRing />`.
- **Next Unchecked Task:** `T-07`

## [2026-12-17] T-07 — Public Kitchen Directory, Filters & Empty-Area Demand Voting
- **Branch:** `feat/T-07-kitchen-directory` (merged to `main`)
- **Status:** Completed & Verified (`test` 42/42, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/kitchens/service.ts`, `src/modules/kitchens/components/KitchenCard.tsx`, `src/modules/kitchens/components/KitchenExplorer.tsx`, `src/modules/kitchens/components/EmptyAreaVoteCard.tsx`, `src/modules/kitchens/__tests__/service.test.ts`, `src/app/page.tsx`, `src/app/api/areas/vote/route.ts`, `public/images/sample-meal-1.svg`
- **Key Decisions / Gotchas:** Explicit `PUBLIC_KITCHEN_COLUMNS` + `toPublicKitchenDTO` guarantee zero `kitchen_contacts` exposure; wildcard-escaped `ILIKE` in `submitAreaVote`; deduplicated `handleResetAll` telemetry; ISR `revalidate = 300` on `/`.
- **Next Unchecked Task:** `T-08`

## [2026-12-17] T-08 — Hyper-Local Dhaka Area Landing Pages (`/dhaka/[area]`)
- **Branch:** `feat/T-08-dhaka-area-pages` (merged to `main`)
- **Status:** Completed & Verified (`test` 42/42, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900`, OG `image/png` green)
- **Files Created/Modified:** `src/app/dhaka/[area]/page.tsx`, `src/app/dhaka/[area]/opengraph-image.tsx`, `src/modules/kitchens/components/KitchenExplorer.tsx`
- **Key Decisions / Gotchas:** Generated 19 static Dhaka area pages (`revalidate = 300`) with Bangla+English metadata, canonical URLs, zero-PII JSON-LD (`CollectionPage` + `BreadcrumbList`), dynamic 1200x630 `ImageResponse` OG cards, and route-scoped `initialAreaSlug` overriding conflicting `localStorage`.
- **Next Unchecked Task:** `T-09`

## [2026-12-17] T-09 — Editorial Kitchen Detail Page (`/kitchen/[slug]`) & Dynamic OG Card
- **Branch:** `feat/T-09-kitchen-detail-page` (merged to `main`)
- **Status:** Completed & Verified (`test` 47/47, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900`, SSR/RSC zero-phone-leak proof green)
- **Files Created/Modified:** `src/app/kitchen/[slug]/page.tsx`, `src/app/kitchen/[slug]/opengraph-image.tsx`, `src/modules/kitchens/components/MenuSection.tsx`, `src/modules/kitchens/components/ReviewFeed.tsx`, `src/modules/kitchens/service.ts`, `src/modules/kitchens/__tests__/service.test.ts`
- **Key Decisions / Gotchas:** Explicit `PUBLIC_*_COLUMNS` projections + DTO sanitizers guarantee zero `kitchen_contacts`/`receipt_path`/`photo_sha256` leakage; verified `.next/server/app/kitchen/sample-fit-tiffin-mirpur.{html,rsc}` has zero BD phone digits and zero JSON-LD `telephone`; isolated T-10 masked CTA in `MenuSection.tsx`.
- **Next Unchecked Task:** `T-10`

## [2026-12-17] T-10 — WhatsApp-Gated Reveal API, Bottom Sheet & n8n 36h Webhook
- **Branch:** `feat/T-10-whatsapp-reveal-gate` (merged to `main` — Milestone 2 complete!)
- **Status:** Completed & Verified (`test` 56/56, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` E2E, SSR/RSC zero-leak proof green)
- **Files Created/Modified:** `src/modules/kitchens/schemas.ts`, `src/modules/kitchens/reveal-service.ts`, `src/app/api/kitchens/[id]/reveal/route.ts`, `src/modules/kitchens/components/RevealWhatsAppSheet.tsx`, `src/modules/kitchens/components/MenuSection.tsx`, `src/modules/kitchens/__tests__/reveal-service.test.ts`, `src/modules/auth/service.ts`, `src/modules/auth/session.ts`
- **Key Decisions / Gotchas:** Authenticated `POST /api/kitchens/[id]/reveal` enforces composite hourly+daily rate limits, invokes `reveal_contact_and_log` RPC (`kitchen` & `coach`), fires non-blocking n8n 36h webhook (`X-HK-Webhook-Secret`), and morphs `<RevealWhatsAppSheet />` into Unlocked state with `Open WhatsApp` + FB/IG WebView 1-tap `Copy Phone` & `Copy Demo Message` fallbacks; offline dev/CI auth fallback strictly gated by `!hasAdminSupabaseEnv() && process.env.VERCEL !== "1"`.
- **Next Unchecked Task:** `T-11` (Milestone 3: Verified Reviews, Anti-Fraud Wallet & Operations)

## [2026-12-17] T-11 — Verified Photo Review API with SHA-256 Dedupe & Velocity Caps
- **Branch:** `feat/T-11-verified-reviews-api` (merged to `main`)
- **Status:** Completed & Verified (`test` 70/70, `lint`, `typecheck`, `build` green)
- **Files Created/Modified:** `src/lib/file-security.ts`, `src/modules/reviews-wallet/schemas.ts`, `src/modules/reviews-wallet/review-service.ts`, `src/app/api/reviews/route.ts`, `src/modules/reviews-wallet/__tests__/review-service.test.ts`
- **Key Decisions / Gotchas:** Strict magic-byte file inspection + JPEG `APP1` EXIF stripping run *before* `computeSha256Hex` so EXIF edits cannot bypass duplicate-photo detection (`409 DUPLICATE_PHOTO`); orphan storage rollback on RPC failure; offline dev/CI store enforces identical `403`/`409`/`1/kitchen/7d`/`3/week` anti-fraud rules.
- **Next Unchecked Task:** `T-12`

## [2026-12-17] T-12 — Mobile-First Photo Review Submission UI & Direct Knock Landing
- **Branch:** `feat/T-12-review-submission-ui` (merged to `main`)
- **Status:** Completed & Verified (`test` 70/70, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/reviews-wallet/components/ReviewFormModal.tsx`, `src/app/review/[kitchenSlug]/page.tsx`, `src/modules/kitchens/components/ReviewFeed.tsx`, `src/app/kitchen/[slug]/page.tsx`
- **Key Decisions / Gotchas:** Built dual-mode `ReviewFormModal` (`inline` on `/review/[kitchenSlug]?code=...` + `modal` inside `<GlassSheet />` on `/kitchen/[slug]`) with inline WhatsApp verification, tactile `>= 44px` star pickers, Canvas `<= 600KB` EXIF-stripped photo compression, private receipt upload slot, and animated `+৳10 Added (Pending)` celebration state.
- **Next Unchecked Task:** `T-13`

## [2026-12-17] T-13 — HealthyWallet Ledger Page, Partner Vouchers & Atomic ৳100 Withdrawal
- **Branch:** `feat/T-13-healthy-wallet` (merged to `main`)
- **Status:** Completed & Verified (`test` 80/80 incl. concurrent ৳100 double-POST race test, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/reviews-wallet/wallet-service.ts`, `src/modules/reviews-wallet/schemas.ts`, `src/app/api/wallet/route.ts`, `src/app/api/wallet/redeem/route.ts`, `src/app/wallet/page.tsx`, `src/modules/reviews-wallet/components/WalletDashboard.tsx`, `src/modules/reviews-wallet/__tests__/wallet-service.test.ts`
- **Key Decisions / Gotchas:** Derived all balances exclusively from `wallet_ledger`; wired `request_wallet_redemption` RPC (`pg_advisory_xact_lock` + `FOR UPDATE`) + async FIFO mutex in offline parity mode proving strictly `200` + `409 INSUFFICIENT_BALANCE` on simultaneous double-POST; masked `payout_number` via `maskBdPhone()`.
- **Next Unchecked Task:** `T-14`

## [2026-12-17] T-14 — Public Kitchen Self-Onboarding Form (`/list-your-kitchen`)
- **Branch:** `feat/T-14-kitchen-onboarding` (merged to `main`)
- **Status:** Completed & Verified (`test` 89/89, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/kitchens/schemas.ts`, `src/app/api/kitchens/apply/route.ts`, `src/app/list-your-kitchen/page.tsx`, `src/modules/kitchens/components/KitchenApplyForm.tsx`, `src/modules/kitchens/__tests__/apply.test.ts`
- **Key Decisions / Gotchas:** Built Bangla/English zero-commission onboarding pitch preserving all `[TBD]` boundaries; strict `https://` URL validation + Bengali-numeral BD phone normalization + mandatory 1-Page Kitchen Responsibility Acknowledgment checkbox (`agreement_signed_at`); saves `is_active: false` draft + locked `kitchen_contacts` with partial-failure rollback and zero contact echo in `201` response.
- **Next Unchecked Task:** `T-15`

## [2026-12-17] T-15 — Protected Admin Operations Dashboard (`/admin`)
- **Branch:** `feat/T-15-admin-dashboard` (merged to `main` — Milestone 3 complete!)
- **Status:** Completed & Verified (`test` 98/98 incl. 9 RBAC/ops tests, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/admin/schemas.ts`, `src/modules/admin/service.ts`, `src/modules/admin/components/AdminDashboard.tsx`, `src/modules/admin/__tests__/admin-auth.test.ts`, `src/app/admin/page.tsx`, `src/app/api/admin/reviews/[id]/moderate/route.ts`, `src/app/api/admin/withdrawals/[id]/pay/route.ts`, `src/app/api/admin/kitchens/route.ts`, `src/app/api/admin/kitchens/[id]/route.ts`, `src/app/api/admin/leads/export/route.ts`, `src/app/api/admin/ad-pool/route.ts`
- **Key Decisions / Gotchas:** DB-verified `requireAdminSession()` enforces `401` (guest) and `403` (non-admin) across all 8 admin handlers + SSR 403 gate on `/admin`; 60s server-only signed URLs for `private-uploads` receipts; `moderate_review_atomic` + Next.js 16 `revalidateTag("kitchens", "max")`; shared `payout_number` fraud detection; CSV formula-injection neutralization (`=`, `+`, `-`, `@`); `AdminDashboard` resyncs collections on `initialData.generatedAt` refresh.
- **Next Unchecked Task:** `T-16` (Milestone 4: Diet 3-Mode Engine, Deshi Calories & Viral Ojon Card)

## [2026-12-17] T-16 — Diet Plan Tab — Option 1 (Upload Existing Plan) & Kitchen Matcher
- **Branch:** `feat/T-16-diet-upload` (merged to `main`)
- **Status:** Completed & Verified (`test` 107/107, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/diet-engine/matcher.ts`, `src/app/api/diet/upload/route.ts`, `src/modules/diet-engine/components/DietPageClient.tsx`, `src/modules/diet-engine/components/UploadDietTab.tsx`, `src/app/diet/page.tsx`, `src/modules/diet-engine/__tests__/matcher.test.ts`
- **Key Decisions / Gotchas:** Built zero-wall `/diet` ISR page (`revalidate = 300`) with 3-tab Apple segmented control (`builderSlot`/`coachesSlot` ready for T-17/T-18); instant guest tag/area/budget kitchen matching synced with `useOjonProfile()`; private PDF/image cloud save enforces magic-byte check + JPEG EXIF strip + `private-uploads` + 60s signed URL (`no-store`).
- **Next Unchecked Task:** `T-17`

## [2026-12-17] T-17 — Diet Plan Tab — Option 2 (Zero-Cost Local Blueprint + Copyable Prompt + Optional Gemini Flash)
- **Branch:** `feat/T-17-diet-smart-builder` (merged to `main`)
- **Status:** Completed & Verified (`test` 118/118, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/diet-engine/deshi-blueprint.ts`, `src/app/api/diet/generate/route.ts`, `src/modules/diet-engine/components/SmartDietBuilder.tsx`, `src/app/diet/page.tsx`, `src/modules/diet-engine/__tests__/deshi-blueprint.test.ts`
- **Key Decisions / Gotchas:** Deterministic Deshi blueprint respects `dailyBudgetBdt` & dietary preferences with zero-PII Master AI Prompt; optional Gemini Flash passes `GEMINI_API_KEY` solely via `x-goog-api-key` header (`8s` timeout, `1/7d/user` quota) with guaranteed silent HTTP `200` fallback to `local_blueprint`; wired into `/diet` `builderSlot`.
- **Next Unchecked Task:** `T-18`

## [2026-12-17] T-18 — Diet Plan Tab — Option 3 (Expert Online Coach Directory)
- **Branch:** `feat/T-18-expert-coaches` (merged to `main`)
- **Status:** Completed & Verified (`test` 124/124, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900`, SSR/RSC zero-coach-leak proof green)
- **Files Created/Modified:** `src/modules/diet-engine/coach-service.ts`, `src/modules/diet-engine/components/CoachDirectory.tsx`, `src/app/diet/page.tsx`, `src/modules/diet-engine/__tests__/coach-service.test.ts`
- **Key Decisions / Gotchas:** Explicit `PUBLIC_COACH_COLUMNS` + `toPublicCoachDTO` sanitizer guarantees zero `coach_contacts` leakage in `/diet.{html,rsc}`; reused `<RevealWhatsAppSheet targetType="coach" />` matching seeded `[SAMPLE] Coach Arafat` UUID cleanly.
- **Next Unchecked Task:** `T-19`

## [2026-12-17] T-19 — Deshi 80+ Food Calorie Lookup, Apple Macro Rings & Health Insights
- **Branch:** `feat/T-19-deshi-calories-insights` (merged to `main`)
- **Status:** Completed & Verified (`test` 131/131, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/calories/deshi-foods.json`, `src/modules/calories/insights-data.ts`, `src/modules/calories/components/CalorieTracker.tsx`, `src/app/calories/page.tsx`, `src/app/api/calories/log/route.ts`, `src/modules/calories/__tests__/calories.test.ts`
- **Key Decisions / Gotchas:** Authored 91 Bangladeshi foods across 8 categories with Bangla/Banglish aliases + 9 Dhaka Health Insights cards; atomic owner-scoped `DELETE /api/calories/log` prevents IDOR; zero-wall guest `localStorage` daily tracker auto-syncs with cloud when signed in. (Minor polish noted for T-22: `<MacroRing />` legend width on 7-col desktop card.)
- **Next Unchecked Task:** `T-20`

## [2026-12-17] T-20 — Playful Ojon Habit Profile & Shareable `9:16` Dhaka Health Score PNG Card
- **Branch:** `feat/T-20-ojon-habits-story-card` (merged to `main` — Milestone 4 complete!)
- **Status:** Completed & Verified (`test` 138/138, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` + `1080x1920` PNG export green)
- **Files Created/Modified:** `package.json`, `package-lock.json`, `src/modules/ojon-profile/score.ts`, `src/modules/ojon-profile/components/HabitQuiz.tsx`, `src/modules/ojon-profile/components/ShareableScoreCard.tsx`, `src/modules/ojon-profile/components/OjonProfilePageClient.tsx`, `src/app/ojon/page.tsx`, `src/app/api/ojon-profile/route.ts`, `src/modules/ojon-profile/__tests__/score.test.ts`
- **Key Decisions / Gotchas:** Deterministic 0–100 scoring across 6 non-shaming Dhaka archetypes; `next/dynamic({ ssr: false })` + click-time `html-to-image` dynamic import exports `1080x1920` 9:16 PNG with zero PII; authenticated `/api/ojon-profile` enforces Zod DB ranges and owner-scoped `user_id`.
- **Next Unchecked Task:** `T-21` (Milestone 5: QA, Security Hardening, CI/CD, Requested Polish/Upcoming Locked Flows & Launch Automation)

## [2026-12-17] T-21 — Transparent Co-Op Meta Ad Pool Public Page (`/partners/ads`)
- **Branch:** `feat/T-21-coop-ad-transparency` (merged to `main`)
- **Status:** Completed & Verified (`test` 144/144, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` green)
- **Files Created/Modified:** `src/modules/kitchens/service.ts`, `src/modules/kitchens/components/AdPoolLedger.tsx`, `src/app/partners/ads/page.tsx`, `src/modules/kitchens/__tests__/ad-pool.test.ts`
- **Key Decisions / Gotchas:** Public ISR (`revalidate = 300`, `ad-pool` tag) ledger via `createSupabaseAnonClient()` with explicit zero-PII columns and strict `https://` proof URL validation; preserves `[COOP_AD_PRICE_TBD]` honestly with qualitative explanation + optional `[SAMPLE]` preview toggle.
- **Next Unchecked Task:** Brand Logo + Design Guideline v1 Polish -> Locked Phase 2 Flows -> `T-22`

## [2026-12-17] Brand Logo & Design Guideline v1 Polish
- **Branch:** `feat/brand-logo-wcag-polish` (merged to `main`)
- **Status:** Completed & Verified (`test` 144/144, `lint`, `typecheck`, `build`, Playwright `390x844` & `1440x900` with 0 404s green)
- **Files Created/Modified:** `public/brand/*`, `public/favicon.ico`, `src/app/{icon,apple-icon}.png`, `src/lib/brand-og.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `src/components/{TopNav,MacroRing}.tsx`, `src/modules/ojon-profile/components/{OjonHeroDial,ShareableScoreCard}.tsx`, `src/modules/kitchens/components/KitchenCard.tsx`, plus WCAG AA contrast updates across UI components
- **Key Decisions / Gotchas:** Replaced `[LOGO_SVG_TBD]` with official `HealthyKhai-logo-high-res` assets across TopNav, mobile Ojon header, Story Card PNG export, favicon/app icons, and OG images; enforced Design Guideline v1 WCAG AA tokens (`#9A3412` on `#FFF7ED`, `#065F46` on `#ECFDF5`, `#4B5953` on `#FAF9F6`), fixed `<MacroRing />` legend truncation, and added GPU-composited `KitchenCard` entrance animation.
- **Next Unchecked Task:** Locked Phase 2 Flows (Seller Inventory, Custom-Date Subscriptions, Seller Portal) -> `T-22`

## [2026-12-18] Upcoming Locked Phase 2 Flows (Seller Inventory, Custom-Date Subscriptions & Seller Portal)
- **Branch:** `feat/upcoming-locked-flows` (merged to `main`)
- **Status:** Completed, Feature-Locked (`423 FEATURE_LOCKED_UPCOMING`), Migration `005` applied & RLS-verified (`test` 149/149, `lint`, `typecheck`, `build`, Playwright green)
- **Files Created/Modified:** `src/lib/feature-flags.ts`, `supabase/migrations/005_upcoming_locked_phase2_features.sql`, `src/lib/supabase/types.ts`, `src/modules/_future_stubs/{seller-inventory,subscriptions,__tests__}/*`, `src/app/{seller,subscriptions}/page.tsx`, `src/app/api/{seller/inventory,seller/profile,subscriptions}/route.ts`, `src/modules/kitchens/components/MenuSection.tsx`, `src/modules/admin/components/AdminDashboard.tsx`
- **Key Decisions / Gotchas:** Implemented Seller Inventory ("how many orders, when to deliver, what to buy"), Consumer Weekly/Monthly Custom-Date Subscriptions, and Seller Self-Serve Profile/Approval portal behind `UPCOMING_FEATURE_FLAGS` (`false` by default, HTTP `423`); fixed table-qualified RLS checks in migration `005` and verified `anon` receives `401` on all 5 new tables; added `Pending Applications` filter & `Approve & Go Live` button in `/admin`.
- **Next Unchecked Task:** `T-22`

## [2026-12-18] T-22 — Playwright Mobile & Security E2E Test Suite + Anti-Slop Visual Polish
- **Branch:** `feat/T-22-playwright-e2e-qa` (merged to `main`)
- **Status:** Completed & Verified (`test` 149/149, `npx playwright test` 26/26 across `mobile-390` + `desktop-1440`, `lint`, `typecheck`, `build` green)
- **Files Created/Modified:** `package.json`, `package-lock.json`, `playwright.config.ts`, `tests/e2e/discovery-and-reveal.spec.ts`, `tests/e2e/review-wallet-antifraud.spec.ts`, `tests/e2e/diet-and-calories.spec.ts`, `tests/e2e/upcoming-locks-and-ojon.spec.ts`
- **Key Decisions / Gotchas:** Verified all MVP + security + locked-feature flows end-to-end across `390x844` and `1440x900` against `next start -p 3130`, proving zero contact leaks, `409` duplicate review rejection, concurrent wallet safety, `1080x1920` PNG export, `423` locked upcoming APIs, and `>= 44x44px` mobile touch targets.
- **Next Unchecked Task:** `T-23`

## [2026-12-18] T-23 — Security Headers, OWASP Audit & GitHub Actions CI Pipeline
- **Branch:** `feat/T-23-security-and-ci` (merged to `main`)
- **Status:** Completed & Verified (`test` 152/152, `mobile-390` Playwright 13/13 under CSP, `lint`, `typecheck`, `build`, secret scan green)
- **Files Created/Modified:** `next.config.ts`, `.github/workflows/ci.yml`, `src/lib/__tests__/security-config.test.ts`
- **Key Decisions / Gotchas:** Added strict OWASP security headers (`CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`), scoped Supabase Storage `images.remotePatterns`, and Node 22 GitHub Actions PR/push gate; secret scan clean; `npm audit --omit=dev` shows 0 critical (1 high `zod <4.6.6` advisory noted).
- **Next Unchecked Task:** `T-24`

## [2026-12-18] T-24, Migration 006 & `MVP-UPDATE-1.md` — n8n Automation, Storage Buckets & Spec Delta
- **Branch:** `feat/T-24-n8n-workflows` (merged to `main`) + `main` pre-launch prep
- **Status:** `T-24` Completed & Verified (`test` 164/164, `lint`, `typecheck`, `build`, live `curl` signature tests green); `public-media` & `private-uploads` storage buckets provisioned in Supabase (`pkwkqieexzjosrkmktrm`); `docs/MVP-UPDATE-1.md` authored
- **Files Created/Modified:** `src/app/api/webhooks/n8n/followup/route.ts`, `src/app/api/webhooks/n8n/followup/__tests__/followup.test.ts`, `automation/n8n-36h-review-knock.json`, `automation/n8n-weekly-kitchen-report.json`, `automation/n8n-daily-reels-assistant.json`, `supabase/migrations/006_storage_buckets_and_policies.sql`, `docs/MVP-UPDATE-1.md`, `TASKS.md`
- **Key Decisions / Gotchas:** `POST /api/webhooks/n8n/followup` uses `verifyWebhookSecret()` (`crypto.timingSafeEqual`) + idempotent `lead_reveals.followup_sent_at` update; provisioned `public-media` (`3MB`, public) & `private-uploads` (`5MB`, private) in Supabase Storage; documented all post-spec updates & locked Phase 2 flows in `docs/MVP-UPDATE-1.md`.
- **Next Unchecked Task:** `T-25` (manual founder `[TBD]` credentials, real kitchen seed replacement, Vercel/DNS launch smoke)

## [2026-12-18] T-26 — PWA Foundation, Mobile Responsiveness Sweep & Third-Party Brand Scrub
- **Branch:** `feat/T-26-pwa-foundation` (merged to `main`)
- **Status:** Completed & Verified (`lint`, `typecheck`, `test` 164/164, `build`, `test:e2e` 32/32 across `mobile-390` + `desktop-1440` green)
- **Files Created/Modified:** `scripts/generate-pwa-icons.mjs`, `public/icons/*`, `src/app/manifest.ts`, `public/sw.js`, `src/components/PwaRegister.tsx`, `src/components/OfflineRetryButton.tsx`, `src/app/offline/page.tsx`, `src/components/InstallAppCard.tsx`, `next.config.ts`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/calories/page.tsx`, `src/app/api/diet/generate/route.ts`, `src/modules/calories/components/CalorieTracker.tsx`, `src/modules/diet-engine/components/SmartDietBuilder.tsx`, `src/modules/diet-engine/deshi-blueprint.ts`, `src/modules/kitchens/components/KitchenApplyForm.tsx`, `src/lib/__tests__/security-config.test.ts`, `tests/e2e/pwa-and-shell.spec.ts`, `AGENTS.md`, `TASKS.md`
- **Key Decisions / Gotchas:** Added hand-written `public/sw.js` (`hk-v1`) that skips `/api/*`, `/admin*`, `/seller*`, `/wallet*` and serves `/offline` on navigation failure; added `16px` mobile input font-size rule in `globals.css` to prevent iOS zoom; scrubbed all visible third-party brand mentions while stripping Next.js's built-in `"Apple Color Emoji"` system font fallback in raw HTML checks.
- **Next Unchecked Task:** `T-27`

## [2026-12-18] T-27 — App Shell Revamp (Custom Nav Glyphs, MobileAppBar, InsightTicker & RegisterSheet)
- **Branch:** `feat/T-27-app-shell` (merged to `main`)
- **Status:** Completed & Verified (`lint`, `typecheck`, `test` 164/164, `build`, `test:e2e` 34/34 across `mobile-390` + `desktop-1440` green)
- **Files Created/Modified:** `src/components/nav/NavGlyphs.tsx`, `src/components/AppShellChrome.tsx`, `src/components/MobileAppBar.tsx`, `src/components/NotificationSheet.tsx`, `src/components/BottomNav.tsx`, `src/components/TopNav.tsx`, `src/modules/auth/components/RegisterSheet.tsx`, `src/modules/calories/local-log-store.ts`, `src/modules/calories/insights-data.ts`, `src/modules/calories/components/CalorieTracker.tsx`, `src/app/layout.tsx`, `tests/e2e/pwa-and-shell.spec.ts`, `tests/e2e/diet-and-calories.spec.ts`, `TASKS.md`
- **Key Decisions / Gotchas:** Extracted `local-log-store.ts` so `BottomNav`/`TopNav` read live daily calorie progress without bundling `deshi-foods.json` into root chrome; enforced `44px` minimum height on `insight-ticker-btn` and kept `RegisterSheet` strictly Eater + Home Kitchen (zero public admin link); scoped the E2E `Singara` Add button locator to avoid matching the `Bikel-er Adda` insight ticker text.
- **Next Unchecked Task:** `T-28`

## [2026-12-18] T-28 — Sonic Intro Onboarding, `Khao` Rename & Picture-First Dish Feed
- **Branch:** `feat/T-28-intro-and-khujo` (merged to `main`)
- **Status:** Completed & Verified (`typecheck`, `service.test.ts` 17/17 green)
- **Files Created/Modified:** `scripts/process-food-images.mjs`, `public/images/food/*`, `src/lib/sonic-logo.ts`, `src/modules/ojon-profile/components/WeightRuler.tsx`, `src/modules/ojon-profile/components/IntroExperience.tsx`, `src/modules/kitchens/service.ts`, `src/modules/kitchens/__tests__/service.test.ts`, `src/modules/kitchens/components/KhaoHome.tsx`, `src/modules/kitchens/components/MenuSection.tsx`, `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/components/{BottomNav,TopNav,MobileAppBar,InstallAppCard}.tsx`, `src/app/{manifest.ts,offline/page.tsx}`
- **Key Decisions / Gotchas:** Renamed `Khujo` -> `Khao` across navigation, manifest shortcuts, and home copy per founder direction; processed 9 photorealistic homemade Bangladeshi dish `.webp` assets + `320px` thumbs; extracted `WeightRuler`, added WebAudio pentatonic chime triggered on user tap, added `<head>` pre-hydration `data-intro` flash guard (skipping webdriver/bots unless `?intro=1`), and built `KhaoHome` with `Dishes | Kitchens` + explicit `Calorie Peek` padding.
- **Next Unchecked Task:** `T-29`

## [2026-12-18] T-29 — Ask Ojon Natural-Language Prompt Bar & `/api/ojon/ask`
- **Branch:** `feat/T-29-ask-ojon` (merged to `main`)
- **Status:** Completed & Verified (`ask-service.test.ts` 3/3 green)
- **Files Created/Modified:** `src/modules/ojon-profile/ask-service.ts`, `src/app/api/ojon/ask/route.ts`, `src/modules/ojon-profile/components/AskOjonBar.tsx`, `src/modules/ojon-profile/components/AskOjonSheet.tsx`, `src/lib/rate-limit.ts`, `src/app/page.tsx`, `src/modules/ojon-profile/__tests__/ask-service.test.ts`, `TASKS.md`
- **Key Decisions / Gotchas:** Built deterministic Banglish/English parser normalizing Bengali numerals for budget (`under ৳200`), Dhaka neighborhood, meal slots, diet tags, and Deshi calorie/protein math, backed by `30/day/IP` rate limiting and optional zero-PII 8s AI summary polish.
- **Next Unchecked Task:** `T-30`

## [2026-12-18] T-30 — Daily/Weekly Streaks, Aura Points & Brutal Habit Nudges
- **Branch:** `feat/T-30-streaks-nudges` (merged to `main`)
- **Status:** Completed & Verified (`streaks-and-nudges.test.ts` 3/3 green)
- **Files Created/Modified:** `src/modules/ojon-profile/streaks.ts`, `src/modules/ojon-profile/streak-store.ts`, `src/modules/calories/nudges.ts`, `src/components/NotificationSheet.tsx`, `src/components/AppShellChrome.tsx`, `src/modules/ojon-profile/components/WeightRuler.tsx`, `src/modules/ojon-profile/__tests__/streaks-and-nudges.test.ts`, `TASKS.md`
- **Key Decisions / Gotchas:** Added 5 habit streaks (`plate_drop`, `gym_receipt` with 1 weekly freeze, `protein_era`, `log_lock_in`, `scale_check`) with `+10` daily & `+50` 7-day Aura bonuses and compressed `<=160px` local-only thumbnails; wired live top streak, aura, and unread dot into root chrome and verified zero body-shaming vocabulary in unit tests.
- **Next Unchecked Task:** `T-31`

## [2026-12-18] T-31 — Ojon Profile Progressive Questions & Lifestyle Hub (`/ojon`)
- **Branch:** `feat/T-31-ojon-profile` (merged to `main`)
- **Status:** Completed & Verified (`typecheck`, `calculations.test.ts` 9/9 green)
- **Files Created/Modified:** `src/modules/ojon-profile/calculations.ts`, `src/modules/ojon-profile/store.ts`, `src/modules/ojon-profile/components/OjonProfilePageClient.tsx`, `src/app/ojon/page.tsx`, `src/modules/ojon-profile/__tests__/calculations.test.ts`, `tests/e2e/upcoming-locks-and-ojon.spec.ts`, `TASKS.md`
- **Key Decisions / Gotchas:** Extended `hk_ojon_profile_v1` backward-compatibly with optional local-only biometrics (`heightCm`, `ageYears`, `sex`, `activityLevel`, `targetWeightKg`) and food preferences (`dietPreference`, `budgetPerMealBdt`, `spiceLevel`, `allergies`), activating personalized Mifflin-St Jeor × activity math when biometrics are provided; rebuilt `/ojon` into a progressive single-topic bottom-sheet hub with completeness ring and Weight Journey SVG sparkline.
- **Next Unchecked Task:** `T-32`

## [2026-12-18] T-32 — Calorie Track Revamp (Meal Slots, Quick-Type Parser, Week Strip & Water)
- **Branch:** `feat/T-32-calorie-track` (merged to `main`)
- **Status:** Completed & Verified (`meal-parser.test.ts` 2/2 green)
- **Files Created/Modified:** `src/modules/calories/meal-parser.ts`, `src/modules/calories/__tests__/meal-parser.test.ts`, `src/modules/calories/components/CalorieTracker.tsx`, `TASKS.md`
- **Key Decisions / Gotchas:** Built `parseNaturalMealText` supporting English/Banglish/Bangla numerals and `"half"` multipliers with single-vs-pair egg disambiguation; upgraded `CalorieTracker` with a 7-day Dhaka mini-ring week strip, kcal-left + macro progress bars, 4 meal slots (`breakfast`/`lunch`/`snacks`/`dinner` stored locally), Quick-Type + Snap Plate Drop + Search logging, water glasses tracker, compact `AskOjonBar`, and `?food=` prefill.
- **Next Unchecked Task:** `T-33`

## [2026-12-18] T-33 — Admin Kitchen Studio (`/admin`) Media Upload & Inline Menu Editor
- **Branch:** `feat/T-33-admin-kitchen-studio` (merged to `main`)
- **Status:** Completed & Verified (`kitchen-studio.test.ts` 3/3 green)
- **Files Created/Modified:** `src/modules/admin/schemas.ts`, `src/modules/admin/studio-service.ts`, `src/app/api/admin/media/route.ts`, `src/app/api/admin/kitchens/[id]/menu/route.ts`, `src/app/api/admin/kitchens/[id]/menu/[itemId]/route.ts`, `src/modules/admin/components/KitchenStudio.tsx`, `src/modules/admin/components/AdminDashboard.tsx`, `src/modules/admin/__tests__/kitchen-studio.test.ts`, `TASKS.md`
- **Key Decisions / Gotchas:** Kept public UI free of any admin login/button while giving DB-verified admins a mobile-friendly (`390px`) `Kitchen Studio` tab inside `/admin` backed by `POST /api/admin/media` (`inspectAndSanitizeUpload` magic-byte + EXIF strip into `public-media`) and full menu CRUD with `admin_audit_logs` + ISR revalidation.
- **Next Unchecked Task:** `T-34`


## [2026-12-18] T-34 — `MVP-UPDATE-1.md` Refresh, Developer Guide & Final QA
- **Branch:** `feat/T-34-docs-mvp-update`
- **Status:** Completed & Verified (`lint`, `typecheck`, `vitest` 22 files / 177 tests, `next build`, `playwright` 34/34 green)
- **Files Created/Modified:** `docs/MVP-UPDATE-1.md`, `src/modules/ojon-profile/components/IntroExperience.tsx`, `src/modules/ojon-profile/components/OjonProfilePageClient.tsx`, `src/modules/ojon-profile/ask-service.ts`, `src/modules/admin/studio-service.ts`, `tests/e2e/pwa-and-shell.spec.ts`, `tests/e2e/discovery-and-reveal.spec.ts`, `tests/e2e/diet-and-calories.spec.ts`, `TASKS.md`, `PROGRESS.md`
- **Key Decisions / Gotchas:** Added `visible` on `intro-experience-overlay` so `html[data-intro="1"] #main-content { visibility: hidden; }` prevents FOUC behind the overlay without hiding the dialog itself. Appended complete §6–§11 (Feature Inventory, Route Map, Strategy & Copy Matrix, 30s SaaS Launch Video Storyboard, and Developer & Founder Guide) to `docs/MVP-UPDATE-1.md`.
- **Next Unchecked Task:** `T-25` (Manual Founder Launch Smoke & Production Cutover)

## [2026-12-26] UX Audit Fixes (Dec 24 Report)
- **Branch:** `fix/ux-audit-dec24`
- **Status:** Completed & Verified (`lint` 0 errors, `typecheck`, `vitest` 25 files / 196 tests, `next build` 75/75 static pages, mobile `390x844` browser verification green with 0 console/hydration errors)
- **Files Modified:** `src/modules/ojon-profile/ask-service.ts`, `src/modules/ojon-profile/components/{AskOjonBar,AskOjonSheet,DiningTableGrid,OjonProfilePageClient}.tsx`, `src/modules/ojon-profile/calculations.ts`, `src/modules/ojon-profile/streak-store.ts`, `src/modules/adda/components/AddaClient.tsx`, `src/modules/kitchens/service.ts`, `src/modules/kitchens/components/{KhaoHome,KitchenApplyForm,EmptyAreaVoteCard}.tsx`, `src/modules/auth/components/RegisterSheet.tsx`, `src/modules/calories/{meal-parser,nudges}.ts`, `src/modules/calories/components/CalorieTracker.tsx`, `src/components/{AppShellChrome,FitGuide,MobileAppBar}.tsx`, `src/app/list-your-kitchen/page.tsx`, `src/app/privacy/page.tsx`, plus regression tests in `ask-service.test.ts`, `meal-parser.test.ts`, `streaks-and-nudges.test.ts`, `calculations.test.ts`, and `service.test.ts`
- **Key Decisions / Gotchas:** Added medical-condition guard to Ask Gullu (`medical_notice`), 18+ age gate + wellbeing/minor safety response + honest Demo Chat labeling in Adda, area-vote phone deduplication across IPs, low-weight fat-loss deficit pause (`<= 45 kg` / BMI `< 18.5`), inline Fit Guide below content, home `How it works` strip + `Set your target` + embedded `EmptyAreaVoteCard`, unchecked kitchen form defaults + BD cities + dated Feb 2027 wording + dark-mode badge contrast, and `>= 12px` My Ojon labels. Preserved `[OFFICIAL_WHATSAPP_NUMBER_TBD]` policy (env-driven on `/privacy` and copy-code fallback in `RegisterSheet`).
- **Remaining Manual / Founder Items:** Configure real `OFFICIAL_WHATSAPP_NUMBER`, verify live `healthykhaibd.vercel.app`, and delete the 3 sample/test records listed in the audit report.
