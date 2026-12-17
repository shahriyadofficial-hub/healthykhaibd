# HealthyKhai (by Ojon) — Production CI/CD & Deployment Runbook (`09-DEPLOYMENT-RUNBOOK.md`)

**Document ID:** `docs/09-DEPLOYMENT-RUNBOOK.md`\
**Version:** 1.1 (Free-Tier Production Launch Runbook for `healthykhaibd.com`)\
**Date:** December 17, 2026\
**Dependencies:** `docs/03-TRD.md`, `docs/04-DATABASE-RLS.md`, `docs/06-SECURITY-ANTIFRAUD.md`, `docs/08-QA-AND-BUGFIX-PLAYBOOK.md`

---

## 1. CI/CD Pipeline & Instant Rollback Architecture

Every component runs on **$0/month free tiers** (Vercel Hobby, GitHub Actions, Supabase Free Tier in Singapore `ap-southeast-1`, Upstash Free Redis, PostHog Free Tier, Google Gemini Flash Free Tier, and self-hosted/free n8n).

```mermaid
flowchart LR
    PR["Feature PR (feat/T-XX)"] --> CI["GitHub Actions ci.yml (Lint + Typecheck + Build + Mobile/Desktop Smoke)"]
    CI -->|"Green"| Prev["Vercel PR Preview URL (Test on Real Phone)"]
    Prev -->|"Merge to main"| Prod["Vercel Production (healthykhaibd.com)"]
    Prod -->|"Verify"| Live["PostHog + Meta Pixel + n8n 36h Webhook"]
    Prod -.->|"P0 Incident on Jan 1"| Roll["30-Second Vercel 1-Click Rollback"]
```

---

## 2. Copy-Paste GitHub Actions CI Gate (`.github/workflows/ci.yml`)

Save at `.github/workflows/ci.yml` and enable **Branch Protection** on `main` (require the `verify` job to pass before merging).

```yaml
name: HealthyKhai CI Gate

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    name: Lint, Typecheck, Build & E2E Smoke
    runs-on: ubuntu-latest
    timeout-minutes: 15

    env:
      # Non-secret CI placeholders so Next.js builds cleanly on PRs without exposing prod keys.
      NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000"
      NEXT_PUBLIC_SUPABASE_URL: "https://placeholder.supabase.co"
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "placeholder-anon-key"
      NEXT_PUBLIC_OFFICIAL_WHATSAPP: "+8801700000000"
      AUTH_MODE: "instant_soft_verify"
      SESSION_SECRET: "ci-only-dummy-secret-at-least-32-characters-long"
      WEBHOOK_SHARED_SECRET: "ci-only-webhook-secret"

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "npm"

      - name: Install dependencies cleanly
        run: npm ci

      - name: Run ESLint
        run: npm run lint

      - name: Run TypeScript strict check
        run: npm run typecheck

      - name: Run unit tests (BD phone normalizer & core utils)
        run: npm test -- --run

      - name: Build production Next.js bundle
        run: npm run build

      - name: Install Playwright Chromium & run mobile/desktop smoke checks
        run: |
          npx playwright install --with-deps chromium
          npx playwright test --grep-invert "authenticated|race"
```

---

## 3. Step-by-Step Supabase Production Push & Live RLS Proof

Create your Supabase Production project in **Singapore (`ap-southeast-1`)** for lowest round-trip latency to Dhaka 4G users.

### 3.1 Push Schema & Security Migrations

```bash
# 1. Authenticate & link your production Supabase project (Project Settings -> General)
npx supabase login
npx supabase link --project-ref <YOUR_PROD_PROJECT_REF>

# 2. Push 001_initial_schema.sql, 002_rls_and_atomic_rpcs.sql, 003_seed_dhaka_areas_and_sample_data.sql
npx supabase db push
```

*(Alternatively, if using Supabase MCP inside Antigravity, apply each migration sequentially and run `list_tables` to confirm all 19 tables and triggers exist.)*

### 3.2 Configure Storage Buckets (Supabase Dashboard -> Storage)

1. **`public-media`:** Toggle **Public bucket = ON**, max file size `3MB`, allowed MIME types: `image/jpeg, image/png, image/webp` (used for kitchen hero images and approved meal photos).
2. **`private-uploads`:** Toggle **Public bucket = OFF** (strictly private for buyer bKash/Nagad receipt proofs and uploaded diet chart PDFs/images; served exclusively via `60-second` server-side signed URLs).

### 3.3 Clean Sample Seed Data & Promote Founder Admin

Run in **Supabase SQL Editor** right before soft launch (replacing `[OFFICIAL_WHATSAPP_NUMBER_TBD]` with your real admin `+8801...` number):

```sql
-- 1. Remove the sample dev Mirpur kitchen before real Dhaka buyers arrive
DELETE FROM public.kitchens WHERE slug = 'sample-fit-tiffin-mirpur';

-- 2. Register and promote your founder WhatsApp account to admin
INSERT INTO public.users (whatsapp_number, display_name, role)
VALUES ('+8801XXXXXXXXX', 'Founder Admin', 'admin')
ON CONFLICT (whatsapp_number) DO UPDATE SET role = 'admin';
```

### 3.4 Mandatory Live Production RLS Proof (`curl` Verification)

Run every command below against production using your **public `anon` key**. If ANY command leaks a row or allows a write, **STOP deployment immediately** and audit `002_rls_and_atomic_rpcs.sql`.

```bash
# 1. Locked contact vaults MUST return [] (zero rows exposed to anon!)
curl -s "https://<YOUR_PROD_REF>.supabase.co/rest/v1/kitchen_contacts?select=*" \
  -H "apikey: <YOUR_PROD_ANON_KEY>" \
  -H "Authorization: Bearer <YOUR_PROD_ANON_KEY>"

curl -s "https://<YOUR_PROD_REF>.supabase.co/rest/v1/coach_contacts?select=*" \
  -H "apikey: <YOUR_PROD_ANON_KEY>" \
  -H "Authorization: Bearer <YOUR_PROD_ANON_KEY>"

curl -s "https://<YOUR_PROD_REF>.supabase.co/rest/v1/whatsapp_verifications?select=*" \
  -H "apikey: <YOUR_PROD_ANON_KEY>" \
  -H "Authorization: Bearer <YOUR_PROD_ANON_KEY>"

# 2. Clients MUST receive 401/403 when trying to insert positive wallet credits
curl -i -X POST "https://<YOUR_PROD_REF>.supabase.co/rest/v1/wallet_ledger" \
  -H "apikey: <YOUR_PROD_ANON_KEY>" \
  -H "Authorization: Bearer <YOUR_PROD_ANON_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"amount_bdt": 500, "entry_type": "review_reward", "status": "available"}'

# 3. Privileged RPCs MUST reject direct anon invocation (401/403 permission denied)
curl -i -X POST "https://<YOUR_PROD_REF>.supabase.co/rest/v1/rpc/request_wallet_redemption" \
  -H "apikey: <YOUR_PROD_ANON_KEY>" \
  -H "Authorization: Bearer <YOUR_PROD_ANON_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"p_user_id": "00000000-0000-0000-0000-000000000000", "p_entry_type": "withdrawal_request", "p_amount_bdt": 100}'
```

---

## 4. Vercel Production Setup & `healthykhaibd.com` DNS

### 4.1 Environment Variables Matrix (Vercel Dashboard -> Settings -> Environment Variables)

Matches `.env.example` in `docs/06-SECURITY-ANTIFRAUD.md` (§5.2) exactly:

| Variable | Environments | Exposure | How to Generate / Source |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | Production (`https://healthykhaibd.com`) | Client + Server | Canonical production origin (no trailing slash) |
| `NEXT_PUBLIC_OFFICIAL_WHATSAPP` | All | Client + Server | HealthyKhai WhatsApp Business number (`+8801...`) |
| `AUTH_MODE` | Production | **Server-Only** | Start with `instant_soft_verify`; switch to `whatsapp_inbound` once Meta webhook is live |
| `SESSION_SECRET` | All | **Server-Only** | Run `openssl rand -base64 32` |
| `WEBHOOK_SHARED_SECRET` | All | **Server-Only** | Run `openssl rand -hex 32` (match `X-HK-Webhook-Secret` header in n8n) |
| `NEXT_PUBLIC_SUPABASE_URL` | All | Client + Server | Supabase -> Settings -> API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | All | Client + Server | Supabase -> Settings -> API (`anon public`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Production / Preview | **Server-Only** | Supabase -> Settings -> API (**NEVER** prefix with `NEXT_PUBLIC_`) |
| `UPSTASH_REDIS_REST_URL` & `_TOKEN` | All | **Server-Only** | Upstash Console -> Free Redis DB (**Singapore** region) |
| `GEMINI_API_KEY` | Production | **Server-Only** | Google AI Studio (free tier; `/diet` falls back cleanly to local blueprint if blank) |
| `N8N_FOLLOWUP_WEBHOOK_URL` | Production | **Server-Only** | Production Webhook URL from n8n Workflow 1 (`/webhook/hk-lead-reveal`) |
| `NEXT_PUBLIC_POSTHOG_KEY` & `_HOST` | Production | Client | PostHog Project Settings (`https://us.i.posthog.com`) |
| `NEXT_PUBLIC_META_PIXEL_ID` | Production | Client | Meta Events Manager (powers Co-Op Cluster Ads `Lead` optimization) |

*(Note on Images: `next/image` + Supabase `public-media` works out-of-the-box at zero cost. Add Cloudinary credentials only if you later offload image transforms.)*

### 4.2 Custom Domain DNS Records (`healthykhaibd.com`)

Add these records in your domain registrar's DNS panel, then verify inside **Vercel -> Settings -> Domains**:

| Type | Host / Name | Value / Target | Purpose |
| :--- | :--- | :--- | :--- |
| `A` | `@` | `76.76.21.21` | Points root domain `healthykhaibd.com` to Vercel Edge |
| `CNAME` | `www` | `cname.vercel-dns.com` | Redirects `www.healthykhaibd.com` cleanly to apex domain |
| `TXT` | `@` | `facebook-domain-verification=<META_TOKEN>` | Verifies domain ownership in Meta Business Manager for `Lead` Pixel events |

### 4.3 Security Headers & Open Graph Card Verification

1. **HTTP Security Headers (`curl -I https://healthykhaibd.com`):** Confirm response includes `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`.
2. **Meta Sharing Debugger (`developers.facebook.com/tools/debug/`):** Paste `https://healthykhaibd.com`, `/dhaka/mirpur-10`, and 2 live `/kitchen/<slug>` URLs -> click **Scrape Again** -> confirm the `1200x630` card displays Kitchen Name, Area, Demo Price, and Star Rating cleanly.

---

## 5. PostHog Funnel, Meta Pixel & n8n Import Guide

### 5.1 PostHog Funnel & Meta Pixel Mapping

1. **PostHog 4-Step Conversion Funnel:** Create a Funnel using exact event names from `docs/02-PRD.md` (§4):
   * `ojon_dial_interacted` -> `kitchen_detail_viewed` -> `whatsapp_reveal_completed` -> `review_submitted`
   * Breakdown by `area_slug` and `utm_source` to spot which Dhaka clusters and Co-Op ads convert best.
2. **Meta Pixel Event Verification:**
   * Open **Meta Pixel Helper** (or Meta Events Manager -> Test Events) on a staging/live URL.
   * Confirm `PageView` fires on load, `ViewContent` fires on `/kitchen/[slug]`, and `Lead` fires strictly on `whatsapp_reveal_completed` (`content_name: kitchen.name`, `content_category: area_slug`).

### 5.2 Importing & Testing the n8n Automation Workflows

1. **Set Global Timezone:** In n8n Settings (or docker env `GENERIC_TIMEZONE=Asia/Dhaka`), set timezone to **`Asia/Dhaka`** so Sunday 11:00 AM and Daily 10:00 AM cron triggers fire on Dhaka local time.
2. **Create n8n Credentials:**
   * **Header Auth Credential (`HK Webhook Auth`):** Header Name = `X-HK-Webhook-Secret`, Value = exact `WEBHOOK_SHARED_SECRET` from Vercel.
   * **Supabase HTTP Header Credential:** `apikey` + `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>` (used by Workflow 1 & Workflow 2).
   * **Messaging Credential:** WhatsApp Cloud API token (or Founder Telegram Bot token for Phase 1 semi-automated forwarding).
3. **Import Workflow JSONs:** Import these 3 files from `automation/` (`T-24`):
   * `automation/n8n-36h-review-knock.json` (copy its Production Webhook URL into Vercel `N8N_FOLLOWUP_WEBHOOK_URL`).
   * `automation/n8n-weekly-kitchen-report.json` (verify Sunday 11:00 AM schedule).
   * `automation/n8n-daily-reels-assistant.json` (connect your 30-Day Reels Google Sheet + free `GEMINI_API_KEY`).
4. **End-to-End 1-Minute Staging Test:**
   * Temporarily change Workflow 1's `Wait` node from `36 hours` to `1 minute`.
   * Trigger one real WhatsApp reveal on your phone -> confirm n8n execution receives `{ revealId, userName, whatsappNumber, kitchenName, kitchenSlug, demoCode }` -> confirm callback hits `POST https://healthykhaibd.com/api/webhooks/n8n/followup` and stamps `lead_reveals.followup_sent_at` in Supabase.
   * **Immediately restore the `Wait` node to `36 hours` and click Save + Activate.**

---

## 6. Launch-Day Incident & 1-Click Rollback Playbook (Jan 1 Safety Net)

| Incident Scenario | Fastest Mitigation (`< 60 Seconds`) |
| :--- | :--- |
| **Broken Deploy / Client Crash** | Open Vercel Dashboard -> **Deployments** -> `...` on previous green build -> **Instant Rollback** (or run `npx vercel rollback`). Traffic recovers in `< 30 seconds`. |
| **Bad SQL Migration / Schema Issue** | Phase 1 uses additive migrations; never run destructive `DROP` statements in live ops. Roll back app deployment first, then apply a forward-fix SQL patch via `supabase db push`. |
| **WhatsApp Inbound Webhook Outage** | In Vercel Env Vars, set `AUTH_MODE="instant_soft_verify"` and click **Redeploy**—buyers keep unlocking kitchens smoothly with rate-limit + honeypot protection. |
| **Rogue Kitchen Hygiene Complaints** | Open `/admin` -> toggle `is_active = false` on that kitchen -> immediately removes it from `/` and blocks new reveals (calls `revalidateTag('kitchens')`) while preserving historical ledger rows. |
| **Suspected Review / Wallet Farming** | Leave pending reviews unapproved in `/admin` (zero `৳` becomes withdrawable until manual approval) and check the `Multi-Account Payout Warning` flag before any bKash payout. |

### Final 10-Point Dhaka 4G Phone Smoke Test (Run Before Soft Launch)

* \[ \] Open `https://healthykhaibd.com` inside the **Facebook Android/iOS in-app browser** (paste link in a private FB post or Messenger chat and tap it).
* \[ \] Drag *"Apnar ojon koto?"* slider -> confirm smooth 60fps feedback, zero horizontal scroll, and crisp `Hind Siliguri` Bangla text.
* \[ \] Filter your Dhaka area -> open a live tasted kitchen -> inspect page source / DevTools Network -> confirm zero `kitchen_contacts` phone leak.
* \[ \] Complete WhatsApp Reveal -> confirm BOTH `Open WhatsApp` AND `Copy Phone + Copy Demo Message` work cleanly inside Facebook's in-app browser.
* \[ \] Confirm `lead_reveals` row appeared in Supabase AND n8n webhook fired.
* \[ \] Submit a real test meal photo over 4G mobile data -> confirm client compression succeeds `< 5s` -> confirm `+৳10 (Pending)` appears in `/wallet`.
* \[ \] Approve test review in `/admin` -> confirm `kitchens.avg_rating` updates via trigger AND `/wallet` flips to `+৳10 (Available)`.
* \[ \] Test `/diet` (Upload + Build Free Plan + Copy Master AI Prompt + Coaches), `/calories` (Singara log), and `/ojon` (9:16 Story Card PNG download with zero PII).
* \[ \] Verify PostHog Live Events & Meta Pixel Helper show `PageView`, `ViewContent`, and `Lead` firing cleanly.
* \[ \] Verify `curl -I https://healthykhaibd.com` returns `Strict-Transport-Security`, `Content-Security-Policy`, and `X-Frame-Options: DENY`.
