# HealthyKhai (by Ojon) — Branding & Apple-Grade Design System

**Document ID:** `docs/01-BRANDING-DESIGN.md`\
**Version:** 1.0 (MVP Design Lock — Pre-Branding Finalization Draft)\
**Date:** December 17, 2026\
**Target Stack:** Next.js App Router + Tailwind CSS v4 + Framer Motion + shadcn/ui\
**Design North Star:** Apple Human Interface Guidelines (tactile clarity, generous breathing room, physics-based motion) fused with appetizing editorial food photography and warm, witty Dhaka Gen-Z Banglish culture.

---

## 1. Brand Architecture & Positioning

### 1.1 Dual-Layer Brand System

To win immediate trust in Dhaka Facebook groups on **January 1, 2027** while keeping the door wide open for fitness, coaching, and gear commerce later, we operate a clean two-layer identity:

| Layer | Name | Role | Domain / Handle Slot |
| :--- | :--- | :--- | :--- |
| **Marketplace Brand (Phase 1 Lead)** | **HealthyKhai** | Instant-clarity Dhaka healthy homemade meal marketplace. Zero explanation needed on cold Meta ads. | `healthykhaibd.com` · `[OFFICIAL_FB_PAGE_URL_TBD]` |
| **Health Engine & Future Parent Brand** | **Ojon** (`ওজন`) | Powers the viral onboarding (*"Apnar Ojon Koto?"*), lifestyle score (*"Ojon Check"*), and Phase 2–3 umbrella (*"HealthyKhai by Ojon"*). | `[OJON_SOCIAL_HANDLE_TBD]` |

### 1.2 Brand Positioning, Archetype & Personality Matrix

* **Positioning Statement:** For Dhaka's busy professionals, university/hostel students, gym-goers, and solo dieters who want clean daily homemade meals without restaurant oil or 25%–30% delivery markups, **HealthyKhai (by Ojon)** is the zero-commission hyper-local discovery and diet-matching platform that connects you directly to taste-checked neighborhood home kitchens—backed by verified meal-photo reviews and playful Banglish health tools.
* **Brand Archetype:** *The Smart, Gym-Going Dhaka Senior* — perceptive, practical, encouraging, and grounded in real local food culture (`bhat`, `dal`, `dim`, `murgir mangsho`, `cha`).
* **Brand Voice Spectrum:** Playful (never preachy) · Dhaka-native (never corporate) · Transparent on money/hygiene (never hyperbolic).
* **Core Attributes:** Playful, perceptive, transparent, appetizing, Dhaka-native, encouraging, effortless.
* **Explicitly Avoid:** Preachy diet lectures, body-shaming copy, sterile corporate portals, shady "lose 10kg in 7 days" slimming claims, and generic dark-mode SaaS templates.

### 1.3 Open Founder Placeholders (Confirm Before Production Lock)

Keep these exact tokens in code/config until finalized so no fake data ships:

* `[LOGO_SVG_TBD]` — Primary HealthyKhai wordmark + minimalist botanical-bowl icon + secondary Ojon emblem
* `[OFFICIAL_WHATSAPP_NUMBER_TBD]` — HealthyKhai official WhatsApp Business verification & support number (`+8801XXXXXXXXX`)
* `[COOP_AD_PRICE_TBD]` — Standard weekly kitchen contribution per Dhaka cluster (working baseline: ৳1,000/week)
* `[OFFICIAL_FB_PAGE_URL_TBD]` — Live Facebook Page & "Healthy Meals Dhaka" Group URLs
* `[DEMO_DISCOUNT_STANDARD_TBD]` — Minimum first-time demo box offer requested from kitchens (e.g., 10%–15% off or ৳20–৳30 flat off)
* `[FOUNDER_ADMIN_WHATSAPP_TBD]` — Admin alert & weekly kitchen report dispatch WhatsApp number (`+8801XXXXXXXXX`)
* `[BKASH_MERCHANT_OR_AGENT_PAYOUT_PROCESS_TBD]` — Confirmed manual payout account workflow for `৳100` HealthyWallet bKash/Nagad withdrawals

---

## 2. Voice, Tone & Production UI Microcopy Bank

### 2.1 Language Rules (Banglish + Bangla + English)

1. **Interactive Hooks & Gen-Z Engagement (Natural Dhaka Banglish):** Use warm Romanized Bangla where users expect personality (*"Apnar ojon koto?"*, *"Hostel-er tel-er khabar theke mukti!"*, *"Ajkei 1-ta demo box try koren"*). Avoid over-forcing awkward slang.
2. **Trust, Hygiene Disclaimers & Wallet Rules (Crystal-Clear English or Clean Bangla):** Never joke around money, food safety, or bKash withdrawals. Be 100% direct and transparent.
3. **Nutritional & Pricing Metrics (Compact English + BDT Symbol):** Always format prices as `৳180` (not `BDT 180.00`), calories as `520 kcal`, protein as `38g protein`, using `tabular-nums`.

### 2.2 Production Microcopy Bank (20 Ready-to-Ship Strings)

| Surface / Trigger | Exact UI Copy | UX Intent |
| :--- | :--- | :--- |
| **1. Hero Headline** | `Apnar ojon koto?` | Immediate pattern-interrupt hook (replaces boring "Find healthy food"). |
| **2. Hero Subheadline** | `Slider-ta ghurayen — 10 second-e apnar Dhaka area-r best homemade healthy kitchen ber kore dichi.` | Lowers friction; promises instant local payoff without login. |
| **3. Slider Reaction (`< 50 kg`)** | `Featherweight mode! Clean bulking + high-protein deshi meal lagbe naki?` | Playful, encouraging, zero skinny-shaming. |
| **4. Slider Reaction (`50–62 kg`)** | `Solid base! Lean muscle rakhben naki everyday clean eating?` | Relatable fitness framing. |
| **5. Slider Reaction (`63–75 kg`)** | `Dhaka classic zone — tel komay protein baralei game change!` | Culturally grounded, warm humor. |
| **6. Slider Reaction (`76–88 kg`)** | `Power build! Fat cut korben naki strength-er jonno clean fuel?` | Respectful, empowering (zero fat-shaming). |
| **7. Slider Reaction (`89–105 kg`)** | `Respect for starting today. Ekta tasty low-oil demo meal diyei shuru hok!` | Action-oriented, empathetic momentum. |
| **8. Slider Reaction (`105+ kg`)** | `Big goals start with one clean lunch. Amra apnar nearest kitchen khuje dichi.` | Supportive, dignified, zero judgment. |
| **9. Goal Selector Pills** | `Fat Loss (Tel Kom)` · `Gym & Muscle (High Protein)` · `Hostel / Budget Clean` · `Office Everyday Fit` | Speaks exact Dhaka personas in 2–4 words. |
| **10. Kitchen Card Demo Badge** | `First Demo: ৳150 · Save ৳30` | Creates immediate low-risk trial urgency. |
| **11. Locked Contact CTA** | `Reveal Kitchen WhatsApp & Demo Code` | Clear value exchange (unlocks both number + discount). |
| **12. WhatsApp Gate Sheet Title** | `Direct kitchen-e order korben?` | Frames verification as helping *them* order faster. |
| **13. WhatsApp Gate Reassurance** | `Shudhu apnar WhatsApp number din — kono password lagbe na, spam korbo na. Order-er por review dilei ৳10 wallet credit!` | Eliminates privacy hesitation + plants the review reward seed. |
| **14. Post-Reveal Success Banner** | `Unlocked! Demo Code: HK-MIR42. Kitchen-e message diye bolun "HealthyKhai theke ashchi".` | Drives clean attribution + instant action. |
| **15. Direct-Order Disclaimer** | `Direct Kitchen Order: HealthyKhai lists & taste-checks Dhaka home kitchens. Cooking, packaging, delivery, and bKash/Nagad/Cash payments are handled directly by the kitchen.` | Clear operational boundary right above the WhatsApp button. |
| **16. Review Reward Celebration** | `+৳10 Added to Your HealthyWallet! Aro ৳90 holei bKash withdraw — ba ajkei next kitchen-e voucher hishebe use korun.` | Nudges instant voucher redemption while honoring ৳100 bKash goal. |
| **17. Duplicate / Fraud Guard (Polite)** | `Ei kitchen-er jonno ei shoptah-er rewarded review dewa hoye geche! Apni chaire normal review dite paren — next reward 7 din por unlock hobe.` | Enforces anti-fraud cap politely without sounding accusatory. |
| **18. Empty Area State** | `Apnar area-te ekhono amader tasted kitchen add hoyni! Area-ta vote korun — 10 jon request korlei amra okhane kitchen onboard korbo.` | Turns empty state into a hyper-local demand-capture engine. |
| **19. Network / 4G Timeout Error** | `Network ektu slow lagche. Reload dite tap korun — apnar Ojon selection save kora ache.` | Reassures mobile users on spotty Dhaka 4G. |
| **20. New Year Urgency Strip (Dec 20–Jan 5)** | `Pore korbo bole 2026 shesh. Ajk 1-ta demo box try korun — Jan 1 theke nearest kitchen lock korun.` | Direct New Year FOMO conversion banner. |
| **21. FB In-App Browser Copy Fallback** | `WhatsApp link open na hole 1-tap-e Number ar Demo Code copy kore WhatsApp-e paste korun.` | Saves conversions when Android Facebook/Instagram in-app browsers block `wa.me` redirects. |
| **22. Slow 4G Meal Photo Fallback** | `Chobi load hocche... (Slow 4G mode: menu ar price agei dekhun)` | Keeps browsing usable before heavy food photos finish streaming. |

---

## 3. Visual Identity & Anti-AI-Slop Color System

### 3.1 Strictly Banned "AI Slop" Patterns

Every coding agent working on this repository MUST treat the following as **build-failing design defects**:

* **NO** generic indigo/violet/purple dark-mode SaaS palettes (`#6366f1`, `#8b5cf6`, `#0f172a` glowing neon cards).
* **NO** floating generic icon boxes in uniform 3-column "Features" grids or emojis used as UI icons (`🚀`, `✨`, `🔥`, `💡`) — use crisp **Lucide SVG icons** (`strokeWidth={1.75}`) with explicit `aria-hidden="true"` on decorative icons and `aria-label` on icon-only controls.
* **NO** pure `#000000` black text on pure `#FFFFFF` backgrounds (feels sterile and unappetizing for food), and no cards nested inside cards inside cards.
* **NO** heavy drop shadows (`shadow-2xl` everywhere) — use ultra-subtle hairline borders and layered translucent elevation like iOS/macOS.
* **NO** walls of unformatted text, decorative buttons that do nothing, or full-page login walls before the user explores kitchens.
* **NO** AI copywriting clichés (`"it's not X, it's Y"`, `"no X, no Y, no Z"`, `"unlock your potential"`, `"seamless experience"`).

### 3.2 Semantic Color Tokens (Light-First Organic Alabaster)

Food looks best on **warm porcelain paper** with fresh botanical greens and roasted citrus warmth.

| Token Name | Hex / Value | Usage | Contrast Check |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#FAF9F6` | Main page background (Warm Alabaster Paper) | Base surface |
| `--bg-surface` | `#FFFFFF` | Elevated kitchen cards, diet plan sheets | Crisp lift over `#FAF9F6` |
| `--bg-glass` | `rgba(255, 255, 255, 0.78)` | Sticky header, mobile bottom tab bar, reveal bottom sheet (`backdrop-filter: blur(20px)`) | Frosted Apple glass |
| `--bg-subtle` | `#F2F1EC` | Pill tracks, slider rails, secondary chips | Subtle tactile recess |
| `--ink-primary` | `#111815` | Primary headings, prices, body copy (Deep Forest Charcoal) | **16.8:1** on `#FAF9F6` (AAA) |
| `--ink-secondary` | `#4B5953` | Subtitles, kitchen descriptions, meta tags | **7.1:1** on `#FAF9F6` (AAA) |
| `--ink-muted` | `#6B7872` | Timestamps, helper captions, disabled states | **4.6:1** on `#FFFFFF` (AA) |
| `--brand-emerald` | `#0F766E` | Primary CTA buttons, active tabs, verified badges | **5.4:1** with `#FFFFFF` text (AA) |
| `--brand-emerald-deep` | `#064E3B` | Hover states, gradient anchor, dark accent badges | **9.7:1** with `#FFFFFF` text (AAA) |
| `--brand-mint` | `#10B981` | Positive habit progress, protein rings, wallet credit pills | Accent / large UI |
| `--brand-mint-soft` | `#ECFDF5` | Verified badge fills, positive toast backgrounds | Soft tint (`#065F46` text = 7.4:1) |
| `--accent-terracotta` | `#EA580C` | Demo Discount ribbons, New Year FOMO badges, calorie fire highlight | Appetite warmth |
| `--accent-turmeric` | `#D97706` | Star ratings (`4.8 ★`), top-rated accents | High-legibility warm gold |
| `--accent-apricot-soft` | `#FFF7ED` | Demo offer highlight surfaces (`#9A3412` text = 7.2:1) | Soft warm highlight |
| `--border-hairline` | `rgba(17, 24, 21, 0.08)` | Card edges, dividers, input borders | Apple-clean precision |
| `--status-danger` | `#DC2626` | Hygiene warning flags, validation errors | **4.8:1** on `#FFFFFF` (AA) |

### 3.3 Curated Gradient Library (Intentional, Never Muddy)

Use gradients as **focal punctuation** (hero headlines, big numeric readouts, progress rings, and ambient top-of-page washes)—never on every button or paragraph.

1. **Signature Display Text Gradient (`--grad-ojon-text`):**
   * `linear-gradient(135deg, #064E3B 0%, #0F766E 48%, #EA580C 100%)`
   * Apply via `bg-clip-text text-transparent` ONLY on the hero display headline (*"Apnar ojon koto?"*), the live `72 kg` readout, and the Ojon Health Score number.
2. **Organic Daylight Mesh (`--grad-hero-mesh`):**
   * Subtle radial ambient light behind the hero widget so `#FAF9F6` feels alive like an Apple product launch page:
   * `radial-gradient(circle at 15% 10%, rgba(16, 185, 129, 0.10) 0%, transparent 45%), radial-gradient(circle at 88% 18%, rgba(234, 88, 12, 0.08) 0%, transparent 42%)`
3. **Vitality Ring & Primary CTA Sheen (`--grad-vitality`):**
   * `linear-gradient(135deg, #0F766E 0%, #059669 100%)`
   * Used on primary WhatsApp Reveal CTAs and the Apple Health protein progress arc.

---

## 4. Typography & Ready-to-Paste Next.js + Tailwind v4 Config

### 4.1 Font Pairing & Scale

* **Display & Headings (English/Banglish):** **`Plus Jakarta Sans`** (`600`, `700`, `800`, tight letter-spacing `-0.03em`) as primary display font, with **`Bricolage Grotesque`** (`700`, `800`) approved for editorial Story Card / campaign headline accents when loaded dynamically on `/ojon`.
* **Body & UI Controls:** **`DM Sans`** (`400`, `500`, `600`, `700`) — ultra-clean readability on budget Android screens, base size `>= 16px` (`1rem`), line-height `1.5`.
* **Bangla Script Fallback & Dedicated Bangla UI:** **`Hind Siliguri`** (`400`, `500`, `600`, `700`) — matches `DM Sans` x-height cleanly so mixed Banglish/Bangla sentences never look jagged. Always enforce `line-height >= 1.55` on Bangla/Banglish text so Bengali *matra* and vowel signs (*kar/fala*) never clip.
* **Numbers (`kg`, `kcal`, `৳`, `★`):** Always apply `font-variant-numeric: tabular-nums` (`.tnum`) so interactive sliders and price filters stay rock-steady without horizontal jitter.

### 4.2 Copy-Paste `src/app/layout.tsx` Font Loader

```tsx
// Load display, UI, and Bangla fonts via next/font/google to guarantee zero layout shift on Dhaka 4G networks.
import { Plus_Jakarta_Sans, DM_Sans, Hind_Siliguri } from "next/font/google";

export const fontDisplay = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

export const fontSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const fontBangla = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bangla",
  display: "swap",
});
```

### 4.3 Copy-Paste `src/app/globals.css` (Tailwind v4 `@theme` + Design Tokens)

```css
@import "tailwindcss";

@theme inline {
  /* Typography */
  --font-display: var(--font-display), var(--font-bangla), system-ui, sans-serif;
  --font-sans: var(--font-sans), var(--font-bangla), system-ui, sans-serif;
  --font-bangla: var(--font-bangla), system-ui, sans-serif;

  /* Core Organic Palette */
  --color-canvas: #FAF9F6;
  --color-surface: #FFFFFF;
  --color-subtle: #F2F1EC;
  --color-ink: #111815;
  --color-ink-secondary: #4B5953;
  --color-ink-muted: #6B7872;

  /* Brand Vitality & Appetite Accents */
  --color-emerald-brand: #0F766E;
  --color-emerald-deep: #064E3B;
  --color-mint-brand: #10B981;
  --color-mint-soft: #ECFDF5;
  --color-terracotta: #EA580C;
  --color-turmeric: #D97706;
  --color-apricot-soft: #FFF7ED;
  --color-danger: #DC2626;

  /* Radii (Apple Squircle-Inspired Soft Geometry) */
  --radius-card: 1.5rem;      /* 24px */
  --radius-sheet: 1.75rem;    /* 28px */
  --radius-pill: 9999px;
}

:root {
  --bg-glass: rgba(255, 255, 255, 0.78);
  --border-hairline: rgba(17, 24, 21, 0.08);
  --grad-ojon-text: linear-gradient(135deg, #064E3B 0%, #0F766E 48%, #EA580C 100%);
  --grad-vitality: linear-gradient(135deg, #0F766E 0%, #059669 100%);
  --grad-hero-mesh:
    radial-gradient(circle at 15% 10%, rgba(16, 185, 129, 0.10) 0%, transparent 45%),
    radial-gradient(circle at 88% 18%, rgba(234, 88, 12, 0.08) 0%, transparent 42%);
}

/* Signature display gradient text — reserve strictly for hero headlines & score numbers */
.text-ojon-gradient {
  background-image: var(--grad-ojon-text);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

/* Apple-style frosted glass surface */
.surface-glass {
  background: var(--bg-glass);
  backdrop-filter: blur(20px) saturate(160%);
  -webkit-backdrop-filter: blur(20px) saturate(160%);
  border: 1px solid var(--border-hairline);
}

/* Enforce tabular numbers on sliders, prices, and nutrition readouts */
.tnum {
  font-variant-numeric: tabular-nums;
}

/* Cushion Bengali matra & vowel signs inside pills, badges, and buttons */
.bangla-safe {
  line-height: 1.55;
}
```

---

## 5. Motion Physics, Component Architecture & React Performance

### 5.1 Framer Motion Physics & Performance Rules (`src/lib/motion.ts`)

Keep all transitions GPU-composited (`transform`, `opacity`, `clip-path`, SVG `pathLength` only — never animate `width` or `height`) and honor `prefers-reduced-motion` via `<MotionConfig reducedMotion="user">` at the app root.

* **Bundle Discipline (`LazyMotion` + `m`):** Wrap the client shell in `<LazyMotion features={domAnimation} strict>` and import `m` from `framer-motion` (never full `motion`) to cut animation JS by ~40% and stay inside the `< 150KB` gzipped budget.
* **Zero-Rerender Dial Tracking (`useMotionValue` + `useTransform`):** The *"Apnar Ojon Koto?"* weight dial updates ruler offset and progress indicator via `useMotionValue` / `useTransform` so dragging across `38–130 kg` runs at 60fps on mid-range Androids without triggering React component re-renders on every pixel move.
* **Stable Variants & Layout Guards:** Hoist `variants` objects outside React components, use `whileTap` / `whileHover` instead of manual pointer state handlers, add `layout="position"` + `layoutDependency` on morphing reveal sheets to avoid unnecessary layout measurements, and wrap swapped reaction pills in `<AnimatePresence mode="wait">` with unique keys.

```ts
// Apple-inspired physics constants tuned for snappy 60fps feedback on mid-range Android devices.
export const APPLE_SPRING = {
  type: "spring" as const,
  stiffness: 320,
  damping: 30,
  mass: 0.85,
};

export const SNAPPY_PILL = {
  type: "spring" as const,
  stiffness: 460,
  damping: 34,
};

export const SHEET_SPRING = {
  type: "spring" as const,
  stiffness: 340,
  damping: 34,
  mass: 0.9,
};

export const FADE_UP_ITEM = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] },
  },
};
```

### 5.2 Blueprints for the 6 Signature MVP Components

| Component | Visual & Layout Spec | Interaction & Motion Detail |
| :--- | :--- | :--- |
| **1. "Apnar Ojon Koto?" Weight Dial Hero** | Full-bleed daylight mesh card on `#FAF9F6`. Giant `56px–72px` gradient number (`72 kg` in `tnum`) centered above a tactile horizontal ruler slider (`38 kg` to `130 kg`) with subtle vertical tick marks every 1 kg and taller marks every 5 kg. | Dragging smoothly updates the kg number with `SNAPPY_PILL`, swaps the Banglish micro-reaction pill via `AnimatePresence` (`mode="wait"`), and triggers instant subtle haptic tick (`navigator.vibrate?.(6)` on supported Android browsers). 2 quick pill rows below (Goal + Dhaka Area) filter the kitchen grid live with zero page reload. |
| **2. Translucent iOS Bottom Tab Bar (Mobile)** | Fixed bottom floating dock (`bottom-3 inset-x-3`, `rounded-full`, `surface-glass`, height `64px`, min touch target `44x44px`). 5 tabs: **Explore**, **Diet**, **Calories**, **Ojon**, **Wallet**. | Shared active pill indicator slides seamlessly between tabs using Framer Motion `layoutId="active-nav-pill"`. Desktop (`>= 768px`) shifts smoothly into a clean frosted top bar. |
| **3. Editorial Kitchen Discovery Card** | Rounded `24px` white card (`1px solid var(--border-hairline)`), top `16:10` real food photo with a frosted top-left badge (`HealthyKhai Tasted`) and warm apricot bottom-left demo pill (`Demo ৳150`). Below photo: Kitchen name, Dhaka areas, star rating (`4.8 ★ (24)`), macro tag pills (max 3), and single crisp price anchor (`From ৳140/meal`). | Gentle tactile press (`whileTap={{ scale: 0.985 }}`) on mobile; subtle upward float (`y: -3`) on desktop hover. Zero cluttered borders or 8-line text blocks. |
| **4. Glassmorphic WhatsApp Reveal Sheet** | Mobile bottom sheet (`rounded-t-[28px]`, top drag handle, `surface-glass` backdrop). Shows Kitchen Name, Demo Discount preview, `+880 1` pre-filled numeric input, and Direct-Order Disclaimer. | Enters with `SHEET_SPRING`; drag-down-to-dismiss enabled. On successful verification, card morphs cleanly (`layout`) into the **Unlocked State**: displays direct `Open WhatsApp` emerald button, 1-tap copyable `Demo Code`, and subtle green confirmation pulse. |
| **5. Apple Health Macro & Ojon Rings** | Dual concentric SVG rings (`strokeLinecap="round"`) on a clean white card: outer emerald-mint ring for **Daily Protein Target**, inner terracotta-turmeric ring for **Calorie Budget**, center `tnum` readout. | Strokes draw smoothly from `pathLength: 0` -> target ratio using `APPLE_SPRING` when entering viewport (`once: true`). |
| **6. Shareable "Dhaka Health Score" Card** | Dedicated `9:16` vertical story preview inside the Ojon Profile tab featuring the user's playful stats (e.g., *Ojon Score 78/100 · 3 Cha/Day · 25 Push-ups · Mirpur Clean Eater*), subtle daylight mesh, and `healthykhaibd.com` footer watermark. | 1-tap **"Download for Story"** button renders clean high-DPI PNG client-side so users share their playful Banglish health card on Instagram/Facebook Stories—driving free viral referrals. |

---

### 5.3 Component Sourcing (21st.dev / shadcn/ui) & React Performance Guardrails

1. **21st.dev & shadcn/ui Anti-Slop Refactoring:** When adapting UI patterns from shadcn/ui or 21st.dev Magic MCP (`Dialog`, `Drawer`, `Tabs`, `Badge`), **never** paste raw colors or styles unmodified:
   * Replace hardcoded hexes with project tokens (`bg-canvas`, `bg-surface`, `text-ink`, `bg-emerald-brand`, `border-hairline`).
   * Normalize imports to `@/components/ui/*` and enforce strict TypeScript prop interfaces (zero `any`).
   * Strip decorative pills, extra borders, and unrequested wrapper cards so every element earns its space.
2. **React & Next.js Performance Rules:**
   * Avoid barrel file imports that bloat client chunks; dynamically import heavy client tools (`html-to-image` Story Card exporter, file previewers) via `next/dynamic({ ssr: false })`.
   * Keep Server Components as the default for `/`, `/dhaka/[area]`, and `/kitchen/[slug]` so zero unnecessary client JS ships for static discovery content, and serialize only public `PublicKitchenDTO` fields across the RSC boundary.
   * Use `Promise.all()` for independent server queries (kitchen profile + menu items + approved reviews) to eliminate request waterfalls.

---

## 6. Responsive, Dhaka 4G Media & Accessibility Guardrails

1. **Design for `390x844` First:** Over 90% of Dhaka Facebook/Instagram ad clicks arrive on mobile in-app browsers. Every interactive flow (weight slider, area filter, WhatsApp reveal sheet, photo review upload) MUST be tested and perfected at `390px` width before desktop (`1440x900`) layout refinement, with **zero horizontal overflow**.
2. **Thumb-Zone Ergonomics:** Place primary CTAs (*Reveal Kitchen WhatsApp & Demo Code*, *Submit Verified Review*, *Filter Area*) inside the lower 40% thumb-reach zone on mobile viewports.
3. **Touch Targets & Spacing:** Enforce minimum **`44x44px`** hit areas and **`>= 8px` spacing** between adjacent interactive pills, slider handles, close buttons, and bottom tabs so mobile taps never misfire.
4. **Bangla Line-Height Cushion:** Set `line-height: 1.55` on Bangla/Banglish body text and pills (`.bangla-safe`) so Bengali *matra* and vowel signs (*kar/fala*) never clip vertically.
5. **Fast-First Media & Slow 4G Fallback:** Every food photo requires explicit `aspect-[16/10]` containers (`CLS < 0.1`), **WebP/AVIF** primary delivery via `next/image` / Cloudinary with **JPEG fallback** for older Android WebViews, `loading="lazy"` below the fold, and warm-sand shimmer skeletons (`#EFECE6`) with graceful text-first fallback if images time out on 3G/4G.
6. **WCAG Contrast, Focus & Keyboard Accessibility:** Keep body text `>= 16px`, maintain `>= 4.5:1` text contrast (verified in §3.2), preserve visible `focus-visible:ring-2` focus rings on all controls, pair color indicators with text/icons (never color alone), and provide visible `<label>` elements plus inline field errors near inputs.