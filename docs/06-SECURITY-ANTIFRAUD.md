# HealthyKhai (by Ojon) — Security, Privacy & Anti-Fraud Specification

**Document ID:** `docs/06-SECURITY-ANTIFRAUD.md` (Workspace: `context/06-security-antifraud.md`)\
**Version:** 1.1 (Production Hardening & Marketplace Fraud Controls)\
**Date:** December 17, 2026\
**Dependencies:** `docs/02-PRD.md`, `docs/03-TRD.md`, `docs/04-DATABASE-RLS.md`

---

## 1. Marketplace Threat Model & Defense Layers

For a free-tier Bangladeshi consumer marketplace with masked vendor contacts and real BDT (`৳10 -> ৳100`) rewards, **five specific abuse vectors** matter most on Day 1.

```mermaid
flowchart TB
    subgraph Threats["Top 5 Day-1 Attack Vectors"]
        T1["1. Competitor Scraping Kitchen WhatsApp Numbers"]
        T2["2. Fake Accounts Farming ৳10 Reviews -> ৳100 bKash"]
        T3["3. Rapid Double-Tap Withdrawal Race Condition"]
        T4["4. Exposure of Private Receipts / Diet PDFs / Home GPS EXIF"]
        T5["5. Forged Webhooks or Privilege Escalation to /admin"]
    end

    subgraph Defenses["Enforced Defense-in-Depth Controls"]
        D1["Split kitchen_contacts + Zero Client RLS + REVOKE ALL + reveal_contact_and_log RPC + Rate Limit"]
        D2["Magic-Byte Check + SHA-256 Dedupe + Advisory-Locked 7d Cap + Self-Review Block + Shared bKash Flag"]
        D3["Immutable wallet_ledger + pg_advisory_xact_lock + SELECT FOR UPDATE + Negative Debit RPC"]
        D4["Canvas EXIF Strip + Server APP1 Guard + Private Bucket + 60s Signed URLs Only"]
        D5["HttpOnly Signed JWT + timingSafeEqual Webhook Secret + DB Role Re-Check + admin_audit_logs"]
    end

    T1 --> D1
    T2 --> D2
    T3 --> D3
    T4 --> D4
    T5 --> D5
```

---

## 2. Contact Scraping & SSR/RSC Data Leak Defense

### 2.1 Zero-Leak Server DTO Boundary

Next.js App Router serializes Server Component props into the HTML flight stream. To guarantee kitchen and coach WhatsApp numbers never leak before the reveal gate:

1. **Database Split & Privilege Revocation:** `kitchen_contacts` and `coach_contacts` live in separate 1:1 tables with **zero** RLS `SELECT` policies AND explicit `REVOKE ALL` from `anon` and `authenticated` (`docs/04-DATABASE-RLS.md`). Contacts are fetched exclusively inside the `reveal_contact_and_log` `SECURITY DEFINER` RPC (with `SET search_path = ''`) invoked by server `service_role` after recording `lead_reveals`.
2. **Strict Public DTO Projection:** Public queries in `src/modules/kitchens/service.ts` must explicitly list columns (`id, slug, name, tagline, hero_image_url, area_slugs, min_meal_price, demo_price, ...`)—**never** `SELECT *` on joined tables.
3. **Automated Negative Playwright Check:** `tests/e2e/discovery-and-reveal.spec.ts` asserts that `page.content()` and intercepted `/kitchen/[slug]` JSON responses contain **zero** occurrences of `+8801` or seeded kitchen contact numbers prior to clicking Reveal.

### 2.2 Rate Limiting & Anti-Bot Matrix (Upstash Redis Free Tier)

| Endpoint / Action | Sliding Window Limit | Key Dimension | Abuse Prevented |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/whatsapp/init` | `5 req / 10 min` | Client IP hash | Automated phone enumeration & nonce flooding |
| `POST /api/kitchens/[id]/reveal` | `10 req / hour` AND `25 req / day` | `user_id` + IP hash | Bulk harvesting of Dhaka home kitchen WhatsApp directory |
| `POST /api/reviews` | `5 req / hour` | `user_id` | Storage/moderation queue spamming |
| `POST /api/diet/upload` | `5 req / hour` | `user_id` | Private storage bucket flooding |
| `POST /api/wallet/redeem` | `3 req / day` | `user_id` | Payout spam & brute-force voucher probing |
| `POST /api/diet/generate` (`mode='gemini'`) | `1 req / 7 days` | `user_id` | Draining free Gemini Flash API quota |
| `POST /api/kitchens/apply` & `/api/areas/vote` | `3–5 req / hour` | Client IP hash | Junk kitchen & fake area-vote flooding |

* **Hidden Honeypot Field:** All public forms (`whatsapp/init`, `kitchens/apply`, `areas/vote`) include a visually hidden `company_website` field (`tabIndex={-1}`, `aria-hidden="true"`). Any non-empty submission silently returns `200 OK` without touching the database.

---

## 3. Verified Review & ৳10 HealthyWallet Anti-Fraud Engine

Cash rewards in Bangladesh attract organized referral/SIM-card farming almost immediately if left open. Enforce all **six** anti-fraud controls together:

### 3.1 Upload Validation, Magic Bytes & EXIF Privacy Stripping

* **Never trust `file.type` or filename extensions.** Inspect the raw header bytes of the uploaded `ArrayBuffer` server-side:
  * JPEG: bytes `0..2 === FF D8 FF`
  * PNG: bytes `0..7 === 89 50 4E 47 0D 0A 1A 0A`
  * WebP: bytes `0..3 === 52 49 46 46` (`RIFF`) AND bytes `8..11 === 57 45 42 50` (`WEBP`)
  * Diet Chart PDF (`/api/diet/upload` only): bytes `0..3 === 25 50 44 46` (`%PDF`)
* **Size Caps:** `<= 3MB` for meal/receipt photos; `<= 5MB` for uploaded diet charts.
* **EXIF Stripping (Buyer Home Privacy):** Client-side Canvas re-encoding (`src/lib/image-compress.ts`) strips GPS coordinates and device metadata before transmission. As server-side defense-in-depth, reject or strip JPEG `APP1` (`FF E1`) EXIF segments before writing to `public-media` so home/hostel GPS coordinates can never be published.

### 3.2 Multi-Account & Collusion Protections

1. **Exact Image Deduplication (`photo_sha256`):** Compute SHA-256 of the validated image bytes server-side before storage. The `UNIQUE` constraint on `reviews.photo_sha256` inside `submit_review_with_reward` returns `HTTP 409 DUPLICATE_PHOTO` if any account re-uploads an existing meal photo.
2. **Atomic Velocity Caps (DB Enforced):** `submit_review_with_reward` acquires `pg_advisory_xact_lock(hashtext('review:' || user_id))` and invokes `check_review_reward_eligibility`, strictly enforcing max **1 rewarded review per `(user_id, kitchen_id)` per 7 days** and max **3 rewarded reviews total per user per 7 days**.
3. **Self-Review Block:** `submit_review_with_reward` verifies `kitchen_contacts.whatsapp_number !== user.whatsapp_number` (returning `403 SELF_REVIEW_FORBIDDEN`) so a kitchen owner cannot farm rewards or inflate ratings on their own listing.
4. **Shared bKash/Nagad Payout Number Fraud Flag:** A classic Bangladesh multi-SIM scam uses 5 different WhatsApp numbers to earn ৳100 and cash out to **one** bKash wallet. Before approving any `withdrawal_request`, `/admin` queries `wallet_ledger` (indexed via `idx_wallet_payout_number`) for `COUNT(DISTINCT user_id) WHERE payout_number = X`. If `> 1` distinct account shares the same `payout_number`, the admin UI flags the payout in red (**"Multi-Account Payout Warning"**) for manual verification before sending money.
5. **Double-Spend Proof Ledger:** `request_wallet_redemption` acquires `pg_advisory_xact_lock(hashtext('wallet:' || user_id))` AND `SELECT 1 FROM public.users WHERE id = user_id FOR UPDATE`, then inserts a negative debit entry immediately inside the same PostgreSQL transaction—making concurrent double-tap exploits mathematically impossible. The `trg_wallet_ledger_immutable` trigger blocks `DELETE` and financial-column `UPDATE`s.
6. **Voucher-First Cashflow Cushion:** Default the Wallet UI to highlight instant `৳20–৳50` kitchen-funded discount vouchers (৳0 cash burn to HealthyKhai), keeping `৳100` bKash payouts strictly behind 10 verified, admin-approved meal reviews.

---

## 4. Privacy, Session Security & Admin Hardening

### 4.1 Minimal PII & Private Storage Policy

* **Data Minimization:** Never collect National ID (NID), home street addresses, passwords, or bKash PINs. Store only Display Name, canonical `+8801` WhatsApp number, neighborhood slug (`mirpur-10`), and optional self-entered fitness targets.
* **Private Bucket Discipline (`private-uploads`):** Buyer bKash/Nagad receipts and uploaded personal diet PDFs are stored strictly in the private Supabase bucket (`public = false`). Never pass permanent public URLs—generate `60-second` signed URLs server-side only after verifying `session.userId === ownerId || session.role === 'admin'`.

### 4.2 Session Cookie, Constant-Time Webhooks & Admin Audit Trail

* **Signed Session Cookie (`hk_session`):** Signed with HS256 JWT (`SESSION_SECRET` >= 32 random bytes), `HttpOnly: true`, `Secure: true` (in production), `SameSite: "lax"`, `Path: "/"`, `Max-Age: 2592000` (30 days). Never store auth tokens in `localStorage`.
* **Constant-Time Webhook Verification:** Endpoints called by n8n or Meta Cloud API (`/api/webhooks/whatsapp-verify`, `/api/webhooks/n8n/followup`) must verify `X-HK-Webhook-Secret` using byte-length-checked `crypto.timingSafeEqual` (preventing `RangeError` on mismatched lengths and timing attacks):

```ts
import { timingSafeEqual } from "node:crypto";

/**
 * Compares webhook secrets in constant time after guarding against unequal buffer
 * lengths (Node's timingSafeEqual throws RangeError when byte lengths differ).
 */
export function verifyWebhookSecret(providedHeader: string | null, expectedSecret: string): boolean {
  if (!providedHeader || !expectedSecret) return false;
  const providedBuf = Buffer.from(providedHeader, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}
```

* **Server-Side Admin Role Verification & Audit Trail:** Every `/api/admin/*` route must re-query `users.role === 'admin'` from the database (never trust a stale JWT claim alone) and record every approval, rejection, kitchen delisting, ad pool publish, and bKash payout into `public.admin_audit_logs`.

---

## 5. Production Security Headers (`next.config.ts`) & `.env.example`

### 5.1 Copy-Paste Security Headers & Image Config for `next.config.ts`

```ts
import type { NextConfig } from "next";

// Tuned CSP allowing Supabase, Cloudinary, PostHog, and Meta Pixel while blocking inline script injection.
const ContentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://us-assets.i.posthog.com https://connect.facebook.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://res.cloudinary.com https://www.facebook.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co https://us.i.posthog.com https://us-assets.i.posthog.com https://www.facebook.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: ContentSecurityPolicy },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
```

### 5.2 Copy-Paste `.env.example` (Zero Real Secrets Committed)

```bash
# --- App & Branding ---
NEXT_PUBLIC_SITE_URL="https://healthykhaibd.com"
NEXT_PUBLIC_OFFICIAL_WHATSAPP="[OFFICIAL_WHATSAPP_NUMBER_TBD]"

# --- Auth & Session (Generate with: openssl rand -base64 32) ---
AUTH_MODE="instant_soft_verify" # Switch to "whatsapp_inbound" once Meta webhook is live
SESSION_SECRET=""
WEBHOOK_SHARED_SECRET=""

# --- Supabase (Free Tier) ---
NEXT_PUBLIC_SUPABASE_URL=""
NEXT_PUBLIC_SUPABASE_ANON_KEY=""
SUPABASE_SERVICE_ROLE_KEY="" # SERVER-ONLY: Never prefix with NEXT_PUBLIC_

# --- Upstash Redis Rate Limiter (Free Tier) ---
UPSTASH_REDIS_REST_URL=""
UPSTASH_REDIS_REST_TOKEN=""

# --- Optional Integrations ---
GEMINI_API_KEY=""                    # Free tier Gemini Flash (graceful local fallback if unset)
N8N_FOLLOWUP_WEBHOOK_URL=""          # Triggers 36h post-reveal WhatsApp review knock
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME="" # Optional if offloading image resizing to Cloudinary
NEXT_PUBLIC_POSTHOG_KEY=""
NEXT_PUBLIC_POSTHOG_HOST="https://us.i.posthog.com"
NEXT_PUBLIC_META_PIXEL_ID=""
```

---

## 6. Pre-Production Security Launch Checklist (Must Be 100% Green)

* \[ \] **RLS Audit:** Executed unauthenticated `anon` query against `kitchen_contacts`, `coach_contacts`, `whatsapp_verifications`, `admin_audit_logs`, and `wallet_ledger` -> confirmed **0 rows returned** (or `401/403` permission denied) and **INSERT/UPDATE/DELETE denied**.
* \[ \] **RSC Leak Audit:** Inspected raw `curl https://healthykhaibd.com/kitchen/<slug>` HTML -> confirmed zero raw WhatsApp numbers exist in source.
* \[ \] **Double-Spend Test:** Fired 2 simultaneous `POST /api/wallet/redeem` requests for `৳100` against a `৳100` test balance -> confirmed 1 succeeded (`200`) and 1 returned `409 INSUFFICIENT_BALANCE`.
* \[ \] **Duplicate Photo Test:** Submitted the same meal image from 2 test accounts -> confirmed second submission rejected with `409 DUPLICATE_PHOTO`.
* \[ \] **Secret Hygiene:** Ran `git log -p | grep -i "service_role"` -> zero matches; `.env.local` listed in `.gitignore`.
* \[ \] **Dependency Check:** Ran `npm audit --omit=dev` -> zero critical/high unpatched runtime vulnerabilities.
* \[ \] **Operational Boundary Visible:** Confirmed Direct Kitchen Order disclaimer appears on every kitchen detail page, WhatsApp reveal sheet, and `/list-your-kitchen` form.
