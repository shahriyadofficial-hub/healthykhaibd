# HealthyKhai (by Ojon) — MVP Scope, 15-Day Sprint Plan & Founder Prerequisites

**Document ID:** `docs/05-MVP-SPRINT.md` (Workspace: `context/05-mvp-sprint.md`)\
**Version:** 1.0 (15-Day Launch Sprint: December 17, 2026 -> January 1, 2027)\
**Dependencies:** `docs/01-BRANDING-DESIGN.md`, `docs/02-PRD.md`, `docs/03-TRD.md`, `docs/04-DATABASE-RLS.md`

---

## 1. Strict MoSCoW Scope Cut (Jan 1, 2027 Launch Gate)

To ship a high-trust, bug-free marketplace on **January 1, 2027** with zero scope creep, every feature is locked into one of four buckets:

| Priority | Feature / Module | Included Tasks | Why This Cut Holds |
| :--- | :--- | :--- | :--- |
| **MUST-HAVE** *(Launch Blockers)* | **Foundation & Apple-Grade Mobile Shell** | `T-01`, `T-02`, `T-04` | Warm alabaster `#FAF9F6` tokens, `Hind Siliguri` Bangla font, `<LazyMotion>`, bottom iOS tab bar (`44px+` touch targets), canonical `+8801` normalizer, Upstash rate limiter. |
| **MUST-HAVE** | **Hardened Schema, RLS & Dual-Mode WhatsApp Auth** | `T-03`, `T-05` | Locked `kitchen_contacts` / `coach_contacts`, immutable `wallet_ledger`, `hk_session` `HttpOnly` JWT, `AUTH_MODE` (`whatsapp_inbound` + `instant_soft_verify` fallback). |
| **MUST-HAVE** | **"Apnar Ojon Koto?" Hero, Directory, Area SEO & Reveal Gate** | `T-06`, `T-07`, `T-08`, `T-09`, `T-10` | Zero-login discovery (`/` + `/dhaka/[area]` + `/kitchen/[slug]` + dynamic OG cards), empty-area demand voting, Direct Kitchen Order disclaimers, and `lead_reveals` + FB in-app `Copy` fallback. |
| **MUST-HAVE** | **Anti-Fraud Photo Reviews, HealthyWallet & Ops** | `T-11`, `T-12`, `T-13`, `T-14`, `T-15` | Magic-byte + EXIF strip + SHA-256 dedupe, `1/kitchen/7d` & `3/week` reward caps, `/review/[kitchenSlug]`, `FOR UPDATE` + advisory-locked `৳20` vouchers & `৳100` bKash/Nagad queue, `/list-your-kitchen`, `/admin`. |
| **MUST-HAVE** | **3-Mode Diet Tab, Deshi Calories & Ojon Story Card** | `T-16`, `T-17`, `T-18`, `T-19`, `T-20` | Private diet chart upload, zero-cost Deshi blueprint + copyable AI prompt (+ rate-limited Gemini Flash), Coach directory (`lead_reveals`), 80+ Deshi food calorie rings, shareable `9:16` Ojon Story PNG (zero PII). |
| **MUST-HAVE** | **Playwright E2E, Security Headers, CI & Prod Cutover** | `T-22`, `T-23`, `T-24` (36h n8n knock), `T-25` | Zero pre-reveal phone leaks, duplicate photo `409`, concurrent withdrawal `200+409`, CSP/HSTS headers, GitHub Actions CI, live Supabase RLS `curl` proof & `healthykhaibd.com` smoke test. |
| **SHOULD-HAVE** *(Ship Days 13–14 if Must-Haves Green; else Jan 2–7)* | **Co-Op Ad Transparency Page & Calorie Cloud Sync** | `T-21`, `calorie_logs` DB sync in `T-19`, Sunday n8n kitchen lead summary | Kitchens still get weekly WhatsApp lead reports via `/admin` CSV/copy on Day 1; `/calories` works cleanly via `localStorage` even if DB sync lands in Week 1. |
| **COULD-HAVE** *(Switch On Post-Meta Review)* | **Live Inbound WhatsApp Nonce Auth** | Flip `AUTH_MODE=whatsapp_inbound` | Day-1 launch uses `instant_soft_verify` safely behind rate limits + honeypot while Meta Cloud API business verification completes. |
| **WON'T-HAVE IN MVP** *(Strictly Deferred to Phase 2–3: `T-26..T-40`)* | **Checkout/Escrow, Automated bKash API, Self-Serve Partner Portal, Fitness Roadmaps, Gym QRs, Gear Store** | `docs/10-POST-MVP-ROADMAP.md` | Violates Phase 1 zero-delivery/zero-escrow constraint or dilutes launch velocity. Stubbed cleanly in `src/modules/_future_stubs/` and `004_phase2_phase3_expansion.sql`. |

---

## 2. Critical Path & 15-Day Milestone Schedule (Dec 17 -> Jan 1)

```mermaid
flowchart LR
    M1["Days 1-3: M1 Foundation & Security<br/>T-01 -> T-03 -> T-04 -> T-05 (parallel T-02)"]
    M2["Days 4-6: M2 Discovery & Reveal Gate<br/>T-06 -> T-07 -> T-08 -> T-09 -> T-10"]
    M3["Days 7-9: M3 Reviews, Wallet & Admin<br/>T-11 -> T-12 -> T-13 -> T-15 (parallel T-14)"]
    M4["Days 10-12: M4 Diet, Calories & Ojon Card<br/>T-16 -> T-17 -> T-18 -> T-19 -> T-20"]
    M5["Days 13-15: M5 QA, CI, n8n & Launch<br/>T-21 -> T-22 -> T-23 -> T-24 -> T-25"]

    M1 --> M2 --> M3 --> M4 --> M5
```

### Dependency & Session Pacing Rules

| Milestone | Days | Critical Path Chain | Independent / Parallel Tasks | Exit Gate |
| :--- | :--- | :--- | :--- | :--- |
| **M1: Foundation & DB** | Dec 17–19 (Days 1–3) | `T-01` -> `T-03` -> `T-04` -> `T-05` | `T-02` (UI Primitives) runs anytime after `T-01` | `kitchen_contacts` returns `0` rows to `anon`; `hk_session` cookie issues cleanly |
| **M2: Discovery & Reveal** | Dec 20–22 (Days 4–6) | `T-06` -> `T-07` -> `T-09` -> `T-10` | `T-08` (`/dhaka/[area]`) after `T-07` | Zero phone leak in raw SSR HTML; reveal logs `lead_reveals` + `demo_code` |
| **M3: Reviews & Wallet** | Dec 23–25 (Days 7–9) | `T-11` -> `T-12` -> `T-13` -> `T-15` | `T-14` (`/list-your-kitchen`) anytime after `T-05` | Duplicate photo returns `409`; double-tap `৳100` returns `200 + 409`; `/admin` gated |
| **M4: Diet & Ojon Viral** | Dec 26–28 (Days 10–12) | `T-16` -> `T-17` -> `T-18` | `T-19` (`/calories`) & `T-20` (`/ojon`) after `T-02` | Local Deshi blueprint works offline/zero-API; `9:16` PNG has zero PII |
| **M5: QA & Prod Launch** | Dec 29–31 (Days 13–15) | `T-22` -> `T-23` -> `T-24` -> `T-25` | `T-21` (`/partners/ads`) before `T-22` | `npx playwright test` 100% green; live prod RLS `curl` pass; Jan 1 launch ready |

---

## 3. Manual Founder Prerequisites (Non-Code Blockers)

Run these operational steps **in parallel** with Milestone 1–4 coding so `T-25` (Day 15 cutover) has real Dhaka data and live keys ready:

1. **Brand & Placeholder Confirmation (Days 1–5 — resolves `docs/01-BRANDING-DESIGN.md` §1.3):**
   * `[LOGO_SVG_TBD]`: Finalize HealthyKhai botanical-bowl SVG wordmark + Ojon secondary emblem.
   * `[OFFICIAL_WHATSAPP_NUMBER_TBD]`: Provision a dedicated Bangladeshi SIM + WhatsApp Business account for verification & 36h knocks.
   * `[OFFICIAL_FB_PAGE_URL_TBD]`: Lock the Official Page URL, *"Healthy Meals Dhaka"* Group URL, and Meme Group URL.
   * `[COOP_AD_PRICE_TBD]` & `[DEMO_DISCOUNT_STANDARD_TBD]`: Confirm weekly kitchen Co-Op Ad contribution (working baseline: `৳1,000/week`) and minimum first-time demo box discount (e.g., `৳20–৳30` off).
2. **Kitchen Tasting & Onboarding (Days 1–12 — required before `T-25`):**
   * Sample-taste **10–15 Dhaka homemade kitchens** across the 5 launch clusters (`cluster_dhanmondi`, `cluster_mirpur`, `cluster_gulshan`, `cluster_uttara`, `cluster_central`).
   * Collect: real meal photos (shot in daylight), Demo/Daily/Weekly/Monthly menus with prices + estimated kcal/protein, coverage `area_slugs`, WhatsApp numbers, and **signed 1-Page Kitchen Responsibility Acknowledgments** (`agreement_signed_at`).
3. **Free-Tier Cloud & Analytics Accounts (Days 2–10 — required for `T-03`, `T-23`, `T-25`):**
   * **Supabase:** Create project in **Singapore (`ap-southeast-1`)**; save Project URL, `anon` key, and `service_role` key; configure `public-media` (public) and `private-uploads` (private) buckets.
   * **Upstash Redis:** Create free Redis DB in Singapore (`UPSTASH_REDIS_REST_URL` & `_TOKEN`).
   * **Vercel + Domain:** Connect GitHub repo to Vercel Hobby; point `healthykhaibd.com` `A` (`76.76.21.21`) and `www` `CNAME` (`cname.vercel-dns.com`) records (`docs/09-DEPLOYMENT-RUNBOOK.md`).
   * **PostHog, Meta Pixel & Gemini:** Grab `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_META_PIXEL_ID` (+ Meta domain verification `TXT` record), and free `GEMINI_API_KEY` from Google AI Studio.
   * **n8n Instance:** Import `automation/n8n-36h-review-knock.json` and set matching `WEBHOOK_SHARED_SECRET` (`X-HK-Webhook-Secret`).
4. **Founder Admin Promotion & Sample Cleanup (`T-25`, Dec 31):**
   * Delete `[SAMPLE] Fit Tiffin Mirpur` (`sample-fit-tiffin-mirpur`) and `[SAMPLE] Coach Arafat` from production DB.
   * Insert real tasted kitchens + promote founder's personal WhatsApp row in `public.users` to `role = 'admin'`.
