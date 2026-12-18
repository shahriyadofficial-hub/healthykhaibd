# HealthyKhai (by Ojon) — Atomic Execution Backlog (`TASKS.md`)

**Execution Rule:** Every task below (`T-01` to `T-25`) is scoped to **1 clean AI coding session** (ideal for `ralph-claude-code` or manual 1-session-1-branch runs). Complete **one** unchecked task per session, verify its exact command, mark `[x]`, append to `PROGRESS.md`, and stop cleanly. Phase 2–3 expansion tasks (`T-26`–`T-40`) live in `docs/10-POST-MVP-ROADMAP.md` (`context/10-post-mvp-roadmap.md`).

---

## Milestone 1: Foundation, Design Tokens & Database Security (Days 1–3)

* \[x\] **T-01: Next.js App Router Scaffold, Strict TypeScript & Tailwind v4 Setup**

  * **Branch:** `feat/T-01-project-scaffold`
  * **Files:** `package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/globals.css`, `.env.example`, `src/modules/_future_stubs/README.md`, `AGENTS.md`, `CLAUDE.md`, `PROGRESS.md`
  * **Docs:** `docs/01-BRANDING-DESIGN.md` (§3–§4), `docs/03-TRD.md` (§1–§2), `docs/05-MVP-SPRINT.md`
  * **Scope:** Initialize Next.js App Router + Tailwind v4 `@theme` alabaster/emerald/terracotta tokens + `next/font/google` (`Plus Jakarta Sans`, `DM Sans`, `Hind Siliguri`) + `<LazyMotion features={domAnimation} strict>`/`<MotionConfig reducedMotion="user">` root wrapper + clean `src/modules/` folder skeleton.
  * **Verify:** `npm run lint && npm run typecheck && npm run build`
  * **Complexity:** Small

* \[x\] **T-02: Shared Apple-Grade UI Primitives & Mobile Bottom Navigation**

  * **Branch:** `feat/T-02-apple-ui-primitives`
  * **Files:** `src/lib/motion.ts`, `src/components/BottomNav.tsx`, `src/components/TopNav.tsx`, `src/components/GlassSheet.tsx`, `src/components/MacroRing.tsx`, `src/components/DisclaimerBanner.tsx`
  * **Docs:** `docs/01-BRANDING-DESIGN.md` (§5–§6)
  * **Scope:** Build frosted `surface-glass` iOS mobile bottom tab bar (`Explore`, `Diet`, `Calories`, `Ojon`, `Wallet` with Framer Motion `layoutId` active pill), desktop top bar, reusable drag-to-dismiss bottom sheet, explicit Direct Kitchen Order disclaimer banner, and Apple Health concentric SVG macro ring.
  * **Verify:** `npm run typecheck && npm run build` + Playwright mobile `390x844` check (`>= 44px` touch targets, zero overflow)
  * **Complexity:** Medium

* \[x\] **T-03: Supabase Clients, Migrations & Strict RLS Verification**

  * **Branch:** `feat/T-03-supabase-schema-rls`
  * **Files:** `supabase/migrations/001_initial_schema.sql`, `supabase/migrations/002_rls_and_atomic_rpcs.sql`, `supabase/migrations/003_seed_dhaka_areas_and_sample_data.sql`, `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, `src/lib/supabase/types.ts`
  * **Docs:** `docs/04-DATABASE-RLS.md` (§3–§5), `docs/03-TRD.md` (§2)
  * **Scope:** Add SQL migrations (including `reveal_contact_and_log`, `submit_review_with_reward`, `request_wallet_redemption`, `moderate_review_atomic`, `admin_audit_logs`, `calorie_logs`, and `prevent_wallet_ledger_mutation`), typed Supabase clients (`import "server-only"` guard on `admin.ts`), and apply/verify migrations via Supabase MCP so `kitchen_contacts` & `coach_contacts` return `0` rows / permission denied to `anon`.
  * **Verify:** `npm run typecheck` + Supabase MCP RLS verification query confirming `anon` cannot read `kitchen_contacts` or write `wallet_ledger`
  * **Complexity:** Medium

* \[x\] **T-04: Bangladesh Phone Normalizer, Rate Limiter & PostHog Client**

  * **Branch:** `feat/T-04-core-utilities`
  * **Files:** `src/lib/bd-phone.ts`, `src/lib/rate-limit.ts`, `src/lib/analytics.ts`, `src/lib/image-compress.ts`, `src/lib/__tests__/bd-phone.test.ts`
  * **Docs:** `docs/02-PRD.md` (§3–§4), `docs/03-TRD.md` (§3, §5), `docs/06-SECURITY-ANTIFRAUD.md` (§2.2, §3.1)
  * **Scope:** Build Bengali-to-ASCII BD phone normalizer (`+8801[3-9]XXXXXXXX`) with unit tests, Upstash Redis sliding-window rate limiter (with graceful in-memory dev fallback), typed PostHog + Meta Pixel helper matching PRD §4 taxonomy, and client-side Canvas image compressor (`<= 600KB`, strips EXIF).
  * **Verify:** `npm test && npm run typecheck && npm run build`
  * **Complexity:** Small

* \[x\] **T-05: Dual-Mode Zero-Cost WhatsApp Auth & HttpOnly Session Layer**

  * **Branch:** `feat/T-05-whatsapp-auth`
  * **Files:** `src/modules/auth/schemas.ts`, `src/modules/auth/session.ts`, `src/modules/auth/service.ts`, `src/app/api/auth/whatsapp/init/route.ts`, `src/app/api/auth/whatsapp/status/route.ts`, `src/app/api/webhooks/whatsapp-verify/route.ts`, `src/app/api/auth/me/route.ts`
  * **Docs:** `docs/03-TRD.md` (§3–§4), `docs/04-DATABASE-RLS.md` (§3), `docs/06-SECURITY-ANTIFRAUD.md` (§4.2)
  * **Scope:** Implement signed `HttpOnly` `hk_session` JWT cookie, `AUTH_MODE` flag (`whatsapp_inbound` nonce webhook with `timingSafeEqual` `X-HK-Webhook-Secret` + `instant_soft_verify` Day-1 fallback), honeypot check, and rate-limited auth endpoints.
  * **Verify:** `npm run typecheck && npm run build` + curl/Vitest test of `init` -> `status` -> `me` cookie flow
  * **Complexity:** Medium

---

## Milestone 2: Discovery, "Apnar Ojon Koto?" Hero & WhatsApp Reveal Gate (Days 4–6)

* \[x\] **T-06: Interactive "Apnar Ojon Koto?" Weight Dial & Instant Macro Matcher**

  * **Branch:** `feat/T-06-ojon-hero-dial`
  * **Files:** `src/modules/ojon-profile/calculations.ts`, `src/modules/ojon-profile/components/OjonHeroDial.tsx`, `src/modules/ojon-profile/store.ts`
  * **Docs:** `docs/01-BRANDING-DESIGN.md` (§2.2, §5.2), `docs/02-PRD.md` (Story 1.1)
  * **Scope:** Build the full-bleed daylight mesh hero with gradient `kg` readout (`tabular-nums`), ruler tick slider (`38–130 kg`), live animated Banglish micro-reactions across all 6 weight zones, Goal pills, Dhaka Area selector, `localStorage` persistence, and New Year urgency strip.
  * **Verify:** `npm run typecheck && npm run build` + Playwright `390x844` slider interaction & zero CLS check
  * **Complexity:** Medium

* \[x\] **T-07: Public Kitchen Directory, Filters & Empty-Area Demand Voting**

  * **Branch:** `feat/T-07-kitchen-directory`
  * **Files:** `src/modules/kitchens/service.ts`, `src/modules/kitchens/components/KitchenCard.tsx`, `src/modules/kitchens/components/KitchenExplorer.tsx`, `src/modules/kitchens/components/EmptyAreaVoteCard.tsx`, `src/app/page.tsx`, `src/app/api/areas/vote/route.ts`
  * **Docs:** `docs/01-BRANDING-DESIGN.md` (§5.2), `docs/02-PRD.md` (Story 2.1), `docs/03-TRD.md` (§2, §5)
  * **Scope:** Wire `/` with ISR (`revalidate = 300`), explicit `PublicKitchenDTO` projection (zero phone fields), editorial `16:10` KitchenCards (`HealthyKhai Tasted` + Demo badge), live filtering by Area/Budget/Diet/Slot synced with `OjonHeroDial`, and Empty Area voting into `area_requests`.
  * **Verify:** `npm run typecheck && npm run build` + Playwright filter & empty-area vote verification
  * **Complexity:** Medium

* \[x\] **T-08: Hyper-Local Dhaka Area Landing Pages (`/dhaka/[area]`)**

  * **Branch:** `feat/T-08-dhaka-area-pages`
  * **Files:** `src/app/dhaka/[area]/page.tsx`, `src/app/dhaka/[area]/opengraph-image.tsx`
  * **Docs:** `docs/02-PRD.md` (Story 2.1), `docs/03-TRD.md` (§5)
  * **Scope:** Build SEO-indexed Co-Op Meta Ad landing pages pre-filtered to each Dhaka neighborhood (e.g., `/dhaka/mirpur-10`, `/dhaka/dhanmondi`) with dynamic Bangla/English metadata and Facebook OG preview cards.
  * **Verify:** `npm run typecheck && npm run build` (confirm static params + OG route compile cleanly)
  * **Complexity:** Small

* \[x\] **T-09: Editorial Kitchen Detail Page (`/kitchen/[slug]`) & Dynamic OG Card**

  * **Branch:** `feat/T-09-kitchen-detail-page`
  * **Files:** `src/app/kitchen/[slug]/page.tsx`, `src/app/kitchen/[slug]/opengraph-image.tsx`, `src/modules/kitchens/components/MenuSection.tsx`, `src/modules/kitchens/components/ReviewFeed.tsx`
  * **Docs:** `docs/02-PRD.md` (Story 2.2), `docs/03-TRD.md` (§5), `docs/06-SECURITY-ANTIFRAUD.md` (§2.1)
  * **Scope:** Build kitchen profile with categorized menus (Demo/Daily/Weekly/Monthly + kcal/protein tags), approved photo review feed, explicit Direct Kitchen Order disclaimer, and masked WhatsApp CTA. Guarantee zero contact leakage in SSR HTML/RSC payload.
  * **Verify:** `npm run build` + Playwright assertion confirming sample WhatsApp number (`+8801700000001` / `01700000001`) is absent from page HTML & network JSON before reveal
  * **Complexity:** Medium

* \[x\] **T-10: WhatsApp-Gated Reveal API, Bottom Sheet & n8n 36h Webhook**

  * **Branch:** `feat/T-10-whatsapp-reveal-gate`
  * **Files:** `src/modules/kitchens/schemas.ts`, `src/modules/kitchens/reveal-service.ts`, `src/app/api/kitchens/[id]/reveal/route.ts`, `src/modules/kitchens/components/RevealWhatsAppSheet.tsx`
  * **Docs:** `docs/01-BRANDING-DESIGN.md` (§5.2), `docs/02-PRD.md` (Story 3.1), `docs/04-DATABASE-RLS.md` (§1.2, §4)
  * **Scope:** Build rate-limited reveal endpoint calling `reveal_contact_and_log` RPC (logging `lead_reveals` + generating `demo_code` + reading locked contacts) + firing async n8n webhook, paired with the glassmorphic bottom sheet that handles verification and morphs into the Unlocked state (both `Open WhatsApp` deep-link AND 1-tap `Copy Number + Copy Demo Message` for FB in-app browsers).
  * **Verify:** `npm run typecheck && npm run build` + Playwright E2E test of guest -> reveal -> unlocked state + DB log check
  * **Complexity:** Medium

---

## Milestone 3: Verified Reviews, Anti-Fraud Wallet & Operations (Days 7–9)

* \[x\] **T-11: Verified Photo Review API with SHA-256 Dedupe & Velocity Caps**

  * **Branch:** `feat/T-11-verified-reviews-api`
  * **Files:** `src/modules/reviews-wallet/schemas.ts`, `src/modules/reviews-wallet/review-service.ts`, `src/app/api/reviews/route.ts`
  * **Docs:** `docs/02-PRD.md` (Stories 4.1–4.2), `docs/04-DATABASE-RLS.md` (§4), `docs/06-SECURITY-ANTIFRAUD.md` (§3)
  * **Scope:** Validate multipart photo upload (magic-byte MIME check, `<= 3MB`, EXIF APP1 guard), compute SHA-256 hash, upload meal photo (`public-media`) & receipt (`private-uploads`), invoke atomic `submit_review_with_reward` RPC (blocking self-reviews with `403`, duplicate photos with `409 DUPLICATE_PHOTO`, and enforcing `1/kitchen/7d` & `3/week` caps with `+৳10` pending ledger entry), and return `201 { ok: true, data: { reviewId, rewardEligible, creditAddedBdt } }`.
  * **Verify:** `npm run typecheck && npm run build` + API integration test confirming duplicate photo returns `409` and 2nd review within 7d gets `reward_eligible=false`
  * **Complexity:** Medium

* \[x\] **T-12: Mobile-First Photo Review Submission UI & Direct Knock Landing**

  * **Branch:** `feat/T-12-review-submission-ui`
  * **Files:** `src/modules/reviews-wallet/components/ReviewFormModal.tsx`, `src/app/review/[kitchenSlug]/page.tsx`
  * **Docs:** `docs/01-BRANDING-DESIGN.md` (§2.2), `docs/02-PRD.md` (Story 4.1)
  * **Scope:** Build dedicated `/review/[kitchenSlug]?code=...` landing page (target of the 36h WhatsApp knock!) and in-page modal with star sliders, client-side 4G photo compression (`<= 600KB`), receipt proof slot, and animated `+৳10 Added (Pending)` celebration state.
  * **Verify:** `npm run typecheck && npm run build` + Playwright `390x844` upload & form validation check
  * **Complexity:** Small

* \[x\] **T-13: HealthyWallet Ledger Page, Partner Vouchers & Atomic ৳100 Withdrawal**

  * **Branch:** `feat/T-13-healthy-wallet`
  * **Files:** `src/modules/reviews-wallet/wallet-service.ts`, `src/app/api/wallet/route.ts`, `src/app/api/wallet/redeem/route.ts`, `src/app/wallet/page.tsx`, `src/modules/reviews-wallet/components/WalletDashboard.tsx`
  * **Docs:** `docs/02-PRD.md` (Story 4.3), `docs/04-DATABASE-RLS.md` (§1.3, §4), `docs/06-SECURITY-ANTIFRAUD.md` (§3.2)
  * **Scope:** Build `/wallet` showing Available vs Pending BDT, progress bar to `৳100`, itemized ledger history, instant Kitchen Discount Voucher redemption (`৳20–৳50`), and bKash/Nagad payout form (`>= ৳100`) invoking atomic `request_wallet_redemption` RPC (`pg_advisory_xact_lock` + `FOR UPDATE`).
  * **Verify:** `npm run typecheck && npm run build` + concurrent double-POST test proving wallet cannot be overdrawn (`200` + `409 INSUFFICIENT_BALANCE`)
  * **Complexity:** Medium

* \[x\] **T-14: Public Kitchen Self-Onboarding Form (`/list-your-kitchen`)**

  * **Branch:** `feat/T-14-kitchen-onboarding`
  * **Files:** `src/app/list-your-kitchen/page.tsx`, `src/app/api/kitchens/apply/route.ts`, `src/modules/kitchens/components/KitchenApplyForm.tsx`
  * **Docs:** `docs/02-PRD.md` (Story 6.1), `01-Market-Research-and-Growth-Strategy.md` (§2)
  * **Scope:** Build clean Bangla/English partner pitch page + application form capturing menu, Dhaka areas, Demo Offer, owner WhatsApp, and mandatory checkbox for the **1-Page Kitchen Responsibility Acknowledgment** (saves `is_active=false` draft + locked contact + triggers admin alert).
  * **Verify:** `npm run typecheck && npm run build` + Playwright form submission test
  * **Complexity:** Small

* \[x\] **T-15: Protected Admin Operations Dashboard (`/admin`)**

  * **Branch:** `feat/T-15-admin-dashboard`
  * **Files:** `src/modules/admin/service.ts`, `src/app/admin/page.tsx`, `src/app/api/admin/reviews/[id]/moderate/route.ts`, `src/app/api/admin/withdrawals/[id]/pay/route.ts`, `src/app/api/admin/kitchens/route.ts`, `src/app/api/admin/kitchens/[id]/route.ts`, `src/app/api/admin/leads/export/route.ts`, `src/app/api/admin/ad-pool/route.ts`
  * **Docs:** `docs/02-PRD.md` (Story 6.2), `docs/03-TRD.md` (§4), `docs/04-DATABASE-RLS.md` (§4), `docs/06-SECURITY-ANTIFRAUD.md` (§3.2, §4.2)
  * **Scope:** DB-verified `role='admin'` gated `/admin` panel to: (a) create/edit/pause/delist kitchens (highlighting `complaint_count >= 2`), (b) view private receipt proofs via 60s signed URLs and call `moderate_review_atomic` (`+৳10` credit promotion + `revalidateTag('kitchens')`), (c) highlight shared `payout_number` fraud flags & mark `৳100` payouts `completed` with TxnID, (d) export weekly WhatsApp lead reports per kitchen, and (e) publish Co-Op Meta Ad pool cycles with `admin_audit_logs`.
  * **Verify:** `npm run typecheck && npm run build` + verify non-admin receives `403` on all `/api/admin/*` routes
  * **Complexity:** Medium

---

## Milestone 4: Diet 3-Mode Engine, Deshi Calories & Viral Ojon Card (Days 10–12)

* \[x\] **T-16: Diet Plan Tab — Option 1 (Upload Existing Plan) & Kitchen Matcher**

  * **Branch:** `feat/T-16-diet-upload`
  * **Files:** `src/modules/diet-engine/matcher.ts`, `src/app/api/diet/upload/route.ts`, `src/modules/diet-engine/components/UploadDietTab.tsx`, `src/app/diet/page.tsx`
  * **Docs:** `docs/02-PRD.md` (Story 5.1), `docs/03-TRD.md` (§4)
  * **Scope:** Build `/diet` 3-tab shell (`Upload Plan`, `Build Free Plan`, `Expert Coaches`). Implement Option 1 private PDF/image upload (magic-byte validated, stored in `private-uploads` with 60s signed URL) + meal tag chips that immediately return matching nearby kitchens.
  * **Verify:** `npm run typecheck && npm run build` + Playwright upload & tag matching test
  * **Complexity:** Small

* \[x\] **T-17: Diet Plan Tab — Option 2 (Zero-Cost Local Blueprint + Copyable Prompt + Optional Gemini Flash)**

  * **Branch:** `feat/T-17-diet-smart-builder`
  * **Files:** `src/modules/diet-engine/deshi-blueprint.ts`, `src/app/api/diet/generate/route.ts`, `src/modules/diet-engine/components/SmartDietBuilder.tsx`
  * **Docs:** `docs/02-PRD.md` (Story 5.2), `docs/03-TRD.md` (§4)
  * **Scope:** Build 5-field budget-aware Deshi diet form generating instant zero-API-cost Bangladeshi meal plans, a 1-click **Copy Master AI Prompt** button, optional rate-limited Gemini Flash call (`1/7d/user` with silent fallback to local blueprint), and top 3 budget-matched Dhaka kitchens.
  * **Verify:** `npm run typecheck && npm run build` + test both `local` and graceful fallback modes
  * **Complexity:** Medium

* \[x\] **T-18: Diet Plan Tab — Option 3 (Expert Online Coach Directory)**

  * **Branch:** `feat/T-18-expert-coaches`
  * **Files:** `src/modules/diet-engine/components/CoachDirectory.tsx`
  * **Docs:** `docs/02-PRD.md` (Story 5.3), `docs/04-DATABASE-RLS.md` (§4)
  * **Scope:** Display vetted online Bangladeshi fitness coaches with specialty, monthly BDT fee, and WhatsApp connect CTA reusing `RevealWhatsAppSheet` with `targetType='coach'` (reading `coach_contacts` via `reveal_contact_and_log` RPC and logging `lead_reveals`).
  * **Verify:** `npm run typecheck && npm run build` + confirm `coach_contacts` is absent from `/diet` HTML before reveal
  * **Complexity:** Small

* \[x\] **T-19: Deshi 80+ Food Calorie Lookup, Apple Macro Rings & Health Insights**

  * **Branch:** `feat/T-19-deshi-calories-insights`
  * **Files:** `src/modules/calories/deshi-foods.json`, `src/modules/calories/insights-data.ts`, `src/modules/calories/components/CalorieTracker.tsx`, `src/app/calories/page.tsx`, `src/app/api/calories/log/route.ts`
  * **Docs:** `docs/02-PRD.md` (Story 5.4), `docs/01-BRANDING-DESIGN.md` (§5.2)
  * **Scope:** Author accurate 80+ Bangladeshi food items JSON (`bhat`, `dal`, `ruti`, `dim`, `chicken`, `fish`, `singara`, `cha`, `oats`, etc.), instant client search + 1-tap meal logging driving animated Apple Health `MacroRing`s (persisted in `localStorage` and synced to `calorie_logs` when signed in), plus swipeable Bangla/Banglish health insight cards.
  * **Verify:** `npm run typecheck && npm run build` + Playwright `390x844` ring animation & search test
  * **Complexity:** Medium

* \[x\] **T-20: Playful Ojon Habit Profile & Shareable `9:16` Dhaka Health Score PNG Card**

  * **Branch:** `feat/T-20-ojon-habits-story-card`
  * **Files:** `src/modules/ojon-profile/score.ts`, `src/modules/ojon-profile/components/HabitQuiz.tsx`, `src/modules/ojon-profile/components/ShareableScoreCard.tsx`, `src/app/ojon/page.tsx`, `src/app/api/ojon-profile/route.ts`
  * **Docs:** `docs/01-BRANDING-DESIGN.md` (§5.2), `docs/02-PRD.md` (Story 1.2)
  * **Scope:** Build Gen-Z Banglish habit cards (screen time, push-ups, cha cups, sleep, water), compute 0–100 Ojon Score & Dhaka archetype, sync to `ojon_profiles` when signed in, and dynamically import `html-to-image` (`ssr: false`) for 1-tap `9:16` Instagram/FB Story PNG download.
  * **Verify:** `npm run typecheck && npm run build` + verify PNG download triggers cleanly without PII
  * **Complexity:** Medium

---

## Milestone 5: QA, Security Hardening, CI/CD & Launch Automation (Days 13–15)

* \[x\] **T-21: Transparent Co-Op Meta Ad Pool Public Page (`/partners/ads`)**

  * **Branch:** `feat/T-21-coop-ad-transparency`
  * **Files:** `src/app/partners/ads/page.tsx`, `src/modules/kitchens/components/AdPoolLedger.tsx`
  * **Docs:** `01-Market-Research-and-Growth-Strategy.md` (§3.3), `docs/04-DATABASE-RLS.md` (§3), `docs/05-MVP-SPRINT.md`
  * **Scope:** Clean read-only dashboard displaying weekly cluster Meta Ad spend, per-kitchen split, total WhatsApp reveals generated, and cost-per-lead from `ad_pool_cycles` so partner kitchens verify ROI transparently.
  * **Verify:** `npm run typecheck && npm run build`
  * **Complexity:** Small

* \[x\] **T-22: Playwright Mobile & Security E2E Test Suite + Anti-Slop Visual Polish**

  * **Branch:** `feat/T-22-playwright-e2e-qa`
  * **Files:** `playwright.config.ts`, `tests/e2e/discovery-and-reveal.spec.ts`, `tests/e2e/review-wallet-antifraud.spec.ts`, `tests/e2e/diet-and-calories.spec.ts`
  * **Docs:** `docs/01-BRANDING-DESIGN.md`, `docs/02-PRD.md`, `docs/08-QA-AND-BUGFIX-PLAYBOOK.md`
  * **Scope:** Write & run full mobile (`390x844`) and desktop (`1440x900`) Playwright suite covering Ojon slider, zero contact leak before reveal, reveal logging + FB copy fallback, duplicate review `409` rejection, concurrent `৳100` double-spend (`200+409`), 12-point Apple visual rubric, and zero console/hydration errors. Fix any P0/P1 UI defects found.
  * **Verify:** `npx playwright test` (100% green)
  * **Complexity:** Medium

* \[x\] **T-23: Security Headers, OWASP Audit & GitHub Actions CI Pipeline**

  * **Branch:** `feat/T-23-security-and-ci`
  * **Files:** `.github/workflows/ci.yml`, `next.config.ts`, `docs/09-DEPLOYMENT-RUNBOOK.md` (reference)
  * **Docs:** `docs/06-SECURITY-ANTIFRAUD.md` (§5–§6), `docs/03-TRD.md`, `docs/09-DEPLOYMENT-RUNBOOK.md` (§2)
  * **Scope:** Add strict CSP/HSTS/X-Frame-Options/image `remotePatterns` in `next.config.ts`, add GitHub Actions PR gate (lint + typecheck + unit tests + build + Playwright mobile smoke), verify zero hardcoded secrets (`git log -p | grep -i service_role`), and confirm `npm audit --omit=dev`.
  * **Verify:** `npm run lint && npm run typecheck && npm run build` + GitHub Actions green check
  * **Complexity:** Small

* \[x\] **T-24: n8n 36-Hour WhatsApp Knock, Weekly Kitchen Report & Daily Reels Workflows**

  * **Branch:** `feat/T-24-n8n-workflows`
  * **Files:** `automation/n8n-36h-review-knock.json`, `automation/n8n-weekly-kitchen-report.json`, `automation/n8n-daily-reels-assistant.json`, `src/app/api/webhooks/n8n/followup/route.ts`
  * **Docs:** `docs/07-MARKETING-LAUNCH.md` (§5), `docs/03-TRD.md` (§4), `docs/06-SECURITY-ANTIFRAUD.md` (§4.2), `docs/09-DEPLOYMENT-RUNBOOK.md` (§5.2)
  * **Scope:** Build `POST /api/webhooks/n8n/followup` with `timingSafeEqual` `X-HK-Webhook-Secret` verification updating `lead_reveals.followup_sent_at`, and export ready-to-import n8n workflow JSONs for (a) 36-hour post-reveal review knock (honoring `users.whatsapp_opt_out`), (b) Sunday weekly kitchen lead-count WhatsApp report, and (c) 10 AM daily Reels script assistant.
  * **Verify:** `npm run typecheck && npm run build` + valid JSON parse & curl webhook signature test (`401` on invalid secret, `200` on valid secret)
  * **Complexity:** Small

* \[ \] **T-25: Production Supabase Migration, Seed Replacement & Launch Smoke Verification**

  * **Branch:** `feat/T-25-prod-launch-smoke`
  * **Files:** `PROGRESS.md` (final pre-launch verification record), `TASKS.md` (all `T-01`–`T-25` marked `[x]`)
  * **Docs:** `docs/09-DEPLOYMENT-RUNBOOK.md` (§3–§6), `docs/05-MVP-SPRINT.md` (§3), `docs/06-SECURITY-ANTIFRAUD.md` (§6)
  * **Scope:** Push `001`–`003` migrations to production Supabase (`ap-southeast-1`), create `public-media` & `private-uploads` storage buckets, run live `curl` RLS proof (`kitchen_contacts` = `[]`, `wallet_ledger` POST = `401/403`), delete `[SAMPLE]` kitchen/coach and seed real tasted Dhaka kitchens, promote founder WhatsApp to `role='admin'`, verify Vercel DNS (`healthykhaibd.com`) + Meta Sharing Debugger + PostHog/Pixel + 10-point Dhaka 4G Facebook in-app browser smoke test.
  * **Verify:** Live `curl -I https://healthykhaibd.com` security headers check + live `curl` RLS proof + 10-point Dhaka 4G smoke checklist 100% green
  * **Complexity:** Small

---

## Milestone 6: Mobile-First PWA, Picture-First Khujo, Streaks & Kitchen Studio (`T-26`–`T-34`)

* \[x\] **T-26: PWA Foundation, Mobile Responsiveness Sweep & Third-Party Brand Scrub**

  * **Branch:** `feat/T-26-pwa-foundation`
  * **Files:** `scripts/generate-pwa-icons.mjs`, `public/icons/*`, `src/app/manifest.ts`, `public/sw.js`, `src/components/PwaRegister.tsx`, `src/app/offline/page.tsx`, `src/components/InstallAppCard.tsx`, `next.config.ts`, `src/app/layout.tsx`, `src/app/globals.css`
  * **Scope:** Generate 192/512/maskable/180 PWA icons, add Next App Router `manifest.ts`, hand-written `sw.js` (network-first navigations with `/offline` fallback, stale-while-revalidate static assets, never cache `/api/*`, `/admin*`, `/seller*`, `/wallet*`), production-only `PwaRegister`, `InstallAppCard`, CSP/header rules, 360/390 responsiveness sweep, and remove all third-party brand mentions from user-facing UI & metadata.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Playwright `390x844` / `1440x900`
  * **Complexity:** Medium

* \[ \] **T-27: App Shell Revamp — Custom Nav Glyphs, MobileAppBar, InsightTicker & RegisterSheet**

  * **Branch:** `feat/T-27-app-shell`
  * **Files:** `src/components/nav/NavGlyphs.tsx`, `src/components/BottomNav.tsx`, `src/components/TopNav.tsx`, `src/components/MobileAppBar.tsx`, `src/modules/auth/components/RegisterSheet.tsx`, `src/components/NotificationSheet.tsx`
  * **Scope:** Replace nav tabs with `Khujo`, `Diet Plan`, `Calorie`, `My Ojon`, `Join` (`Account` when signed in) with custom animated SVG glyphs, floating mobile app bar with area selector chip & daily InsightTicker, and clean Eater/Home Kitchen RegisterSheet (no public admin button).
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Playwright `390x844` / `1440x900`
  * **Complexity:** Medium

* \[ \] **T-28: Sonic Intro Onboarding & Picture-First Khujo Home Feed**

  * **Branch:** `feat/T-28-intro-and-khujo`
  * **Files:** `public/images/food/*`, `src/lib/sonic-logo.ts`, `src/modules/ojon-profile/components/WeightRuler.tsx`, `src/modules/ojon-profile/components/IntroExperience.tsx`, `src/modules/kitchens/service.ts`, `src/modules/kitchens/components/KhujoHome.tsx`, `src/app/page.tsx`
  * **Scope:** Generate 12 local Dhaka healthy meal images, build `listPublicDishFeed()` (zero contact leakage), add WebAudio pentatonic sonic logo on tap, build first-visit `IntroExperience` (skip on webdriver/bot, `?intro=1` force, no-flash guard), and replace home hero with picture-first `Dishes | Kitchens` Khujo feed + Calorie peek padding.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Playwright E2E + screenshots hand-back
  * **Complexity:** High

* \[ \] **T-29: Ask Ojon AI Prompt Discovery Bar & Route**

  * **Branch:** `feat/T-29-ask-ojon`
  * **Files:** `src/modules/ojon-profile/ask-service.ts`, `src/app/api/ojon/ask/route.ts`, `src/modules/ojon-profile/components/AskOjonBar.tsx`, `src/modules/ojon-profile/components/AskOjonSheet.tsx`, `src/lib/rate-limit.ts`
  * **Scope:** Deterministic natural-language Banglish/English food & dish intent parser + optional AI summary rewrite, rate-limited `POST /api/ojon/ask`, and prompt sheet mounted on Khujo and `/calories`.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Playwright
  * **Complexity:** Medium

* \[ \] **T-30: Daily/Weekly Streaks, Aura Points & Brutal Habit Nudges**

  * **Branch:** `feat/T-30-streaks-nudges`
  * **Files:** `src/modules/ojon-profile/streaks.ts`, `src/modules/ojon-profile/streak-store.ts`, `src/modules/calories/nudges.ts`, `src/components/NotificationSheet.tsx`, `src/components/MobileAppBar.tsx`
  * **Scope:** Add 5 habit streaks (`plate_drop`, `gym_receipt`, `protein_era`, `log_lock_in`, `scale_check`), aura points, local compressed thumbnail history, Gen-Z Banglish non-body-shaming brutal/helpful/hype nudges, and wire live counts into App Bar, BottomNav, NotificationSheet, and CalorieTracker.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Playwright
  * **Complexity:** Medium

* \[ \] **T-31: Ojon Profile Progressive Questions & Lifestyle Hub (`/ojon`)**

  * **Branch:** `feat/T-31-ojon-profile`
  * **Files:** `src/modules/ojon-profile/store.ts`, `src/modules/ojon-profile/calculations.ts`, `src/modules/ojon-profile/components/OjonProfilePageClient.tsx`, `src/app/ojon/page.tsx`
  * **Scope:** Extend local `OjonProfileState` with optional biometrics/food preferences + Mifflin-St Jeor calculation when provided, rebuild `/ojon` into a clean "my profile" list-row hub with single-question bottom sheets, completeness ring, weight journey SVG sparkline, streaks, wallet link, story card, install card, and sound toggle.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Playwright
  * **Complexity:** Medium

* \[ \] **T-32: Calorie Track Revamp — Meal Slots, Quick-Type Parser & Week Strip (`/calories`)**

  * **Branch:** `feat/T-32-calorie-track`
  * **Files:** `src/modules/calories/meal-parser.ts`, `src/modules/calories/components/CalorieTracker.tsx`
  * **Scope:** Redesign `/calories` with kcal-left ring + macro bars, 7-day Dhaka mini-ring strip, Breakfast/Lunch/Snacks/Dinner slots, 3-way meal add (natural-text Deshi meal parser, food lookup, Plate Drop snap), and water glasses tracker while preserving guest localStorage and signed-in sync.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Playwright
  * **Complexity:** Medium

* \[ \] **T-33: Admin Kitchen Studio (`/admin`) — Media Upload & Inline Menu Editor**

  * **Branch:** `feat/T-33-admin-kitchen-studio`
  * **Files:** `src/app/api/admin/media/route.ts`, `src/app/api/admin/kitchens/[id]/menu/route.ts`, `src/app/api/admin/kitchens/[id]/menu/[itemId]/route.ts`, `src/modules/admin/components/KitchenStudio.tsx`, `src/modules/admin/components/AdminDashboard.tsx`
  * **Scope:** Add admin-only `public-media` upload endpoint (magic bytes + EXIF guard), menu item CRUD routes with `admin_audit_logs` + ISR revalidation, hero image updates, and a mobile-usable Kitchen Studio tab inside `/admin`.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build` + Vitest RBAC/magic-byte tests
  * **Complexity:** Medium

* \[ \] **T-34: `MVP-UPDATE-1.md` Refresh, Launch Video Storyboard & Final QA**

  * **Branch:** `feat/T-34-docs-mvp-update`
  * **Files:** `docs/MVP-UPDATE-1.md`, `tests/e2e/pwa-and-shell.spec.ts`, `PROGRESS.md`, `TASKS.md`
  * **Scope:** Update `docs/MVP-UPDATE-1.md` (§6–§10) with complete feature inventory, route map, post-spec strategies, Phase 2 backlog, and 30s SaaS launch video storyboard; run full unit + E2E verification across `390x844` and `1440x900`.
  * **Verify:** `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`
  * **Complexity:** Small
