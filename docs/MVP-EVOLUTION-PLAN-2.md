# HealthyKhai (by Ojon) — Evolution Plan 2 (Uncovered Audit Fixes & Trust Polish)

> **Product:** HealthyKhai (`healthykhaibd.com`, powered by **Ojon**)  
> **Status:** Ready for Implementation (Plan Only — Zero Code Changed Yet)  
> **Execution Order:** **Run AFTER Plan 1 (`docs/MVP-EVOLUTION-PLAN.md`) completes** to avoid merge conflicts on shared files (`TopNav.tsx`, `MobileAppBar.tsx`, `KhaoHome.tsx`, `OjonProfilePageClient.tsx`).

---

## 0. Excluded (Already Done or Covered in Plan 1)

Do **not** duplicate these items during Plan 2:

- **Already committed (`62417f9..dd6a01c`):** `AUTH_MODE` defaults to `whatsapp_inbound` in Vercel production; `walletRewards` and `dietPlan` are locked (`HTTP 423` + `LockedFeatureNotice`); `"Commission forever"` replaced with free-until-Feb-2027 promise; `server-only` added to `file-security.ts` and `rate-limit.ts`; `007_hide_sample_listings.sql` created; initial dark-mode token migration and green-badge contrast fixes applied; fake missed-protein nudges and `"no cap"` / `"Master AI Prompt"` / `"Phase 2 (Locked in MVP)"` text cleaned.
- **Already in Plan 1 (`docs/MVP-EVOLUTION-PLAN.md`):** `GlassSheet` dark mode fix (`C1`), `@custom-variant dark` + theme-proof `TopNav` wordmark (`C2`), `text-surface` → `text-white` (`C3`), Kitchens-first `KhaoHome` + removing `CALORIE_PEEK_TILES` (`H1`), ambient `--bg-app-gradient` (`H2`), progressive `My Ojon` expansion (`H3`), Cute `FitGuide` on non-discovery pages, base `HealthyBuddy` schema/API/UI, and `adminOps` / `webhookInbound` rate limits (`M3`).

---

## 1. Prioritized Uncovered Findings (Exact File Paths & Fixes)

### High (P1 — Onboarding, Sticky Bars, Header Weight & Medical Tags)

| ID | Issue | Exact File(s) | Required Fix |
| :--- | :--- | :--- | :--- |
| **U1** | **Forced onboarding blocks `/` + mobile scroll & area mismatch:** `IntroExperience` auto-opens on first visit, only shows 8 `FEATURED_AREA_SLUGS` (dropdowns have 19), causes sideways scroll on narrow phones, and waits `1350ms` artificially on step 4. | `src/modules/ojon-profile/components/IntroExperience.tsx` | Make onboarding **optional** — visitors land directly on `Khao` kitchens and can launch onboarding via `/?intro=1` or an optional 1-tap prompt. Fix `overflow-x-hidden` on `390px`, list all 19 `DHAKA_AREAS`, and cut the artificial `1350ms` `setTimeout` delay. |
| **U2** | **Double sticky bars & empty menu tabs:** On `/kitchen/[slug]`, the sticky WhatsApp bar and `BottomNav` compete and cover content; `Daily 0` / `Monthly 0` tabs appear even when empty; Bangla subtitles under dishes are too small (`11px`). | `src/modules/kitchens/components/MenuSection.tsx`, `src/components/AppShellChrome.tsx` | Show **one sticky bar at a time** (hide `BottomNav` on `/kitchen/[slug]` when the WhatsApp dock is active, or reserve exact combined bottom padding). Hide empty menu tabs (`count === 0`). Bump Bangla dish subtitles to `13–14px` (`text-[13px]` / `sm:text-sm`). |
| **U3** | **Header clutter, missing nav hints & inline lock markup:** Top bar carries streak pill + insights bell on top of logo, area picker, and theme toggle; `"Khao"` and `"My Ojon"` lack concise hints for new users; lock badges aren't centralized. | `src/components/MobileAppBar.tsx`, `src/components/TopNav.tsx`, `src/components/BottomNav.tsx`, new `src/components/LockedBadge.tsx` | Lighten the header to logo + area picker + theme toggle + 1 primary action (drop streak pill & bell from top bar — streaks live inside `My Ojon`). Add crisp micro-hints/aria-labels for `"Khao"` and `"My Ojon"`. Extract reusable `<LockedBadge featureKey="..." />` driven by `UPCOMING_FEATURE_FLAGS`. |
| **U4** | **Unbacked medical tags (`Diabetic / Low-GI`):** Public UI/blueprints still surface `diabetic_friendly` and `diabetic_low_gi` labels that imply medical backing. | `src/app/kitchen/[slug]/page.tsx` (line 47), `src/modules/kitchens/components/KitchenCard.tsx`, `src/modules/kitchens/components/KitchenApplyForm.tsx`, `src/modules/diet-engine/deshi-blueprint.ts` | Remove `diabetic_friendly` / `Diabetic / Low-GI` tags from public kitchen UI, cards, application forms, and filter chips (keep only non-medical labels like `Low Carb`, `High Protein`, `Low Oil`, `Balanced Deshi`). |

### Medium (P2 — Duet Audit Bugs & Missing Trust Features)

| ID | Issue | Exact File(s) | Required Fix |
| :--- | :--- | :--- | :--- |
| **U5** | **`Ask Ojon` ranking bug + `server-only` audit:** `"Protein in bhuna khichuri"` ranks Chicken Bhuna above Khichuri; `ask-service.ts` lacks `import "server-only"`. | `src/modules/ojon-profile/ask-service.ts` | Fix multi-token food scoring so exact/longer phrase matches (`"bhuna khichuri"`) outrank single-token overlap (`"bhuna"`). Verify no client component imports `ask-service.ts`, then add `import "server-only";` (if shared with client, split pure parser from server helper). |
| **U6** | **Area state mismatch:** Header, `Ask Ojon`, and directory can show different Dhaka neighborhoods. | `src/components/MobileAppBar.tsx`, `src/modules/ojon-profile/components/AskOjonBar.tsx`, `src/modules/kitchens/components/KitchenExplorer.tsx` | Ensure all three read and update the single `areaSlug` source of truth from `useOjonProfile()`. |
| **U7** | **`<= ৳130` budget filter bug:** Filtering `<= ৳130` can still return a `৳155` kitchen. | `src/modules/kitchens/components/KitchenExplorer.tsx`, `src/modules/ojon-profile/ask-service.ts` | Strictly check `min_meal_price <= maxBudget` (only include `demo_price <= maxBudget` when explicitly matching a `"Demo offer"` filter). |
| **U8** | **Screen-reader-reachable honeypot fields:** Some `company_website` honeypot inputs have `<label htmlFor=...>` wrappers or miss `aria-hidden="true"` / `tabIndex={-1}`. | `src/modules/diet-engine/components/UploadDietTab.tsx` (line 1133), `src/modules/kitchens/components/EmptyAreaVoteCard.tsx`, `src/modules/kitchens/components/KitchenApplyForm.tsx`, `src/modules/kitchens/components/RevealWhatsAppSheet.tsx`, `src/modules/reviews-wallet/components/WalletDashboard.tsx`, `src/modules/auth/components/RegisterSheet.tsx` | Wrap every honeypot in a `className="hidden" aria-hidden="true"` container with `tabIndex={-1}`, `autoComplete="off"`, and **no** accessible `<label>` / text announced by screen readers. |
| **U9** | **Unbranded default 404 page:** Missing routes show Next.js's default 404. | new `src/app/not-found.tsx` | Add a clean, branded Light/Dark 404 page matching the ambient gradient and a 1-tap button back to `/` (`Khao`). |
| **U10** | **Slow/blocking spinners:** `4s` perceived unlock spinner and artificial pauses hurt 4G UX. | `src/modules/kitchens/components/RevealWhatsAppSheet.tsx`, `src/modules/ojon-profile/components/IntroExperience.tsx` | Replace blocking spinners with crisp skeleton placeholders and remove artificial timers so UI responds immediately when requests finish. |
| **U11** | **Trust strip, Report Kitchen, Unlock Counts & Dated Badges:** Missing core consumer trust signals flagged in the audit PDF. | `src/modules/kitchens/components/KhaoHome.tsx`, `src/app/kitchen/[slug]/page.tsx`, `src/modules/kitchens/service.ts`, new `src/app/api/kitchens/[id]/report/route.ts`, new `supabase/migrations/009_kitchen_reports_and_trust.sql` | 1. Add a compact 3-step **"How it works"** strip on `/` (`Pick area & kitchen` → `Unlock WhatsApp` → `Order & pay kitchen directly`).<br>2. Add a **"Report Kitchen"** button + `kitchen_reports` table (RLS enabled, `REVOKE ALL FROM PUBLIC, anon`, rate-limited `POST`).<br>3. Expose aggregate **WhatsApp unlock count** per kitchen (zero PII) and **dated `"Checked"` badges** (e.g., `"Checked Dec 2026"`). |
| **U12** | **Heavy `/list-your-kitchen` form:** Too many fields and missing allergen disclosure. | `src/modules/kitchens/components/KitchenApplyForm.tsx`, `src/modules/kitchens/schemas.ts` | Simplify to ~8 essential fields in clear Bangla/English and add an optional **Allergens / Ingredients warning** field (nuts, dairy, prawn, gluten, etc.). |
| **U13** | **HealthyBuddy Launch Gate & Extra Safety:** Needs live `whatsapp_inbound` verification before public launch, 18+ gate, and automatic hiding on abuse. | `src/lib/feature-flags.ts`, `src/modules/buddy/schemas.ts`, `src/modules/buddy/service.ts`, `src/modules/buddy/components/HealthyBuddySheet.tsx` | Add `healthyBuddy: false` to `UPCOMING_FEATURE_FLAGS` (renders as a locked `<LockedBadge />` teaser inside `My Ojon` until `AUTH_MODE=whatsapp_inbound` is verified live in production). Add an **18+ confirmation** checkbox on opt-in and auto-set `is_discoverable = false` after **3 unique user reports**. |

### Low (P3 — Small Data & Copy Polish)

| ID | Issue | Exact File(s) | Required Fix |
| :--- | :--- | :--- | :--- |
| **U14** | **`"1 days"` pluralization & time ranges:** Hardcoded `"days"` for singular count and comma-separated times like `"7:30, 9:00 AM"`. | `src/components/MobileAppBar.tsx` (line 75), `src/modules/admin/service.ts` (line 2165), `src/modules/diet-engine/deshi-blueprint.ts` (line 307), `src/modules/_future_stubs/seller-inventory/components/LockedSellerPortalClient.tsx` (lines 105, 127) | Use `day`/`days` plural helper and hyphen/en-dash ranges (`"7:30–9:00 AM"`, `"7:30–8:30 PM"`). |
| **U15** | **Tag counter, macro parity & insight numbers:** Audit flagged `"2/6"` with 7 tags, macro target drift between `/calories` and `/diet`, and mismatched insight numbers. | Grep `src/modules/kitchens/**`, `src/modules/calories/insights-data.ts`, `src/modules/diet-engine/deshi-blueprint.ts` | Fix hardcoded counter denominator (`selected.length / tags.length`), align macro math with `useOjonProfile()` targets, and cross-check insight figures against `deshi-foods.json`. |
| **U16** | **Pre-launch DB check:** Confirm `supabase/migrations/007_hide_sample_listings.sql` is applied to production before public traffic so `[SAMPLE] Fit Tiffin Mirpur` and `[SAMPLE] Coach Arafat` are hidden. | `supabase/migrations/007_hide_sample_listings.sql` | Run & verify `007` returns `0` active `[SAMPLE]%` rows in production (documented launch gate, do not delete source history). |

---

## 2. Atomic Implementation Phases (Plan 2: `2A` – `2D`)

Load these skills when relevant: `token-efficient-coding`, `frontend-design`, `security-review`, `e2e-testing`.

1. **Phase 2A — Lighter Shell, Optional Onboarding, One Sticky Bar & Branded 404**
   - Implement `U1` (`IntroExperience.tsx` optional, 19 areas, no sideways scroll, no `1350ms` wait), `U2` (single sticky bar at a time on `/kitchen/[slug]`, hide empty menu tabs, `13–14px` Bangla subtitles), `U3` (lighter header, nav micro-hints, reusable `<LockedBadge />`), and `U9` (`src/app/not-found.tsx`).
   - *Verify:* `npm run lint && npm run typecheck && npm run build` + Playwright `390x844` & `1440x900` (Light & Dark) confirming `/` opens immediately without blocking modal, single sticky bar on `/kitchen/[slug]`, and branded `/nonexistent-route` 404.
2. **Phase 2B — Duet-Audit Bug Fixes (`Ask Ojon`, Sync, Filters, A11y, Medical Tags & Grammar)**
   - Implement `U4` (remove `diabetic_friendly` / `Diabetic / Low-GI`), `U5` (`Ask Ojon` phrase ranking + `server-only`), `U6` (area sync), `U7` (`<= ৳130` budget filter), `U8` (honeypot a11y across 6 forms), `U10` (skeleton/instant states), `U14` (`day`/`days` + time ranges), and `U15` (tag counter, macro parity, insight numbers).
   - *Verify:* `npm test` (add targeted unit tests for `bhuna khichuri` ranking & `<= ৳130` budget filter) + `npm run typecheck && npm run build`.
3. **Phase 2C — Trust & Conversion Additions**
   - Implement `U11` (3-step `"How it works"` strip on `/`, `Report Kitchen` button + `POST /api/kitchens/[id]/report` + `supabase/migrations/009_kitchen_reports_and_trust.sql`, aggregate WhatsApp unlock counts per kitchen, dated `"Checked"` badges) and `U12` (simplified ~8-field Bangla/English `/list-your-kitchen` + allergen disclosure).
   - *Verify:* `npm test && npm run typecheck && npm run build` + Playwright verifying report flow (zero PII leak), unlock count badge, and simplified kitchen application submission.
4. **Phase 2D — HealthyBuddy Launch Gate, Safety Additions & Final QA**
   - Implement `U13` (`UPCOMING_FEATURE_FLAGS.healthyBuddy = false` default launch gate with `<LockedBadge />`, 18+ confirmation checkbox, 3-unique-report auto-hide in `buddy/service.ts`) and verify `U16` (`007_hide_sample_listings.sql` ready for production).
   - Run full regression: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`, plus a mobile viewport check simulating Facebook in-app WebView copy-number fallbacks in Light & Dark modes.

---

## 3. Copy-Paste Execution Prompt (For Helium Model — Plan 2)

```text
You are executing Plan 2 (`docs/MVP-EVOLUTION-PLAN-2.md`) for HealthyKhai (by Ojon) (`healthykhaibd.com`), AFTER Plan 1 (`docs/MVP-EVOLUTION-PLAN.md`) has already been completed.

First read `AGENTS.md`, `TASKS.md`, the last 2 entries of `PROGRESS.md`, and `docs/MVP-EVOLUTION-PLAN-2.md`. Follow `token-efficient-coding`, `frontend-design`, `security-review`, and `e2e-testing` skills.

Rules (non-negotiable):
1. Do NOT rework items already completed in `62417f9..dd6a01c` or Plan 1 (`docs/MVP-EVOLUTION-PLAN.md`).
2. Keep `AGENTS.md` invariants intact: zero `kitchen_contacts`/`coach_contacts` leakage, `import "server-only"` on server/admin/security/rate-limit modules, Zod validation, RLS enabled + `REVOKE ALL FROM PUBLIC, anon` on any new table (`009_kitchen_reports_and_trust.sql`), `>= 44x44px` mobile touch targets, zero horizontal overflow at `390x844`.
3. Use clear, plain English/Bangla naming (no forced slang, no em dashes, no unbacked medical tags like Diabetic/Low-GI, no rule-of-three slogans).
4. Work strictly one phase at a time (`2A` -> `2B` -> `2C` -> `2D`):
   - Locate exact lines with grep before editing large files (do not read 1,500+ line files in full unnecessarily).
   - Make minimal, surgical edits.
   - Run the phase's exact verification commands (`lint` / `typecheck` / `test` / `build` / Playwright Light & Dark at `390x844` and `1440x900`).
   - Stop after verifying Phase 2A and report exact results before continuing to Phase 2B (unless I tell you to run multiple phases continuously).

Start now with Phase 2A (`U1` optional onboarding + 19 areas + mobile overflow + no 1350ms delay, `U2` single sticky bar + hide empty tabs + 13-14px Bangla dish subtitles, `U3` lighter header + nav hints + `<LockedBadge />`, and `U9` branded `src/app/not-found.tsx`).
```
