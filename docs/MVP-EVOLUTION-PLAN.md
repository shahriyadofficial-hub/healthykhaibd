# HealthyKhai (by Ojon) — Evolution Audit & Implementation Plan

> **Product:** HealthyKhai (`healthykhaibd.com`, powered by **Ojon**)  
> **Status:** Ready for Implementation (Plan Only — Zero Code Changed Yet)  
> **Scope:** Dark/Light UI bug fixes, Kitchens-first `Khao` clarity, ambient gradient canvas, **progressive expanding screens** (screens stay simple and expand as users make choices), a **cute Fit Guide** on non-discovery pages, **HealthyBuddy** architecture, rate-limit hardening, and a copy-paste execution prompt for the **Helium** model.

---

## 0. Already Completed (Do NOT Rework)

Verified from git history (`62417f9..dd6a01c`) and `COFOUNDERS_UPDATE.md`:

- **`walletRewards` & `dietPlan` locked:** Both flags are `false` in `src/lib/feature-flags.ts`. `/api/wallet`, `/api/wallet/redeem`, `/api/diet/generate`, and `/api/diet/upload` return `HTTP 423 FEATURE_LOCKED_UPCOMING`; `/wallet` and `/diet` render `LockedFeatureNotice`.
- **`server-only` guards:** `src/lib/supabase/admin.ts`, `src/lib/file-security.ts`, and `src/lib/rate-limit.ts` all import `"server-only"`.
- **Auth production default:** `AUTH_MODE` defaults to `whatsapp_inbound` in Vercel production (`instant_soft_verify` is dev-only).
- **Sample seed hiding:** `supabase/migrations/007_hide_sample_listings.sql` exists to hide `[SAMPLE]` kitchens and coaches when applied to production.
- **Core security invariants intact:** `kitchen_contacts` / `coach_contacts` isolation, magic-byte + JPEG `APP1` EXIF stripping, SHA-256 review deduplication, immutable `wallet_ledger`, and advisory-locked redemption RPC are already in place.

---

## 1. Executive Summary & Prioritized Audit Findings

### Critical (P0 — Visibility & Theme Breakage)

| ID | Issue | Exact File(s) | Required Fix |
| :--- | :--- | :--- | :--- |
| **C1** | **White bottom sheet in Dark Mode:** `GlassSheet` hardcodes `bg-[rgba(255,255,255,0.92)]`, making text inside **Join** (`RegisterSheet`), Notifications, WhatsApp Reveal, and all `My Ojon` sheets unreadable in Dark Mode. The drag handle also uses a dark-only rgba (`bg-[rgba(17,24,21,0.18)]`). | `src/components/GlassSheet.tsx` (lines 150, 167, 175) | Replace `bg-[rgba(255,255,255,0.92)]` with theme-aware `bg-surface/95` (or a `--bg-sheet` CSS var: `rgba(255,255,255,0.94)` light / `rgba(24,32,28,0.95)` dark). Switch drag handle to `bg-ink/20` and scrim to `bg-black/45 dark:bg-black/60` (or themed forest scrim var). |
| **C2** | **"Healthy" vanishes in Logo in one mode:** `@custom-variant dark (&:where(.dark, .dark *));` in Tailwind v4 has zero specificity, causing `dark:hidden` / `dark:block` PNG swaps in `TopNav` to show the wrong wordmark asset in one theme (`"Healthy"` blends into the bar while `"Khai"` stays visible). | `src/app/globals.css` (line 7), `src/components/TopNav.tsx` (lines 108–122) | Upgrade line 7 to `@custom-variant dark (&:is(.dark, .dark *));`. Render the `TopNav` brand lockup using `/brand/healthykhai-symbol.png` plus crisp HTML text: `<span className="text-ink">Healthy</span><span className="text-emerald-badge">Khai</span>` so both words keep `> 7:1` contrast in both Light and Dark modes. |
| **C3** | **`text-surface` turns dark on emerald/terracotta buttons:** In Dark Mode `--hk-surface` becomes `#18201C`, making button text dark-on-dark wherever the legacy `globals.css` selector override misses. | `src/modules/auth/components/RegisterSheet.tsx`, `src/modules/kitchens/components/KhaoHome.tsx` (line 271), `src/components/LockedFeatureNotice.tsx` (line 39), `src/components/InstallAppCard.tsx` (line 161), `src/components/OfflineRetryButton.tsx` (line 13), `src/app/dhaka/[area]/page.tsx` (lines 446, 488, 496), `src/app/admin/page.tsx` (lines 71, 99), `src/modules/diet-engine/components/SmartDietBuilder.tsx`, `src/modules/diet-engine/components/UploadDietTab.tsx` | Replace `text-surface` with explicit `text-white` (and `text-white/85` where muted) on all `bg-emerald-brand`, `bg-emerald-deep`, `bg-terracotta`, and `bg-ink` buttons/pills that stay dark-filled. Check `bg-ink/85` price pills in Dark Mode too (use `bg-[#111815]/85 text-white` or `bg-surface/90 text-ink`). |

### High (P1 — UX Clarity & Visual Atmosphere)

| ID | Issue | Exact File(s) | Required Fix |
| :--- | :--- | :--- | :--- |
| **H1** | **Confusing Home (`Khao`) feed:** Default `Dishes` view mixes `"Direct order"` kitchen meals with `"Calorie Peek / Tap to log in Calorie"` filler cards. First-time buyers trying to order food get split between two unrelated jobs. | `src/modules/kitchens/components/KhaoHome.tsx` (lines 173–445), `src/app/page.tsx` | Default `/` (`Khao`) to **Kitchens** view, showing each active kitchen card with its **real orderable meals listed directly below** (Foodpanda/Foodie clarity). Remove `CALORIE_PEEK_TILES` from `/`. Keep calorie logging strictly inside `/calories`. If the user switches to `All Dishes`, show only real orderable kitchen dishes (with an honest empty state when none match). |
| **H2** | **Flat off-white canvas:** `#FAF9F6` feels plain and common instead of warm and distinctive. | `src/app/globals.css` (lines 47–131), `src/app/page.tsx` (line 28) | Add `--bg-app-gradient` to `:root` (warm cream → soft mint glow → subtle apricot mist) and `html.dark` (deep forest slate → muted emerald glow → warm ember hint). Apply it to `body` with `background-attachment: fixed` and remove opaque `bg-canvas` from `<main>` on `/` so the gradient breathes smoothly across pages. |
| **H3** | **Overwhelming `My Ojon` hub:** 14 flat settings rows on first open feel like a complex settings panel instead of a motivating companion. | `src/modules/ojon-profile/components/OjonProfilePageClient.tsx` (lines 666–970) | Replace the flat 14-row wall with **progressive, branching card expansion**: start calm with **Weight & Goal**, then smoothly unfold `Daily Check-In & Streaks` → `HealthyBuddy` → `More & Settings` (collapsed drawer) + locked `Diet Plan` & `Wallet` preview chips (`"Coming Soon"`). |

### Medium (P2 — Copy, Dividers & Rate Limits)

| ID | Issue | Exact File(s) | Required Fix |
| :--- | :--- | :--- | :--- |
| **M1** | **Remaining AI-pattern slogans, leading comma typo & forced slang:** Phrases like `"zero spam, zero commission"`, `"zero data selling, zero guilt"`, `", tap any plate to lock in."`, and repeated `"lock in"` feel synthetic. | `src/modules/auth/components/RegisterSheet.tsx` (line 195), `src/modules/kitchens/components/KhaoHome.tsx` (line 219), `src/modules/ojon-profile/components/IntroExperience.tsx` (line 390), `src/modules/ojon-profile/components/OjonProfilePageClient.tsx` (line 997), `src/modules/calories/components/CalorieTracker.tsx` (line 1334), `src/modules/ojon-profile/ask-service.ts` (line 321) | Rewrite into natural, plain English (with occasional warm, natural Banglish where it fits) with zero rule-of-three slogans, zero `"zero X, zero Y"` repetition, zero mixed Bangla script inside Banglish sentences, and zero stray punctuation. |
| **M2** | **Hardcoded light-mode dividers & SVG tracks:** `rgba(17,24,21,0.06)` and `0.08` strokes disappear in Dark Mode. | `src/modules/ojon-profile/components/OjonProfilePageClient.tsx` (lines 598, 672, 791, 864), `src/components/MacroRing.tsx` (line 160), `src/modules/calories/components/CalorieTracker.tsx` (line 679), `src/modules/ojon-profile/components/HabitQuiz.tsx` (lines 255, 340), `src/modules/kitchens/components/AdPoolLedger.tsx` (line 466) | Replace with `divide-hairline`, `bg-subtle`, and `stroke="var(--border-hairline)"`. |
| **M3** | **Missing rate limiting on Admin & Webhook routes:** All `/api/admin/**` routes and inbound webhook handlers lack sliding-window rate limits. | `src/lib/rate-limit.ts`, `src/app/api/admin/**`, `src/app/api/webhooks/whatsapp-verify/route.ts`, `src/app/api/webhooks/n8n/followup/route.ts` | Add `adminOps` (`60 req / min / admin userId`) and `webhookInbound` (`120 req / min / IP hash`) presets to `RATE_LIMIT_PRESETS` and enforce them at the top of those route handlers. |

### Low (P3 — Locked Polish)

| ID | Issue | Exact File(s) | Required Fix |
| :--- | :--- | :--- | :--- |
| **L1** | **Locked tab clarity:** `TopNav` and `BottomNav` only show a tiny lock icon on `Diet Plan`. | `src/components/TopNav.tsx` (lines 149–151), `src/components/BottomNav.tsx` (lines 141–143) | Add a subtle translucent corner lock badge + tiny `"Soon"` micro-label (and `title="Coming soon"` / accessible `aria-label`) so users immediately understand it is intentionally locked for later. |

---

## 2. UX Simplification, MVP Scope, Progressive Screens & Fit Guide

### A. Consumer Psychology & Marketing Scope Matrix

Grounded in **Hick's Law** (fewer choices -> faster first order), **Progressive Disclosure** (show only the next relevant step), the **Zeigarnik Effect** (visible locked milestones build return curiosity), and **Endowed Progress** (pre-filled starting step boosts completion).

| Tier | Features | Display Name | Why (Psychology & Strategy) |
| :--- | :--- | :--- | :--- |
| **OPEN in MVP** | 1. **Khao (`/`)**: Kitchens-first with inline orderable meals, area filter, Demo Offer, WhatsApp Reveal.<br>2. **My Ojon (`/ojon`)**: Weight & Goal, 5-tap Habit Check, Daily Check-In, progressive expanding branches, **HealthyBuddy**.<br>3. **Join / Account (`RegisterSheet`)**: 1-tap Eater WhatsApp verify + Home Kitchen apply link.<br>4. **Calorie Check (`/calories`)**: Simple daily Deshi meal check (linked from nav & My Ojon, never mixed into Khao). | **Khao**, **My Ojon**, **Calorie Check**, **HealthyBuddy**, **Join / Account** | Solves the #1 buyer job (*"Order clean homemade food nearby"*) in under 15 seconds while giving users a calm, personal reason to open the app every day. |
| **LOCKED (Translucent Lock + Corner `"Coming Soon"`)** | 1. **Diet Plan (`/diet`)** *(already HTTP 423)*<br>2. **Wallet (`/wallet`)** *(already HTTP 423)*<br>3. **Meal Subscriptions** *(locked pill on kitchen menu)*<br>4. **Seller Portal (`/seller`)** | **Diet Plan**, **Wallet**, **Meal Subscriptions**, **Seller Portal** | Shows roadmap value without creating operational liability or overwhelming new users before kitchen supply matures. |
| **NOT IN MVP (Hidden / Excluded)** | AI Camera Plate Vision, Cart/Checkout/Escrow, Rider Tracking, Co-Op Ad Ledger link in main consumer nav, 14-row ungrouped profile settings walls, multi-tier coach checkout. | *(Not shown)* | Keeps the app lightweight on Dhaka 4G, protects trust, and avoids building complexity before demand validation. |

### B. Progressive, Branching Screen Expansion (Mind-Map UX)

Instead of a literal flowchart widget or dumping every card at once, screens stay **simple, uncluttered, and visually calm**, expanding logically in place as the consumer makes choices:

```mermaid
flowchart TD
  S1["Start: Weight & Goal\n(clean single card)"] -->|"User sets weight / goal"| S2["Expands: Daily Check-In & Streaks\n(1-tap 'Ate clean today')"]
  S2 -->|"User continues"| S3["Expands: HealthyBuddy\n(find matches or chat with people)"]
  S3 -. "Subtle collapsed / locked" .-> S4["More & Settings drawer\n+ Locked Diet Plan & Wallet ('Coming Soon')"]
```

- **In `My Ojon` (`/ojon`):**
  - Opens with a clean, visual **Weight & Goal** card (using the ceramic bowl visual).
  - As the user completes or selects a choice, the next connected branch **expands smoothly in place** using GPU-composited Framer Motion height/opacity/spring transitions (`SPRING_SNAPPY`) with a subtle curved dashed connector line (`pathLength` `0 -> 1`) linking the active card to the newly unfolded card.
  - Branch sequence: `Weight & Goal` → `Daily Check-In & Streaks` → `HealthyBuddy` → `More & Settings` (collapsed drawer) + subtle translucent locked preview chips for **Diet Plan** and **Wallet** (`"Coming Soon"`).
  - Returning users who already completed steps see their active summary neatly folded with 1-tap expand to edit—never a 14-row wall.
- **In `Calorie Check` (`/calories`):**
  - Opens calmly with the **Today Ring** + quick meal input.
  - After logging the first meal, the **macro breakdown & gentle feedback** branch expands smoothly below.
- **In `Khao` (`/`):**
  - Stays pure Foodpanda/Foodie clarity: **Kitchens** default with inline/expandable orderable meals (zero Calorie Peek filler cards).

**Visual Anchors (Nano Banana `image-generator` — Zero AI Slop):**
Generate **4 cohesive warm matte-ceramic / clay editorial miniature icons** on clean matching warm-neutral backgrounds (`256x256px`, `<= 25KB` `.webp` each) in `public/images/mindmap/`:
1. `ojon-bowl.webp` — Ceramic emerald-rimmed bowl inspired by the HealthyKhai logo pin (Weight & Goal).
2. `khao-plate.webp` — Warm Deshi homemade thali plate (Kitchens / Meals).
3. `calorie-dumbbell.webp` — Matte forest-emerald mini dumbbell resting beside a tiny teal ring (Calorie Check).
4. `healthy-buddy.webp` — Two friendly ceramic bowls gently clinking together (HealthyBuddy).

### C. Low-Friction Retention Loops

1. **1-Tap Daily Check-In (`"Ate clean today"`):** One button on `My Ojon` awards `+10 Aura` in a single tap without forcing full-day calorie logging.
2. **1 Weekly Streak Freeze:** Already works for `gym_receipt`; extend the same forgiving mindset to daily check-ins so one busy Dhaka traffic day never resets motivation.
3. **HealthyBuddy Cheers:** Seeing a buddy's streak and sending 1-tap nudges (`"Drink water!"`, `"Protein check!"`, `"Skipping biryani today"`) brings users back naturally.
4. **Right-Time PWA Install Hint:** Show `InstallAppCard` inside `More & Settings` or after the user's first positive action (never blocking first paint).

### D. Cute Fit Guide Companion (Non-Discovery Pages Only)

Add a charming, lightweight **Fit Guide** (`src/components/FitGuide.tsx`) featuring a minimal Nano Banana mascot illustration (`public/images/guide/fit-guide.webp`, `<= 25KB` `.webp`): a cute, warm HealthyKhai ceramic bowl character with a tiny emerald headband/leaf—matching the brand palette, zero neon AI slop.

- **Strict Route Scope:** Mounted via `AppShellChrome.tsx` **ONLY on non-discovery pages**:
  - **SHOW on:** `/ojon`, `/calories`, `/diet`, `/wallet`, `/list-your-kitchen`, `/offline`
  - **NEVER SHOW on:** Home / Discovery (`/`, `/dhaka/*`, `/kitchen/*`) or `/admin/*` — keeps food browsing, ordering, and admin operations 100% clean.
- **Behavior & Polish:**
  - Compact, collapsible/dismissible corner companion bubble (`>= 44x44px` tap target, respects Light & Dark mode contrast, remembers dismissed state in `localStorage` per route).
  - Shows **1 short, warm, lightly humored contextual tip per page**:
    - `/ojon`: *"Set your weight first, I'll handle the math."*
    - `/calories`: *"One honest meal log beats a perfect plan you never use."*
    - `/diet` or `/wallet` (locked): *"Still cooking this one! Check back soon."*
    - `/list-your-kitchen`: *"Real homemade food wins hearts. Keep the menu simple."*
    - `/offline`: *"Looks like the internet took a chai break. Try again in a sec."*

---

## 3. HealthyBuddy Architecture (Inside `My Ojon`)

### A. Clean Naming & User Experience

- **Default State:** Private / opted-out. Tapping `"Join HealthyBuddy"` opens a 2-step setup inside `GlassSheet`:
  1. Pick a **pseudonymous handle** (`3–24 chars`, e.g., `MirpurRunner`, `ChaLover_24`, `DhanmondiLifter`, `RutiFan_07`, `BiryaniSurvivor`).
  2. Pick a **tactile avatar** (`Bowl`, `Dumbbell`, `Tea Cup`, `Boiled Egg`, `Running Shoe`) + optional 1-line goal note (`<= 80 chars`, e.g., *"Cutting 5 kg before Eid, lunch under ৳180"*).
- **3 Clear Tabs Inside HealthyBuddy Sheet:**
  1. **Best Matches:** Ranks opted-in users by shared `goal_type` (`+3`), same bucketed `weight_zone` e.g. `65-74 kg` (`+2`), same Dhaka `area_slug` (`+2`), and similar `streak_tier` (`+1`).
  2. **Explore People:** Always available (especially helpful when no exact match exists). Browse active buddies across Dhaka, send an intro chat message (max **3 messages** until accepted to prevent spam), and tap **Add Buddy**.
  3. **My Buddies:** Supports **multiple buddies** (up to 10 active). Compare daily streaks & Ojon Scores side-by-side, send 1-tap positive cheers, and chat via lightweight polling.
- **1-Tap Cheers:**
  - `"Nice streak!"`
  - `"Drink water!"`
  - `"Protein check!"`
  - `"Solid meal choice!"`
  - `"Skipping biryani today"`
- **Instant Safety Controls:** Every person card and chat thread includes a 1-tap menu: **Remove Buddy**, **Block** (immediately hides both users from discovery, requests, and chat), and **Report** (writes to `buddy_reports` + auto-blocks).

### B. Privacy & Security Invariants

1. **Zero PII Exposure:** `buddy_profiles` never stores or joins `whatsapp_e164`, real `full_name`, or exact weight (only bucketed `weight_zone` like `"60-69 kg"`).
2. **Phone Number & Link Scrubbing:** Server-side Zod validator rejects BD phone patterns (`01[3-9]...`, `+880...`, Bengali digits `০-৯` normalized via `src/lib/bd-phone.ts`) and URLs inside `handle` and `bio_short`.
3. **Auth & Rate Limits:** Previewing HealthyBuddy copy works logged-out; opting in, sending messages, or buddy requests requires verified `hk_session` (`getSessionUser()`). Rate limits: `buddyWrite` (`15 req / hr / user` messages), `buddyRequest` (`10 req / day / user`).
4. **3-Message Stranger Cap:** Until a `buddy_connections` row reaches `status = 'accepted'`, the sender may send at most 3 intro messages to a given peer.

### C. Database Migration (`supabase/migrations/008_healthy_buddy.sql`)

Four new tables with `ENABLE ROW LEVEL SECURITY` and `REVOKE ALL FROM PUBLIC, anon` (all access routed exclusively through authenticated Next.js API routes using `createSupabaseAdminClient()` after `getSessionUser()`):

1. `public.buddy_profiles` — `user_id` (PK, FK `users.id`), `handle` (UNIQUE, 3–24 chars), `avatar_id`, `goal_type`, `weight_zone`, `area_slug`, `bio_short` (`<= 80`), `streak_count`, `ojon_score`, `is_discoverable` (default `true`), `updated_at`.
2. `public.buddy_connections` — `id` (UUID PK), `requester_id` (FK `users.id`), `addressee_id` (FK `users.id`), `status` (`'pending' | 'accepted' | 'declined' | 'blocked'`), `created_at`, `updated_at` + unique normalized pair index on `(LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))`.
3. `public.buddy_messages` — `id` (UUID PK), `sender_id` (FK `users.id`), `receiver_id` (FK `users.id`), `message_type` (`'text' | 'cheer'`), `body` (`<= 280`), `created_at`.
4. `public.buddy_reports` — `id` (UUID PK), `reporter_id`, `reported_user_id`, `reason`, `details`, `created_at`.

### D. API Routes (`src/app/api/buddy/**`)

- `GET / POST / PATCH /api/buddy/profile` — fetch, opt in, or update pseudonymous buddy profile & discoverability.
- `GET /api/buddy/discover` — returns `{ matches: PublicBuddyDTO[], people: PublicBuddyDTO[] }` (excludes blocked users, zero PII).
- `GET / POST / PATCH /api/buddy/connections` — list buddies/requests, send request (max 10 accepted buddies), accept/decline/remove/block.
- `GET / POST /api/buddy/messages?peerId=<uuid>` — fetch thread & send text/cheer (enforces block check, 3-msg pre-accept cap, and rate limit).
- `POST /api/buddy/report` — record report + auto-block reported user.

---

## 4. Atomic Implementation Phases (For Helium Execution)

Load these skills when relevant: `token-efficient-coding`, `frontend-design`, `security-review`, `e2e-testing`.

1. **Phase 1 — Theme Visibility, Logo & Gradient Canvas (P0)**
   - Fix `C1` (`GlassSheet.tsx`), `C2` (`globals.css` line 7 + `TopNav.tsx` wordmark), `C3` (`text-surface` → `text-white` on dark-filled buttons across listed files), `M2` (dark-mode dividers/SVG strokes), and `H2` (ambient `--bg-app-gradient` in Light & Dark modes).
   - *Verify:* `npm run typecheck && npm run build` + Playwright Light & Dark mode contrast check at `390x844` and `1440x900` on `/`, **Join** sheet, `/ojon`, `/calories`.
2. **Phase 2 — Khao Kitchens-First Feed, Copy Polish & Locked Badges (P1/P2/P3)**
   - Refactor `KhaoHome.tsx` (`H1`) so **Kitchens** is the default view with each kitchen's real orderable meals listed directly below (Foodpanda/Foodie style); remove `CALORIE_PEEK_TILES` from `/`.
   - Polish remaining AI-pattern copy across the 6 flagged files (`M1`) and upgrade locked tab/card corner indicators with translucent lock + `"Soon"` (`L1`).
   - *Verify:* `npm run typecheck && npm test && npm run build` + Playwright `390x844` home & kitchen-to-WhatsApp flow.
3. **Phase 3 — Progressive Expanding Screens (`My Ojon` + `Calorie Check`) & Cute Fit Guide**
   - Generate 4 lightweight `.webp` visual anchor icons in `public/images/mindmap/` (`ojon-bowl`, `khao-plate`, `calorie-dumbbell`, `healthy-buddy`) and 1 cute Fit Guide mascot in `public/images/guide/fit-guide.webp`.
   - Refactor `OjonProfilePageClient.tsx` (`H3`) to use **progressive, branching card expansion** (`Weight & Goal` → `Daily Check-In & Streaks` → `HealthyBuddy` → collapsed `More & Settings` + locked `Diet Plan` & `Wallet` preview chips with translucent lock + `"Coming Soon"`), and add smooth post-log macro expansion on `/calories`.
   - Build `src/components/FitGuide.tsx` and mount it via `AppShellChrome.tsx` **only** on non-discovery routes (`/ojon`, `/calories`, `/diet`, `/wallet`, `/list-your-kitchen`, `/offline`) — explicitly excluded from `/`, `/dhaka/*`, `/kitchen/*`, and `/admin*`.
   - *Verify:* `npm run lint && npm run typecheck && npm run build` + Playwright `390x844` & `1440x900` (confirm Fit Guide appears on `/ojon` & `/calories` and is absent on `/`, `/dhaka/*`, `/kitchen/*`).
4. **Phase 4 — HealthyBuddy Backend, RLS & UI**
   - Create `supabase/migrations/008_healthy_buddy.sql` and mirror tables in `src/lib/supabase/types.ts`.
   - Build `src/modules/buddy/` (`schemas.ts`, `service.ts`, `components/HealthyBuddySheet.tsx`, `__tests__/buddy-service.test.ts`) with offline dev/CI parity store matching existing repo conventions.
   - Add `src/app/api/buddy/{profile,discover,connections,messages,report}/route.ts` and mount **HealthyBuddy** inside `My Ojon`'s expanding branch.
   - *Verify:* `npm test` (matching score, multi-buddy cap, 3-msg stranger cap, phone-number regex block, block isolation, zero PII) + `npm run typecheck && npm run build`.
5. **Phase 5 — Rate Limits & Final E2E Regression**
   - Add `adminOps` (`60/min/admin`), `webhookInbound` (`120/min/IP`), `buddyWrite` (`15/hr/user`), and `buddyRequest` (`10/day/user`) in `src/lib/rate-limit.ts` and apply to `/api/admin/**` and `/api/webhooks/**` (`M3`).
   - Update Playwright specs for Kitchens-first `/`, Dark Mode `GlassSheet`, progressive expanding `My Ojon`, Cute Fit Guide route scoping, and HealthyBuddy.
   - *Verify:* `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`.

---

## 5. Copy-Paste Execution Prompt (For Helium Model)

```text
You are executing the approved evolution plan in `docs/MVP-EVOLUTION-PLAN.md` for HealthyKhai (by Ojon) (`healthykhaibd.com`).

First read `AGENTS.md`, `TASKS.md`, the last 2 entries of `PROGRESS.md`, and `docs/MVP-EVOLUTION-PLAN.md`. Follow `token-efficient-coding`, `frontend-design`, `security-review`, and `e2e-testing` skills.

Rules (non-negotiable):
1. Do NOT rework items already completed in `62417f9..dd6a01c` (`walletRewards` & `dietPlan` HTTP 423 locks, `server-only` guards on `file-security.ts` and `rate-limit.ts`, `AUTH_MODE=whatsapp_inbound`, migration `007_hide_sample_listings.sql`).
2. Keep `AGENTS.md` invariants intact: zero `kitchen_contacts`/`coach_contacts` leakage, `import "server-only"` on admin/security/rate-limit modules, Zod validation, Bengali numeral normalization via `src/lib/bd-phone.ts`, `>= 44x44px` mobile touch targets, zero horizontal overflow at `390x844`.
3. Use clear, natural English naming (no forced Banglish feature names): `Khao`, `My Ojon`, `Calorie Check`, `HealthyBuddy` (`Best Matches`, `Explore People`, `My Buddies`), `Diet Plan`, `Wallet`, `Ate clean today`. Avoid em dashes (`—`), rule-of-three slogans, `"zero X, zero Y"` repetition, and mixed Bangla script inside Banglish sentences.
4. Keep screens simple and uncluttered: expand branches progressively as users make choices (with smooth Framer Motion transitions and subtle dashed connectors). Keep the cute **Fit Guide** (`src/components/FitGuide.tsx` + `public/images/guide/fit-guide.webp`) strictly on non-discovery pages (`/ojon`, `/calories`, `/diet`, `/wallet`, `/list-your-kitchen`, `/offline`) — NEVER on `/`, `/dhaka/*`, `/kitchen/*`, or `/admin*`.
5. Work strictly one phase at a time from `docs/MVP-EVOLUTION-PLAN.md` (start with Phase 1). For each phase:
   - Read only the files listed in that phase before editing.
   - Make minimal, surgical edits.
   - Run the phase's exact verification commands (`lint` / `typecheck` / `test` / `build` / Playwright Light & Dark checks at `390x844` and `1440x900`).
   - Stop after verifying Phase 1 and report exact results before starting Phase 2 (unless I tell you to run multiple phases continuously).

Start now with Phase 1 (C1 `GlassSheet`, C2 `@custom-variant dark` + theme-proof `TopNav` wordmark, C3 `text-surface` -> `text-white` on dark-filled buttons, M2 dark-mode dividers/strokes, and H2 ambient `--bg-app-gradient` in Light & Dark modes).
```
