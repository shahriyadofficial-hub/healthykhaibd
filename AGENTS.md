# HealthyKhai (by Ojon) — Global AI Agent Constitution (`AGENTS.md`)

> **Repo Setup (Windows & POSIX):** This blueprint lives at `context/agents (1).md` in the planning workspace. When initializing the Next.js Git repository (`T-01`), copy it to the repo root as `AGENTS.md` and mirror it to `CLAUDE.md` (on Windows PowerShell: `Copy-Item "context\agents (1).md" "AGENTS.md"; Copy-Item "AGENTS.md" "CLAUDE.md"`; on macOS/Linux/WSL: `ln -s AGENTS.md CLAUDE.md`), alongside `TASKS.md` (`context/tasks.md`), `PROMPT.md` (`context/prompt.md`), `PROGRESS.md`, and `docs/` (`context/*.md`). Every Antigravity session, Ralph loop iteration, and PR agent MUST obey these rules without exception.

---

## 1. Mission & Non-Negotiable Product Boundaries

We are building **HealthyKhai** (`healthykhaibd.com`, powered by the interactive **Ojon** health engine)—an asset-light, zero-commission healthy homemade meal marketplace for Dhaka launching **January 1, 2027**.

1. **Zero Delivery & Zero Payment Escrow (Phase 1):** Never build cart checkout, rider tracking, or payment gateways. Buyers pay kitchens directly via bKash, Nagad, or COD. Keep the Direct Kitchen Order disclaimer visible on kitchen pages, reveal sheets, and `/list-your-kitchen`.
2. **Zero-Wall Discovery -> WhatsApp-Gated Reveal:** Public browsing (`/`, `/dhaka/[area]`, `/kitchen/[slug]`, `/diet`, `/calories`, `/ojon`) MUST work without login. Trigger WhatsApp verification *only* when unlocking kitchen/coach contacts, submitting reviews, saving cloud diet plans, or redeeming wallet credits.
3. **Preserve Future Modularity:** Keep all domain logic strictly inside `src/modules/<domain>/` (`auth`, `kitchens`, `ojon-profile`, `reviews-wallet`, `diet-engine`, `calories`, `admin`). Never break or delete `src/modules/_future_stubs/` (`fitness-roadmap`, `gym-partners`, `store`).
4. **Never Invent Founder Data:** Preserve `[LOGO_SVG_TBD]`, `[OFFICIAL_WHATSAPP_NUMBER_TBD]`, `[COOP_AD_PRICE_TBD]`, `[OFFICIAL_FB_PAGE_URL_TBD]`, and `[DEMO_DISCOUNT_STANDARD_TBD]` until the founder supplies real values.

---

## 2. Single-Task Session Discipline (Multi-Session & Ralph Loop Contract)

To prevent context rot and survive 5-hour API rate limits cleanly:

1. **Boot Sequence (Always First):** Read `AGENTS.md`, `TASKS.md`, and the last 2 entries of `PROGRESS.md`.
2. **One Atomic Task Only:** Pick the **first unchecked `- [ ]` task** in `TASKS.md` (`T-01` through `T-25` for Phase 1 MVP; unless the user explicitly names a Task ID). Read *only* the `/docs/*.md` sections cited by that task. Do **not** touch files outside that task's scope or refactor unrelated modules.
3. **Branch Per Task:** Work on `feat/<task-id>-<short-slug>` (never commit directly to `main`).
4. **Live Docs & Workspace Skills First:** Before writing Next.js App Router (`15/16` — note Next.js 16 uses `proxy.ts` if proxy/middleware is added), Tailwind CSS v4, Framer Motion, shadcn/ui, or Supabase code, verify current API syntax via **Context7 MCP** and **shadcn MCP** (`npx -y shadcn@latest mcp`)—never rely on stale memory. Follow installed workspace skills in `.agents/skills/` (`karpathy-guidelines`, `frontend-design`, `react-best-practices`, `nextjs-turbopack`, `security-review`, `e2e-testing`, `seo-aeo-best-practices`, `web-design-guidelines`) plus global `supabase` / `supabase-postgres-best-practices`.
5. **Clean Exit Only After Verification:** Never mark a task `[x]` unless all required verification commands pass.

---

## 3. Anti-AI-Slop Apple UI Constitution (`docs/01-BRANDING-DESIGN.md`)

Every screen must feel like **Apple Health meets Kinfolk editorial food photography with warm Dhaka Banglish wit**.

### Strictly Banned (Treat as Build-Failing Defects)

* **NO** generic dark-mode indigo/purple/violet SaaS palettes (`#6366f1`, `#8b5cf6`, neon glowing borders).
* **NO** uniform 3-column generic icon-box feature grids or stock emoji bullet lists (`🚀`, `✨`, `🔥`).
* **NO** pure `#000000` black text or heavy `shadow-2xl` everywhere; use hairline borders (`rgba(17, 24, 21, 0.08)`) and frosted glass (`surface-glass`).
* **NO** robotic corporate copy; use authentic, supportive, zero-body-shaming Dhaka Banglish/Bangla microcopy from `docs/01-BRANDING-DESIGN.md`.

### Required Design Invariants

* **Palette:** Warm Alabaster canvas (`#FAF9F6`), Porcelain surface (`#FFFFFF`), Deep Forest Ink (`#111815`), Botanical Emerald (`#0F766E`), Crisp Mint (`#10B981`), Roasted Terracotta (`#EA580C`). Reserve `.text-ojon-gradient` strictly for hero display headlines and big score/weight numbers.
* **Typography:** `Plus Jakarta Sans` (display), `DM Sans` (body), `Hind Siliguri` (Bangla, `line-height >= 1.55` so Bengali matra never clips). Always apply `.tnum` (`tabular-nums`) on kg, kcal, protein, and `৳` prices.
* **Motion & Dhaka 4G Performance:** Use `<LazyMotion features={domAnimation} strict>` and physics tokens from `src/lib/motion.ts`. Animate only `transform` and `opacity` (60fps on budget Android). Dynamically import heavy libraries (`html-to-image`).
* **Mobile-First `390x844`:** Design and verify at `390px` width first. Every interactive control must have a minimum `44x44px` touch target. Always provide both `Open WhatsApp` AND `1-Tap Copy Phone + Copy Demo Message` fallbacks for Facebook/Instagram in-app browsers.

---

## 4. Engineering, Security & Anti-Fraud Invariants (`docs/03-TRD.md`, `04`, `06`)

1. **Zero Contact Leakage:** `kitchen_contacts` and `coach_contacts` have **zero** public RLS read policies and `REVOKE ALL` from `anon` and `authenticated`. Contacts may ONLY be fetched via the `reveal_contact_and_log` `SECURITY DEFINER` Postgres RPC (`SET search_path = ''`) invoked by server `service_role`. Public queries MUST use explicit column projections (`PublicKitchenDTO`)—never `SELECT *` on joined tables. Verify raw SSR HTML and RSC payloads contain zero kitchen phone numbers before reveal.
2. **Server-Only Isolation:** Keep `import "server-only"` at the top of `src/lib/supabase/admin.ts`. Never expose `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, or `WEBHOOK_SHARED_SECRET` (`X-HK-Webhook-Secret`) to client components or `NEXT_PUBLIC_*` vars.
3. **Strict Input & Phone Normalization:** Validate every API Route Handler and Server Action with **Zod**. Normalize all Bangladeshi phone inputs (including Bengali digits `০-৯`) via `src/lib/bd-phone.ts` into canonical `+8801[3-9]XXXXXXXX`.
4. **Immutable Wallet Ledger & Anti-Fraud:**
   * Never add a mutable `balance` column to `users` or let clients write `wallet_ledger` (`trg_wallet_ledger_immutable` enforces append-only).
   * Enforce magic-byte file inspection (`JPEG/PNG/WebP/PDF`), client Canvas EXIF stripping + server `APP1` EXIF guard, `photo_sha256` uniqueness, and `submit_review_with_reward` / `check_review_reward_eligibility` RPC (max 1 rewarded review/kitchen/7d, max 3/week/user, zero self-reviews).
   * Route all voucher (`>= ৳20`) and bKash/Nagad payout (`>= ৳100`) debits strictly through the advisory-locked `request_wallet_redemption` Postgres RPC (`pg_advisory_xact_lock` + `SELECT ... FOR UPDATE`).
5. **Private Uploads:** Store receipts and user diet plans exclusively in `private-uploads` and serve them only via `60-second` server-generated signed URLs after verifying owner or `admin` role.
6. **TypeScript & Code Quality:** `strict: true`, zero `any` (use `unknown` + Zod narrowing), zero suppressed ESLint errors without an explicit justifying comment.

---

## 5. Explanatory Code Commenting Standard

Write comments for future engineers and autonomous sessions—explain **intent, security assumptions, and business rules**, never obvious syntax:

* **Module Header (Required):** Top 2–3 lines of every service, API route, and complex component stating its purpose and the `/docs` section it implements.
* **JSDoc (Required):** Document every exported function in `src/modules/*/service.ts` and `src/lib/*.ts` (inputs, return shape, error codes).
* **Inline "Why" Comments (Required):** Explain non-obvious constraints—e.g., *why* `pg_advisory_xact_lock` is used, *why* Bengali digits are normalized, *why* a copy-number fallback exists for Facebook Android in-app browsers, or *why* `kitchen_contacts` is fetched via service role only after logging `lead_reveals`.

---

## 6. Mandatory Pre-Commit Verification & Session Handoff

Before finishing any session, run these checks in order:

```bash
npm run lint
npm run typecheck
npm run build
```

* **For UI tasks:** Open the running app via **Playwright MCP** at `390x844` (mobile) and `1440x900` (desktop); verify zero console errors, zero hydration mismatches, zero horizontal overflow, and confirm the task's acceptance criteria (`docs/08-QA-AND-BUGFIX-PLAYBOOK.md`).
* **For DB/API tasks:** Run unit/integration tests (`npm test`) and verify RLS policies via **Supabase MCP** (once the user installs & authenticates `antigravity-plugins-partners/plugin/supabase`) or live SQL/`curl` checks (`docs/09-DEPLOYMENT-RUNBOOK.md`) when migrations change.

### Required `PROGRESS.md` Append Format (Run Before Final Commit)

Mark the completed task `[x]` in `TASKS.md`, append this exact block to `PROGRESS.md`, commit with `feat(T-XX): <concise summary>`, and stop cleanly:

```markdown
## [YYYY-MM-DD] T-XX — <Task Title>
- **Branch:** `feat/T-XX-...`
- **Status:** Completed & Verified (`lint`, `typecheck`, `build`, Playwright/tests green)
- **Files Created/Modified:** `path/to/file1.ts`, `path/to/file2.tsx`
- **Key Decisions / Gotchas:** <1–2 concise bullets for the next session>
- **Next Unchecked Task:** `T-YY`
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
