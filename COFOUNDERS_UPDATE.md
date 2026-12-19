# Cofounder's Update — Audit & Launch Hardening

- **Source:** `healthykhai-audit-launch-hardening.patch` (5 commits, authored by `taiyabrahman369` on `2026-12-18`)
- **Branch note:** No separate branch existed on `origin` (only `origin/main`, while local `feat/T-26`..`feat/T-34` branches were already merged). All 5 commits from the uploaded patch were applied directly onto `main` on top of `0b859a2`.
- **Scope:** 5 commits covering launch safety locks, plain/kind user-facing copy, dark-mode color token migration, dark-mode green-badge contrast fixes, and `server-only` hardening.

---

## Summary of Commits Applied

| Commit | Title | Files Changed |
| --- | --- | --- |
| `62417f9` | Phase 0: lock wallet and diet, require WhatsApp verification, fix launch promise | 24 files (`+225 / -202`) |
| `97e1e5b` | Phase 2: plain, kind copy and no developer text | 15 files (`+38 / -39`) |
| `f5dd1ef` | Phase 1: move hard-coded colours to theme tokens so dark mode stays readable | 39 files (`+515 / -503`) |
| `7ab96ab` | Fix dark-mode contrast of green text on soft green surfaces | 14 files (`+25 / -25`) |
| `ab988c9` | Phase 6: mark rate limiter and upload inspector as server-only | 2 files (`+2 / -0`) |

---

## What Changed in Detail

### 1. Phase 0 — Launch Safety Locks, Auth Hardening & Promise Alignment (`62417f9`)
- **WhatsApp verification default:** Updated `.env.example` and `src/modules/auth/service.ts` so `AUTH_MODE` defaults to `whatsapp_inbound`. `instant_soft_verify` is now dev-only and ignored in Vercel production (`VERCEL_ENV === "production"`).
- **Locked Wallet & Diet features:** Added `walletRewards: false` and `dietPlan: false` to `UPCOMING_FEATURE_FLAGS` in `src/lib/feature-flags.ts`.
  - API routes `/api/wallet`, `/api/wallet/redeem`, `/api/diet/generate`, and `/api/diet/upload` now return `HTTP 423 Locked` (`FEATURE_LOCKED_UPCOMING`, `Cache-Control: no-store`).
  - Pages `/diet` and `/wallet` now render the new `src/components/LockedFeatureNotice.tsx` ("Coming soon") view.
- **Navigation & copy cleanup:** Updated `TopNav.tsx`, `BottomNav.tsx`, `admin/page.tsx`, `review/[kitchenSlug]/page.tsx`, `RegisterSheet.tsx`, `ReviewFeed.tsx`, `OjonProfilePageClient.tsx`, and `ReviewFormModal.tsx` to remove premature wallet/reward claims and links.
- **Launch pricing promise:** Replaced `"Commission forever"` in `src/app/list-your-kitchen/page.tsx` with the free-until-Feb-2027 offer.
- **Sample listing deactivation migration:** Added `supabase/migrations/007_hide_sample_listings.sql` (non-destructive: sets `is_active = false` for `[SAMPLE]%` kitchens and coaches).
- **Unit tests:** Added `src/lib/__tests__/feature-locks.test.ts`, `src/modules/auth/__tests__/auth-mode.test.ts`, and updated `src/modules/_future_stubs/__tests__/upcoming-flows.test.ts` and `vitest.config.ts`.

### 2. Phase 2 — Plain, Kind Copy & No Developer Text (`97e1e5b`)
- Rewrote nudges in `src/modules/calories/nudges.ts` without slang and stopped showing missed-protein messages to new users.
- Removed rule-of-three intro line, `"no cap"`, and Gen-Z prompt tone across `src/app/api/ojon/ask/route.ts`, `src/modules/ojon-profile/ask-service.ts`, `src/modules/ojon-profile/components/IntroExperience.tsx`, and `src/modules/ojon-profile/streaks.ts`.
- Removed internal/developer labels (`"Phase 2 (Locked in MVP)"`, `"Master AI Prompt"`) and unsupported belly-fat claims in admin, seller portal, subscription preview, diet builder, and ad pool components.
- Cleaned up prose em dashes and empty-value dashes across UI copy (`offline/page.tsx`, `NotificationSheet.tsx`, `OjonProfilePageClient.tsx`, `ReviewFormModal.tsx`, `AdPoolLedger.tsx`, `SmartDietBuilder.tsx`, `deshi-blueprint.ts`).

### 3. Phase 1 — Theme Token Migration for Dark Mode (`f5dd1ef`)
- Added soft and ink tokens for danger/warn states in `src/app/globals.css` for both light and dark modes.
- Replaced ~500 hard-coded hex and `rgba(...)` utility colors across 38 app pages and module components with semantic theme tokens so dark mode remains readable.
- Intentionally left exported share cards and OG images on fixed colors.

### 4. Dark-Mode Green Badge Contrast Fix (`7ab96ab`)
- Updated 14 components/pages (25 occurrences) so green text on soft green surfaces (`bg-mint-soft`) uses `text-emerald-badge` instead of `text-emerald-brand` for proper dark-mode contrast.

### 5. Phase 6 — Server-Only Guards (`ab988c9`)
- Added `import "server-only";` to the top of `src/lib/file-security.ts` and `src/lib/rate-limit.ts` to guarantee they cannot be accidentally bundled into client code.

---

## Required Post-Deploy Follow-Ups

1. **Supabase migration `007`:** Run `supabase/migrations/007_hide_sample_listings.sql` against the production Supabase database when ready to hide `[SAMPLE]` seed kitchens and coaches.
2. **Vercel env check:** Confirm `AUTH_MODE=whatsapp_inbound` (or unset, since it is now the default) and ensure the WhatsApp webhook env vars (`WEBHOOK_SHARED_SECRET`, etc.) are configured in Vercel before announcing live sign-ins.
