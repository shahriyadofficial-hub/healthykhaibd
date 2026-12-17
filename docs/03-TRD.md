# HealthyKhai (by Ojon) — Technical Requirements & Architecture Document (TRD)

**Document ID:** `docs/03-TRD.md` (Workspace: `context/03-trd.md`)\
**Version:** 1.1 (Free-Tier Production Architecture)\
**Date:** December 17, 2026\
**Dependencies:** `docs/01-BRANDING-DESIGN.md`, `docs/02-PRD.md`

---

## 1. Free-Tier System Stack & Service Boundaries

Every component is selected to stay within **$0/month free tiers** through MVP launch and early Dhaka growth (first 10,000+ monthly visitors), with clean upgrade paths once revenue begins.

| Layer | Technology | Free Tier Ceiling | Operational Role |
| :--- | :--- | :--- | :--- |
| **Web App & API** | **Next.js 15/16 (App Router) + React 19 + TypeScript (`strict: true`)** | Open-source | SSR/ISR public pages, Route Handlers, Server Actions, dynamic OG cards. |
| **Styling & Motion** | **Tailwind CSS v4 + shadcn/ui + Framer Motion (`LazyMotion`)** | Open-source | Apple-grade alabaster/glass UI, spring physics, `< 150KB` gzipped initial JS budget. |
| **Hosting & Edge CDN** | **Vercel (Hobby)** connected to GitHub Actions CI | 100GB bandwidth/mo, PR previews | Zero-config CI/CD deploys + preview links for every feature branch. |
| **Database & Storage** | **Supabase (PostgreSQL + RLS + Private Storage)** (`ap-southeast-1`) | 500MB DB, 1GB Storage, 50k MAU | Relational marketplace tables, immutable `wallet_ledger`, strict RLS lock on `kitchen_contacts`/`coach_contacts`, private receipt/diet-plan bucket. |
| **Rate Limiting** | **Upstash Redis (Free)** *(fallback: in-memory/Supabase dev limiter)* | 10,000 commands/day | Protects reveal, auth, review, wallet, and Gemini AI endpoints from scrapers/bots. |
| **Image Delivery** | **Cloudinary (Free)** + `next/image` + Client Canvas WebP | 25 credits/mo | Auto-WebP/AVIF resizing and `<= 600KB` uploads for Dhaka 4G mobile connections. |
| **AI Diet (Optional)** | **Google Gemini Flash API (Free Tier)** + Local Rule Engine | Free daily RPM/RPD | Zero-cost local Mifflin-St Jeor TDEE/macro generator first; rate-limited Gemini Flash optional enhancement. |
| **Automation** | **n8n** (self-hosted or community) + WhatsApp Cloud API | Free self-hosted | 36h post-reveal WhatsApp review knocks, weekly kitchen lead reports, inbound WhatsApp verification webhook. |
| **Product Analytics** | **PostHog (Free)** + Meta Pixel | 1M events/mo | Funnel tracking (`ojon_dial_interacted` -> `kitchen_detail_viewed` -> `whatsapp_reveal_completed` -> `review_submitted`). |

---

## 2. Modular Vertical Architecture (`src/modules/*`)

To ensure Phase 2–3 verticals (**Verified Partner Portal**, **Fitness Roadmaps**, **Gym QR Partners**, **In-App Health/Gym Gear Store**) drop in without rewriting Phase 1, organize code by **business domain**, not flat giant folders.

```text
src/
├── app/                                # Next.js App Router (thin routing shell only)
│   ├── layout.tsx                      # Fonts (Plus Jakarta Sans, DM Sans, Hind Siliguri), MotionConfig, PostHog
│   ├── page.tsx                        # Landing: "Apnar Ojon Koto?" hero + live area kitchen grid (ISR)
│   ├── dhaka/[area]/
│   │   ├── page.tsx                    # SEO area landing page (target for Co-Op Meta Ads)
│   │   └── opengraph-image.tsx         # Dynamic area Facebook/WhatsApp preview card
│   ├── kitchen/[slug]/
│   │   ├── page.tsx                    # Editorial kitchen profile (SSR/ISR, zero contact leakage)
│   │   └── opengraph-image.tsx         # Dynamic FB/WhatsApp preview card with demo price & rating
│   ├── review/[kitchenSlug]/page.tsx   # Direct 36h WhatsApp knock landing page for verified reviews
│   ├── partners/ads/page.tsx           # Transparent weekly Co-Op Meta Ad pool ledger
│   ├── diet/page.tsx                   # 3-Option Diet Plan Tab (Upload / Smart Blueprint / Coaches)
│   ├── calories/page.tsx               # Deshi 80+ food calorie lookup + Apple Health macro rings
│   ├── ojon/page.tsx                   # Playful habit cards + Shareable 9:16 Dhaka Health Score card
│   ├── wallet/page.tsx                 # HealthyWallet balance, ledger, vouchers & ৳100 bKash withdrawal
│   ├── list-your-kitchen/page.tsx      # Kitchen self-onboarding + 1-page responsibility acknowledgment
│   ├── admin/page.tsx                  # Protected operations dashboard (kitchens, reviews, payouts, ads)
│   └── api/                            # Route Handlers (thin controllers delegating to src/modules/*)
│
├── modules/                            # Domain verticals (each owns types, schemas, services, components)
│   ├── auth/                           # BD phone normalization, WhatsApp verification, HttpOnly JWT session
│   ├── kitchens/                       # Public directory DTO queries, secure contact reveal, area votes, onboarding
│   ├── ojon-profile/                   # BMR/TDEE math, Ojon score algorithm, habit cards, story PNG exporter
│   ├── reviews-wallet/                 # Magic-byte/SHA-256 photo validation, velocity guards, atomic ledger RPCs
│   ├── diet-engine/                    # Upload handler, zero-cost Deshi plan builder, prompt copy, Gemini Flash, coaches
│   ├── calories/                       # Local Deshi food dataset (JSON) + daily log store/sync + insights
│   ├── admin/                          # Moderation actions, weekly WhatsApp report generator, ad pool publisher
│   └── _future_stubs/                  # Reserved plugin slots (zero runtime overhead in MVP)
│       ├── fitness-roadmap/            # Phase 2: Home/Hostel/Gym workouts
│       ├── gym-partners/               # Phase 3: Local gym QR codes & revenue attribution
│       └── store/                      # Phase 3: Health & gym equipment marketplace (reuses lead_reveals)
│
├── components/                         # Shared Apple-inspired UI primitives (GlassSheet, BottomNav, TopNav, MacroRing, DisclaimerBanner)
└── lib/                                # Infrastructure singletons
    ├── supabase/
    │   ├── server.ts                   # Server anon/authenticated client
    │   ├── admin.ts                    # Server-only service_role client (`import "server-only"`)
    │   └── types.ts                    # Generated Postgres types & Public DTO types
    ├── bd-phone.ts                     # Canonical +8801[3-9]XXXXXXXX & Bengali digit normalizer
    ├── rate-limit.ts                   # Upstash Redis sliding-window limiter + dev fallback
    ├── analytics.ts                    # Typed PostHog + Meta Pixel wrapper matching PRD §4
    ├── image-compress.ts               # Client-side Canvas WebP/JPEG resizer (<= 600KB, strips EXIF)
    └── motion.ts                       # Shared Apple spring physics constants
```

### Module Boundary & Next.js 15/16 Rules (Strict)

1. **No Cross-Module Direct DB Hacks:** `src/app/*` routes never import raw SQL or touch `supabaseAdmin` directly—they call typed functions exported by `src/modules/<domain>/service.ts`.
2. **Strict Server-Only Secret Isolation:** Import `import "server-only"` at the top of `src/lib/supabase/admin.ts` so `SUPABASE_SERVICE_ROLE_KEY` can **never** leak into a client bundle.
3. **Explicit Public DTO Projections:** Public queries (`kitchens`, `coaches`, `reviews`) MUST select explicit columns—never `SELECT *` on joined tables—so `kitchen_contacts` and `coach_contacts` are structurally unreachable before reveal.
4. **Polymorphic Lead Reuse:** `lead_reveals` uses `(target_type, target_id)` so `kitchens`, `coaches`, and future `store` products all share one reveal gate, one rate limiter, and one n8n attribution webhook.
5. **Next.js 15/16 Async Params & Cache Tagging:** Always `await params` and `await searchParams` in dynamic App Router pages and Route Handlers, and tag ISR fetches cleanly (`["kitchens", "kitchen:<slug>"]`) for `revalidateTag`.

---

## 3. Zero-Cost WhatsApp Verification Architecture (Bangladesh `+8801`)

Paid SMS OTPs in Bangladesh cost money per attempt and are easy for bots to drain. Instead, we implement a **feature-flagged dual-mode auth flow** (`AUTH_MODE` env var) designed for zero burn:

| Mode | How It Works | Cost | Anti-Spoof Strength | When to Use |
| :--- | :--- | :--- | :--- | :--- |
| **`whatsapp_inbound` (Production Default)** | 1\. User enters `+8801...` -> server creates a 5-min nonce (`HK-7392`).<br>2. User taps **"Verify on WhatsApp"** -> opens `wa.me/[OFFICIAL_WHATSAPP_NUMBER_TBD]?text=VERIFY%20HK-7392`.<br>3. User sends pre-filled message -> WhatsApp Cloud API / n8n webhook hits `POST /api/webhooks/whatsapp-verify` with the **carrier-verified sender phone**.<br>4. Frontend polls `/api/auth/whatsapp/status` (1.5s interval) -> server issues signed **HttpOnly `hk_session` JWT cookie** (30-day TTL). | **৳0** (user-initiated inbound messages fall inside Meta's free service window) | **Very High** (phone ownership cryptographically proven by WhatsApp) | Immediately once Meta Cloud API / n8n WhatsApp webhook is live. |
| **`instant_soft_verify` (Day-1 Fallback)** | User enters Name + valid BD `+8801[3-9]XXXXXXXX` -> server checks Upstash IP rate limit (max 5 req / 10m / IP) + honeypot field -> issues `hk_session` cookie immediately and logs reveal. Review rewards still require **photo + receipt proof + admin approval**. | **৳0** | **Medium** (safe for Jan 1 launch while Meta business review completes) | Days 1–7 if Meta Cloud API approval is still pending. |

### Canonical Bangladesh Phone Normalization (`src/lib/bd-phone.ts`)

Before any database lookup or auth check, all inputs pass through one pure function:

* Converts Bengali digits (`০-৯`) -> ASCII digits (`0-9`).
* Strips spaces, dashes, and parentheses.
* Accepts `01XXXXXXXXX`, `8801XXXXXXXXX`, or `+8801XXXXXXXXX` and outputs canonical **`+8801[3-9]\d{8}`**.
* Rejects anything not matching Bangladeshi mobile operator prefixes (`013, 014, 015, 016, 017, 018, 019`).

---

## 4. Complete API & Server Action Contract Table

All JSON endpoints validate input via **Zod** and return a consistent envelope: `{ ok: true, data: ... }` or `{ ok: false, error: { code, message } }`.

| Endpoint | Auth | Rate Limit | Request Payload (Zod / Multipart) | Response & Side Effects |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/auth/whatsapp/init` | Public | 5 req / 10m / IP | `{ name, phone, company_website? }` | Normalizes BD phone; ignores non-empty honeypot (`200 OK` no-op); creates 5-min nonce (or instant `hk_session` in `instant_soft_verify`). Returns `200 { verificationId, nonce, waVerifyUrl, mode }`. |
| `GET /api/auth/whatsapp/status` | Public | 40 req / 2m / IP | Query: `?verificationId=uuid` | Polls verification state; once verified, sets `HttpOnly; Secure; SameSite=Lax` cookie `hk_session` and returns `200 { verified: true, user }`. |
| `GET /api/auth/me` | Optional `hk_session` | N/A | None | Verifies `hk_session` JWT and returns `200 { user: PublicUser \| null }` without leaking secrets. |
| `POST /api/webhooks/whatsapp-verify` | `X-HK-Webhook-Secret` (`timingSafeEqual`) | N/A | `{ senderPhone, messageText }` | Called by n8n/Meta webhook; normalizes `senderPhone`, matches `VERIFY <NONCE>` -> marks verification complete. |
| `POST /api/webhooks/n8n/followup` | `X-HK-Webhook-Secret` (`timingSafeEqual`) | N/A | `{ revealId }` | Called by n8n after dispatching 36h knock; updates `lead_reveals.followup_sent_at = NOW()`. |
| `POST /api/kitchens/[id]/reveal` | `hk_session` | 10 req / hr & 25 req / d / user+IP | `{ targetType?: 'kitchen'\|'coach'\|'product', packageInterest?, utmSource? }` | Calls `reveal_contact_and_log` `SECURITY DEFINER` RPC (handles `'kitchen'\|'coach'` in Phase 1; `'product'` activates in Phase 3; inserts `lead_reveals`, generates `demoCode` e.g. `HK-MIR42`, fetches locked `kitchen_contacts`/`coach_contacts`), fires async n8n webhook, returns `200 { whatsappNumber, fbPageUrl, instagramUrl, waDeeplink, demoCode, orderInstructions, copyMessage }` (`404` if inactive). |
| `POST /api/reviews` | `hk_session` | 5 req / hr / user | `FormData`: `kitchenId`, `ratingOverall (1-5)`, optional `ratingTaste/Hygiene/Portion/Delivery (1-5)`, `comment (>=20 chars)`, `mealPhoto (File <=3MB)`, optional `receiptPhoto (File <=3MB)`, optional `demoCode` | Checks magic bytes (`jpeg/png/webp`), strips/rejects EXIF GPS, computes SHA-256 against `reviews.photo_sha256` (`409 DUPLICATE_PHOTO` if reused), blocks self-review (`403 SELF_REVIEW_FORBIDDEN`), uploads meal photo (`public-media`) + receipt (`private-uploads`), calls `submit_review_with_reward` RPC (`1/kitchen/7d` & `3/wk` caps) inserting review (`pending`) + pending `+৳10` ledger row if eligible, and returns `201 { ok: true, data: { reviewId, rewardEligible, creditAddedBdt } }`. |
| `GET /api/wallet` | `hk_session` | 30 req / min / user | None | Returns `{ availableBdt, pendingBdt, totalEarnedBdt, entries[] }` derived strictly from `wallet_ledger`. |
| `POST /api/wallet/redeem` | `hk_session` | 3 req / day / user | `{ type: 'voucher'\|'bkash'\|'nagad', amountBdt, kitchenId?, payoutNumber? }` | Invokes atomic `request_wallet_redemption` RPC (`pg_advisory_xact_lock` + `FOR UPDATE` on `users`), checks `available_bdt >= amountBdt` (`>=20` voucher, `>=100` payout). Returns `200 { ledgerId, voucherCode?, remainingBalanceBdt }` or `409 INSUFFICIENT_BALANCE` / `MIN_VOUCHER_20_BDT` / `MIN_WITHDRAWAL_100_BDT`. |
| `POST /api/diet/upload` | `hk_session` | 5 req / hr / user | `FormData`: `dietFile? (<=5MB PDF/img)`, `planText?`, `tags[] (1-6)` | Validates magic bytes (`PDF/JPEG/PNG/WebP`), stores file in `private-uploads`, returns 60s signed URL + `diet_plans` row + matched Dhaka kitchens. |
| `POST /api/diet/generate` | Optional `hk_session` | 1 AI call / 7d / user (unlimited local) | `{ weightKg, heightCm, age, sex, goal, dailyBudgetBdt, mode: 'local'\|'gemini' }` | Always returns zero-cost structured Deshi Macro Plan + Copyable Master Prompt + top 3 matched Dhaka kitchens; if `mode='gemini'` and signed-in quota available, calls Gemini Flash with graceful fallback to `local`. |
| `POST /api/ojon-profile` | `hk_session` | 20 req / hr / user | `{ weightKg, heightCm?, goalType, dailyCalorieTarget, dailyProteinG, habitsJson, ojonScore }` | Upserts `ojon_profiles` for authenticated user and returns saved score & targets. |
| `POST /api/calories/log` | `hk_session` | 60 req / hr / user | `{ loggedDate, foodId, foodName, servings, caloriesKcal, proteinG, carbsG, fatG }` | Syncs logged Deshi food entry to `calorie_logs` for signed-in users (guest logs stay in `localStorage`). |
| `POST /api/areas/vote` | Public | 5 req / hr / IP | `{ areaName, whatsappOptional?, company_website? }` | Logs neighborhood demand into `area_requests` for kitchen expansion prioritization. |
| `POST /api/kitchens/apply` | Public | 3 req / hr / IP | `{ kitchenName, ownerName, whatsapp, areas[], demoOffer, menuSummary, acceptedDisclaimer: true, company_website? }` | Requires `acceptedDisclaimer === true`; saves inactive draft kitchen (`is_active=false`) + locked contact + triggers admin alert via n8n. |
| `POST /api/admin/reviews/[id]/moderate` | `admin` role | N/A | `{ decision: 'approve'\|'reject', reason? }` | Re-verifies DB `role='admin'`, atomically updates review status, flips pending `+৳10` ledger row to `available` (or `reversed`), logs `admin_audit_logs`, triggers `revalidateTag('kitchens')`. |
| `POST /api/admin/withdrawals/[id]/pay` | `admin` role | N/A | `{ providerTxnId }` | Marks `withdrawal_request` ledger row `completed` with bKash/Nagad TxnID and logs `admin_audit_logs`. |
| `POST /api/admin/kitchens` & `PATCH /api/admin/kitchens/[id]` | `admin` role | N/A | Kitchen catalog + contact upsert / `is_active` toggle | Creates/updates/delists kitchen (never leaks contacts publicly), logs `admin_audit_logs`, triggers `revalidateTag('kitchens')`. |
| `GET /api/admin/leads/export` | `admin` role | N/A | Query: `?days=7&format=csv\|whatsapp` | Aggregates weekly `lead_reveals` per kitchen for transparent WhatsApp ROI reporting. |
| `POST /api/admin/ad-pool` | `admin` role | N/A | `{ clusterId, weekStart, totalSpendBdt, participatingKitchens[], leadsGenerated, proofScreenshotUrl? }` | Publishes weekly `ad_pool_cycles` entry and logs `admin_audit_logs`. |

### Core Zod Schema Contracts (Strict TypeScript)

```ts
// src/modules/kitchens/schemas.ts
import { z } from "zod";

/**
 * Validates reveal requests before exposing locked kitchen or coach contacts.
 * Polymorphic so Phase 2 coaches and Phase 3 store vendors reuse the exact same gate.
 */
export const revealLeadSchema = z.object({
  targetType: z.enum(["kitchen", "coach", "product"]).default("kitchen"),
  packageInterest: z.enum(["demo", "daily", "weekly", "monthly"]).optional(),
  utmSource: z.string().trim().max(64).optional(),
});

// src/modules/reviews-wallet/schemas.ts
export const reviewFormSchema = z.object({
  kitchenId: z.string().uuid(),
  ratingOverall: z.coerce.number().int().min(1).max(5),
  ratingTaste: z.coerce.number().int().min(1).max(5).optional(),
  ratingHygiene: z.coerce.number().int().min(1).max(5).optional(),
  ratingPortion: z.coerce.number().int().min(1).max(5).optional(),
  ratingDelivery: z.coerce.number().int().min(1).max(5).optional(),
  comment: z.string().trim().min(20).max(1000),
  demoCode: z.string().trim().max(24).optional(),
});

export const walletRedeemSchema = z
  .object({
    type: z.enum(["voucher", "bkash", "nagad"]),
    amountBdt: z.number().int().positive(),
    kitchenId: z.string().uuid().optional(),
    payoutNumber: z.string().trim().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.type === "voucher") {
      if (val.amountBdt < 20 || val.amountBdt > 50) {
        ctx.addIssue({ code: "custom", path: ["amountBdt"], message: "Voucher must be ৳20–৳50." });
      }
      if (!val.kitchenId) {
        ctx.addIssue({ code: "custom", path: ["kitchenId"], message: "Select a partner kitchen." });
      }
    } else {
      if (val.amountBdt < 100) {
        ctx.addIssue({ code: "custom", path: ["amountBdt"], message: "Minimum withdrawal is ৳100." });
      }
      if (!val.payoutNumber) {
        ctx.addIssue({ code: "custom", path: ["payoutNumber"], message: "Enter bKash/Nagad number." });
      }
      // Route handler normalizes val.payoutNumber via src/lib/bd-phone.ts (+8801[3-9]XXXXXXXX)
      // before passing to request_wallet_redemption RPC.
    }
  });
```

---

## 5. Dhaka Mobile 4G Performance & Caching Strategy

Over 90% of Dhaka traffic clicks through **Facebook/Instagram in-app browsers** on mid-range Android devices over variable 4G. Performance is a conversion feature:

1. **Aggressive ISR + On-Demand Revalidation:**
   * `/`, `/dhaka/[area]`, and `/kitchen/[slug]` render via Next.js ISR (`export const revalidate = 300`) tagged with `["kitchens", "kitchen:<slug>"]`.
   * Whenever an admin adds/delists a kitchen or approves a review, the server calls `revalidateTag("kitchens")`—giving static-CDN speed (`< 120ms` TTFB) with instant freshness.
2. **Strict Client Bundle Budget (`< 150KB` gzipped initial JS):**
   * Wrap app animations in `<LazyMotion features={domAnimation} strict>` instead of importing full Framer Motion (`~40%` smaller JS payload).
   * Dynamically import heavy utilities (`html-to-image` for the 9:16 Ojon Story Card, PDF/image previewers) via `next/dynamic({ ssr: false })` only when the user opens those tabs.
3. **Client-Side Upload Compression & EXIF Stripping:**
   * Before uploading meal photos or diet charts over Dhaka 4G, resize client-side via an offscreen HTML `<canvas>` (max width `1200px`, WebP/JPEG quality `0.8`, target `<= 450KB` / max `600KB`). Re-encoding via Canvas also strips device/GPS EXIF metadata before transmission.
4. **Dynamic Facebook/WhatsApp Open Graph Cards:**
   * `/kitchen/[slug]/opengraph-image.tsx` and `/dhaka/[area]/opengraph-image.tsx` render edge-cached `1200x630` cards displaying Kitchen/Area Name, Demo Price (`Demo ৳150`), and Star Rating—maximizing CTR when kitchens share links to their 2,000+ followers.

---

## 6. Code Commenting & Maintainability Standard

Because this repository will be built across **multiple autonomous AI sessions** and maintained long-term, enforce high-signal comments (never trivial syntax narration):

* **File Header Comment (Required on every service/route/component):** 2–3 lines stating the module's responsibility and which `/docs` section governs it.
* **"Why" Comments (Required on non-obvious logic):** Always explain *why* a security check, RLS assumption, anti-fraud cap, Bengali phone regex, or Facebook in-app browser workaround exists.
* **JSDoc on Exported Functions:** Document parameter assumptions, return types, and thrown error codes on every function in `src/modules/*/service.ts` and `src/lib/*.ts`.
* **Anti-Pattern Example (Do NOT write):** `// Increment count by 1` -> **Write instead:** `// Cap rewarded reviews at 1 per kitchen per 7 days to prevent repeat-farming of the ৳10 wallet credit.`
