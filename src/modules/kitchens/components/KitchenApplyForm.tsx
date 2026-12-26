/**
 * Interactive public kitchen self-onboarding form (`/list-your-kitchen`).
 * Captures Dhaka coverage areas, diet styles, delivery slots, pricing & owner-defined
 * Demo Offer, 1–3 starter menu items, locked owner WhatsApp contact (ASCII & Bengali digits),
 * and mandatory acceptance of the 1-Page Kitchen Responsibility Acknowledgment.
 *
 * Implements docs/02-PRD.md (Story 6.1, §4), docs/01-MARKET-RESEARCH-AND-GROWTH-STRATEGY.md (§2),
 * docs/01-BRANDING-DESIGN.md (§3–§5), and AGENTS.md (§1.1, §3–§5).
 */
"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { trackEvent } from "@/lib/analytics";
import { formatBdPhoneLocal, parseBdPhone } from "@/lib/bd-phone";
import { EASE_OUT_APPLE, SPRING_APPLE, TAP_SCALE } from "@/lib/motion";
import {
  DHAKA_AREAS,
  type DhakaAreaOption,
} from "@/modules/ojon-profile/calculations";
import {
  kitchenApplySchema,
  type KitchenDeliverySlotValue,
  type KitchenDietTagValue,
  type MenuItemCategoryValue,
} from "@/modules/kitchens/schemas";

interface ClusterGroup {
  readonly id: string;
  readonly label: string;
  readonly areas: readonly DhakaAreaOption[];
}

const CLUSTER_LABELS: Readonly<Record<string, string>> = {
  cluster_dhanmondi: "Dhanmondi, Mohammadpur & West",
  cluster_mirpur: "Mirpur & Kazipara",
  cluster_gulshan: "Gulshan, Banani & North-East",
  cluster_uttara: "Uttara & Nikunja",
  cluster_central: "Motijheel, Khilgaon & Central",
  cluster_bd_cities: "Outside Dhaka (Major Cities)",
};

const CLUSTER_ORDER = [
  "cluster_dhanmondi",
  "cluster_mirpur",
  "cluster_gulshan",
  "cluster_uttara",
  "cluster_central",
  "cluster_bd_cities",
] as const;

const DHAKA_CLUSTER_GROUPS: readonly ClusterGroup[] = CLUSTER_ORDER.map(
  (clusterId) => ({
    id: clusterId,
    label: CLUSTER_LABELS[clusterId] ?? clusterId,
    areas: DHAKA_AREAS.filter((area) => area.clusterId === clusterId),
  })
);

const DIET_TAG_OPTIONS: ReadonlyArray<{
  readonly value: KitchenDietTagValue;
  readonly label: string;
  readonly hint: string;
}> = [
  {
    value: "high_protein",
    label: "High Protein",
    hint: "30g+ protein gym boxes",
  },
  {
    value: "low_oil",
    label: "Low Oil / Fat Loss",
    hint: "Tel kom, measured oil",
  },
  {
    value: "budget_student",
    label: "Budget Student",
    hint: "Hostel & mess friendly",
  },
  {
    value: "balanced_deshi",
    label: "Balanced Deshi",
    hint: "Clean office & home tiffin",
  },
];

const DELIVERY_SLOT_OPTIONS: ReadonlyArray<{
  readonly value: KitchenDeliverySlotValue;
  readonly label: string;
  readonly windowHint: string;
}> = [
  { value: "lunch", label: "Lunch", windowHint: "Typically 12:00–2:30 PM" },
  { value: "dinner", label: "Dinner", windowHint: "Typically 7:00–9:30 PM" },
];

const MENU_CATEGORY_OPTIONS: ReadonlyArray<{
  readonly value: MenuItemCategoryValue;
  readonly label: string;
}> = [
  { value: "demo", label: "First-Time Demo Box" },
  { value: "daily", label: "Daily Single Meal" },
  { value: "weekly", label: "Weekly Plan" },
  { value: "monthly", label: "Monthly Plan" },
];

const RESPONSIBILITY_CLAUSES: readonly string[] = [
  "Cooking Hygiene & Freshness: Your kitchen is solely responsible for ingredient quality, clean preparation, accurate portioning, and food-safe packaging.",
  "Direct Delivery Ownership: Your kitchen arranges delivery (own rider, local courier parcel, or neighborhood drop-off) directly within your selected Dhaka neighborhoods.",
  "Direct Payment & ৳0 Commission: Buyers pay your kitchen directly via bKash, Nagad, or Cash on Delivery. HealthyKhai charges ৳0 commission and holds zero payment escrow.",
  "Quality Review & Optional Taste-Check: HealthyKhai reviews your listing details before publishing. The Taste Checked badge is added only after our team actually tastes a sample meal. You confirm compliance with applicable local food safety standards.",
  "Trust & Fair Reviews: Self-reviews are blocked. Repeated verified hygiene or fulfillment complaints may result in immediate delisting to protect Dhaka buyers.",
];

interface StarterDishDraft {
  readonly key: string;
  name: string;
  category: MenuItemCategoryValue;
  priceBdt: string;
  caloriesEst: string;
  proteinGEst: string;
  description: string;
}

interface ApplicationConfirmation {
  readonly kitchenId: string;
  readonly slug: string;
  readonly kitchenName: string;
  readonly areaCount: number;
  readonly menuItemCount: number;
  readonly hasDemoOffer: boolean;
}

interface ApplyApiResponse {
  readonly ok: boolean;
  readonly data?: {
    readonly kitchenId: string | null;
    readonly slug: string | null;
    readonly status: "pending_review";
  };
  readonly error?: {
    readonly code: string;
    readonly message: string;
    readonly fieldErrors?: Record<string, string>;
  };
}

function createInitialDish(
  key: string,
  category: MenuItemCategoryValue = "demo"
): StarterDishDraft {
  return {
    key,
    name: "",
    category,
    priceBdt: "",
    caloriesEst: "",
    proteinGEst: "",
    description: "",
  };
}

const INPUT_CLASS =
  "min-h-[46px] w-full rounded-2xl border border-hairline bg-canvas px-4 py-2.5 text-base text-ink placeholder:text-ink-muted transition-colors focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-[rgba(15,118,110,0.2)]";

const TEXTAREA_CLASS =
  "w-full rounded-2xl border border-hairline bg-canvas px-4 py-3 text-base text-ink placeholder:text-ink-muted transition-colors focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-[rgba(15,118,110,0.2)]";

/**
 * Public Dhaka Kitchen Partner Application Form with client-side + server-side Zod validation,
 * Bengali numeral WhatsApp support, honeypot protection, and animated confirmation view.
 */
export function KitchenApplyForm() {
  const formIdPrefix = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const agreementRef = useRef<HTMLInputElement | null>(null);
  const dishCounterRef = useRef(2);

  // Step 1: Kitchen identity
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");

  // Step 2: Areas, diet style, slots, pricing (start unchecked so nothing is submitted by assumption)
  const [areaSlugs, setAreaSlugs] = useState<string[]>([]);
  const [dietTags, setDietTags] = useState<KitchenDietTagValue[]>([]);
  const [deliverySlots, setDeliverySlots] = useState<
    KitchenDeliverySlotValue[]
  >([]);
  const [minMealPrice, setMinMealPrice] = useState("");
  const [demoPrice, setDemoPrice] = useState("");
  const [demoOfferText, setDemoOfferText] = useState("");

  // Step 3: Starter menu items (1–3)
  const [dishes, setDishes] = useState<StarterDishDraft[]>(() => [
    createInitialDish("dish-1", "demo"),
  ]);

  // Step 4: Locked owner contacts & mandatory responsibility agreement
  const [ownerWhatsapp, setOwnerWhatsapp] = useState("");
  const [fbPageUrl, setFbPageUrl] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [orderInstructions, setOrderInstructions] = useState("");
  const [allergensNote, setAllergensNote] = useState("");
  const [agreementAccepted, setAgreementAccepted] = useState(false);

  // Hidden bot honeypot — never shown to human visitors
  const [honeypot, setHoneypot] = useState("");

  // Submission & validation UI state
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmation, setConfirmation] =
    useState<ApplicationConfirmation | null>(null);

  const phonePreview = ownerWhatsapp.trim()
    ? parseBdPhone(ownerWhatsapp)
    : null;
  const formattedLocalPhone =
    phonePreview && phonePreview.ok
      ? formatBdPhoneLocal(phonePreview.phone)
      : null;

  function clearFieldError(key: string): void {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function toggleArea(slug: string): void {
    setAreaSlugs((prev) =>
      prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug]
    );
    clearFieldError("areaSlugs");
  }

  function toggleDietTag(tag: KitchenDietTagValue): void {
    setDietTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
    clearFieldError("dietTags");
  }

  function toggleDeliverySlot(slot: KitchenDeliverySlotValue): void {
    setDeliverySlots((prev) =>
      prev.includes(slot)
        ? prev.filter((item) => item !== slot)
        : [...prev, slot]
    );
    clearFieldError("deliverySlots");
  }

  function updateDish(
    key: string,
    field: keyof Omit<StarterDishDraft, "key">,
    value: string
  ): void {
    setDishes((prev) =>
      prev.map((dish) =>
        dish.key === key ? { ...dish, [field]: value } : dish
      )
    );
    clearFieldError("starterMenuItems");
  }

  function addDish(): void {
    if (dishes.length >= 3) return;
    const nextKey = `dish-${dishCounterRef.current}`;
    dishCounterRef.current += 1;
    const defaultCategory: MenuItemCategoryValue =
      dishes.length === 1 ? "daily" : "weekly";
    setDishes((prev) => [...prev, createInitialDish(nextKey, defaultCategory)]);
  }

  function removeDish(key: string): void {
    if (dishes.length <= 1) return;
    setDishes((prev) => prev.filter((dish) => dish.key !== key));
  }

  function resetForm(): void {
    setName("");
    setTagline("");
    setDescription("");
    setAreaSlugs([]);
    setDietTags([]);
    setDeliverySlots([]);
    setMinMealPrice("");
    setDemoPrice("");
    setDemoOfferText("");
    setDishes([createInitialDish("dish-reset-1", "demo")]);
    setOwnerWhatsapp("");
    setFbPageUrl("");
    setInstagramUrl("");
    setOrderInstructions("");
    setAllergensNote("");
    setAgreementAccepted(false);
    setHoneypot("");
    setFormError(null);
    setFieldErrors({});
    setConfirmation(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError(null);
    setFieldErrors({});

    // Build payload matching `kitchenApplySchema` so client and server enforce identical rules.
    const starterMenuItems = dishes.map((dish) => ({
      name: dish.name.trim(),
      category: dish.category,
      priceBdt: dish.priceBdt.trim(),
      caloriesEst: dish.caloriesEst.trim() || undefined,
      proteinGEst: dish.proteinGEst.trim() || undefined,
      description: dish.description.trim() || undefined,
    }));

    const payload = {
      name: name.trim(),
      tagline: tagline.trim(),
      description: description.trim(),
      areaSlugs,
      minMealPrice: minMealPrice.trim(),
      demoPrice: demoPrice.trim() || undefined,
      demoOfferText: demoOfferText.trim() || undefined,
      dietTags,
      deliverySlots,
      starterMenuItems,
      ownerWhatsapp: ownerWhatsapp.trim(),
      fbPageUrl: fbPageUrl.trim() || undefined,
      instagramUrl: instagramUrl.trim() || undefined,
      orderInstructions: orderInstructions.trim() || undefined,
      allergens_note: allergensNote.trim() || undefined,
      agreementAccepted,
      company_website: honeypot,
    };

    const clientCheck = kitchenApplySchema.safeParse(payload);
    if (!clientCheck.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of clientCheck.error.issues) {
        const key = issue.path.join(".") || "form";
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFormError(
        clientCheck.error.issues[0]?.message ??
          "Please review the highlighted fields before submitting."
      );

      if (nextErrors.agreementAccepted && Object.keys(nextErrors).length === 1) {
        agreementRef.current?.focus();
      } else {
        errorBannerRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/kitchens/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as ApplyApiResponse;

      if (!response.ok || !body.ok || !body.data) {
        if (body.error?.fieldErrors) {
          setFieldErrors(body.error.fieldErrors);
        }
        setFormError(
          body.error?.message ??
            "Application submit korte ektu shomossha hoyeche, abar try korun."
        );
        errorBannerRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
        return;
      }

      const hasDemoOffer = Boolean(
        clientCheck.data.demoPrice || clientCheck.data.demoOfferText
      );

      // PRD §4 telemetry: strictly non-PII properties (`area_count`, `has_demo_offer`).
      trackEvent("kitchen_application_submitted", {
        area_count: clientCheck.data.areaSlugs.length,
        has_demo_offer: hasDemoOffer,
      });

      setConfirmation({
        kitchenId: body.data.kitchenId ?? "pending",
        slug: body.data.slug ?? "draft-review",
        kitchenName: clientCheck.data.name,
        areaCount: clientCheck.data.areaSlugs.length,
        menuItemCount: clientCheck.data.starterMenuItems.length || 1,
        hasDemoOffer,
      });

      // Scroll back to the confirmation card so mobile visitors who scrolled to the bottom
      // of the form immediately see the "Application Received" feedback without scrolling up.
      requestAnimationFrame(() => {
        containerRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    } catch {
      setFormError(
        "Network issue, apnar Dhaka internet connection check kore abar try korun."
      );
      errorBannerRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div ref={containerRef} className="scroll-mt-24">
      <AnimatePresence mode="wait">
      {confirmation ? (
        <m.section
          key="application-confirmed"
          aria-live="polite"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={SPRING_APPLE}
          className="rounded-[24px] border border-[rgba(15,118,110,0.2)] bg-surface p-6 shadow-[0_8px_30px_rgba(17,24,21,0.05)] sm:p-8"
        >
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-soft text-emerald-badge">
            <CheckCircle2 className="h-6 w-6" strokeWidth={2} />
          </div>

          <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            Application Received!
          </h2>

          <p className="mt-3 bangla-safe text-base text-ink-secondary">
            Dhonnobad!{" "}
            <strong className="font-semibold text-ink">
              {confirmation.kitchenName}
            </strong>
            -er draft application safe-bhabe save hoyeche. Listing public korar
            age amader team WhatsApp-e jogajog kore details verify korbe. Sample
            meal taste korle apnar listing-e Taste Checked badge add hobe.
          </p>

          <dl className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-hairline bg-canvas p-4 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-ink-muted">Status</dt>
              <dd className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-brand">
                <span className="h-2 w-2 rounded-full bg-mint-brand" />
                Pending Review
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-ink-muted">
                Coverage & Menu
              </dt>
              <dd className="tnum mt-1 text-sm font-semibold text-ink">
                {confirmation.areaCount}{" "}
                {confirmation.areaCount === 1 ? "area" : "areas"} ·{" "}
                {confirmation.menuItemCount}{" "}
                {confirmation.menuItemCount === 1 ? "dish" : "dishes"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-muted">
                Draft Reference
              </dt>
              <dd className="mt-1 truncate font-mono text-xs font-medium text-ink-secondary">
                {confirmation.slug}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-hairline bg-subtle px-4 py-3 text-xs leading-relaxed text-ink-secondary">
            <Lock
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand"
              strokeWidth={1.75}
            />
            <p className="bangla-safe">
              Your kitchen stays hidden from public listings until admin
              approval. Your owner WhatsApp number is stored inside our locked
              contact vault and is never exposed in public HTML.
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/"
              className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-emerald-brand px-6 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Browse Dhaka Kitchens
            </Link>
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-hairline bg-surface px-6 text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Submit Another Kitchen
            </button>
          </div>
        </m.section>
      ) : (
        <m.form
          key="application-form"
          onSubmit={handleSubmit}
          noValidate
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.28, ease: EASE_OUT_APPLE }}
          className="space-y-6"
        >
          {/* Hidden bot honeypot — visually & keyboard inaccessible to real kitchen owners */}
          <div className="hidden" aria-hidden="true">
            <input
              id={`${formIdPrefix}-company-website`}
              name="company_website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          {formError ? (
            <div
              ref={errorBannerRef}
              role="alert"
              data-testid="kitchen-apply-error-banner"
              className="flex items-start gap-3 rounded-2xl border border-[rgba(220,38,38,0.22)] bg-danger-soft px-4 py-3.5 text-sm text-danger-ink"
            >
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                strokeWidth={1.75}
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="bangla-safe font-semibold">{formError}</p>
                {Object.keys(fieldErrors).length > 1 ? (
                  <ul className="list-disc space-y-0.5 pl-4 text-xs font-medium">
                    {Object.entries(fieldErrors).map(([key, msg]) => (
                      <li key={key}>{msg}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* SECTION 1: Kitchen Identity */}
          <section className="rounded-[24px] border border-hairline bg-surface p-5 sm:p-6">
            <div className="flex items-baseline gap-3">
              <span className="tnum inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mint-soft font-display text-xs font-bold text-emerald-badge">
                1
              </span>
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                  Kitchen identity & cooking style · কিচেনের পরিচিতি
                </h2>
                <p className="mt-0.5 bangla-safe text-sm text-ink-secondary">
                  আপনার ঘরের খাবারের নাম ও সংক্ষিপ্ত বিবরণ লিখুন — Tell buyers what makes your homemade meals clean.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor={`${formIdPrefix}-name`}
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Kitchen Name <span className="text-terracotta">*</span>
                </label>
                <input
                  id={`${formIdPrefix}-name`}
                  name="name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError("name");
                  }}
                  placeholder="e.g. Clean Tiffin Dhanmondi"
                  aria-invalid={Boolean(fieldErrors.name)}
                  className={INPUT_CLASS}
                />
                {fieldErrors.name ? (
                  <p className="mt-1.5 text-xs font-medium text-danger">
                    {fieldErrors.name}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor={`${formIdPrefix}-tagline`}
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Short One-Line Pitch <span className="text-terracotta">*</span>
                </label>
                <input
                  id={`${formIdPrefix}-tagline`}
                  name="tagline"
                  type="text"
                  required
                  maxLength={140}
                  value={tagline}
                  onChange={(e) => {
                    setTagline(e.target.value);
                    clearFieldError("tagline");
                  }}
                  placeholder="e.g. Low-oil homemade grilled chicken & deshi tiffin boxes"
                  aria-invalid={Boolean(fieldErrors.tagline)}
                  className={INPUT_CLASS}
                />
                {fieldErrors.tagline ? (
                  <p className="mt-1.5 text-xs font-medium text-danger">
                    {fieldErrors.tagline}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor={`${formIdPrefix}-description`}
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  About Your Kitchen, Oil & Packaging{" "}
                  <span className="text-terracotta">*</span>
                </label>
                <textarea
                  id={`${formIdPrefix}-description`}
                  name="description"
                  rows={3}
                  required
                  maxLength={1200}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    clearFieldError("description");
                  }}
                  placeholder="Share how you cook (e.g. 1 tsp olive/soy oil per box, zero tasting salt, fresh daily bazar, food-grade microwave-safe box)."
                  aria-invalid={Boolean(fieldErrors.description)}
                  className={TEXTAREA_CLASS}
                />
                {fieldErrors.description ? (
                  <p className="mt-1.5 text-xs font-medium text-danger">
                    {fieldErrors.description}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          {/* SECTION 2: Dhaka Coverage, Diet Tags, Slots & Pricing */}
          <section className="rounded-[24px] border border-hairline bg-surface p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <span className="tnum inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mint-soft font-display text-xs font-bold text-emerald-badge">
                  2
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                    Delivery areas, diet focus & pricing · এলাকা ও দাম
                  </h2>
                  <p className="mt-0.5 bangla-safe text-sm text-ink-secondary">
                    যেসব এলাকায় নিয়মিত খাবার ডেলিভারি দিতে পারবেন সেগুলো বেছে নিন।
                  </p>
                </div>
              </div>
              <span className="tnum shrink-0 rounded-full bg-subtle px-3 py-1 text-xs font-semibold text-ink-secondary">
                {areaSlugs.length} selected
              </span>
            </div>

            {/* Multi-Area Selector grouped by Dhaka Co-Op Cluster */}
            <div className="mt-5 space-y-4">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Covered Dhaka Neighborhoods{" "}
                  <span className="text-terracotta">*</span>
                </p>
                <div className="mt-3 space-y-3.5">
                  {DHAKA_CLUSTER_GROUPS.map((cluster) => (
                    <div
                      key={cluster.id}
                      className="rounded-2xl border border-hairline bg-canvas p-3.5"
                    >
                      <p className="text-xs font-semibold text-ink-secondary">
                        {cluster.label}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {cluster.areas.map((area) => {
                          const selected = areaSlugs.includes(area.slug);
                          return (
                            <button
                              key={area.slug}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleArea(area.slug)}
                              className={`bangla-safe inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${
                                selected
                                  ? "border-emerald-brand bg-emerald-brand text-surface"
                                  : "border-hairline bg-surface text-ink hover:bg-subtle"
                              }`}
                            >
                              {selected ? (
                                <Check className="h-3.5 w-3.5 shrink-0" />
                              ) : null}
                              <span>{area.nameEn}</span>
                              <span
                                className={`text-xs ${
                                  selected
                                    ? "text-white/80"
                                    : "text-ink-muted"
                                }`}
                              >
                                {area.nameBn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                {fieldErrors.areaSlugs ? (
                  <p className="mt-1.5 text-xs font-medium text-danger">
                    {fieldErrors.areaSlugs}
                  </p>
                ) : null}
              </div>

              {/* Diet Focus Tags */}
              <div>
                <p className="text-sm font-semibold text-ink">
                  Diet Styles You Cook{" "}
                  <span className="text-terracotta">*</span>
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DIET_TAG_OPTIONS.map((tag) => {
                    const selected = dietTags.includes(tag.value);
                    return (
                      <button
                        key={tag.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleDietTag(tag.value)}
                        className={`flex min-h-[48px] items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                          selected
                            ? "border-[rgba(15,118,110,0.35)] bg-mint-soft text-emerald-deep"
                            : "border-hairline bg-canvas text-ink hover:bg-subtle"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold">
                            {tag.label}
                          </span>
                          <span className="block text-xs text-ink-secondary">
                            {tag.hint}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? "border-emerald-brand bg-emerald-brand text-surface"
                              : "border-[rgba(17,24,21,0.2)] bg-surface"
                          }`}
                        >
                          {selected ? <Check className="h-3 w-3" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.dietTags ? (
                  <p className="mt-1.5 text-xs font-medium text-danger">
                    {fieldErrors.dietTags}
                  </p>
                ) : null}
              </div>

              {/* Delivery Slots */}
              <div>
                <p className="text-sm font-semibold text-ink">
                  Delivery Slots <span className="text-terracotta">*</span>
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                  {DELIVERY_SLOT_OPTIONS.map((slot) => {
                    const selected = deliverySlots.includes(slot.value);
                    return (
                      <button
                        key={slot.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleDeliverySlot(slot.value)}
                        className={`flex min-h-[52px] flex-col justify-center rounded-2xl border px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                          selected
                            ? "border-[rgba(15,118,110,0.35)] bg-mint-soft text-emerald-deep"
                            : "border-hairline bg-canvas text-ink hover:bg-subtle"
                        }`}
                      >
                        <span className="text-sm font-semibold">
                          {slot.label}
                        </span>
                        <span className="text-xs text-ink-secondary">
                          {slot.windowHint}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.deliverySlots ? (
                  <p className="mt-1.5 text-xs font-medium text-danger">
                    {fieldErrors.deliverySlots}
                  </p>
                ) : null}
              </div>

              {/* Pricing & Owner-Defined Demo Offer */}
              <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`${formIdPrefix}-min-price`}
                    className="mb-1.5 block text-sm font-semibold text-ink"
                  >
                    Starting Meal Price (৳ BDT){" "}
                    <span className="text-terracotta">*</span>
                  </label>
                  <input
                    id={`${formIdPrefix}-min-price`}
                    name="minMealPrice"
                    type="number"
                    inputMode="numeric"
                    min={50}
                    max={2000}
                    required
                    value={minMealPrice}
                    onChange={(e) => {
                      setMinMealPrice(e.target.value);
                      clearFieldError("minMealPrice");
                    }}
                    placeholder="e.g. 160"
                    aria-invalid={Boolean(fieldErrors.minMealPrice)}
                    className={`${INPUT_CLASS} tnum`}
                  />
                  <p className="mt-1 text-xs text-ink-muted">
                    Direct menu price (min ৳50, zero platform markup).
                  </p>
                  {fieldErrors.minMealPrice ? (
                    <p className="mt-1 text-xs font-medium text-danger">
                      {fieldErrors.minMealPrice}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor={`${formIdPrefix}-demo-price`}
                    className="mb-1.5 block text-sm font-semibold text-ink"
                  >
                    First-Time Demo Box Price (৳, optional)
                  </label>
                  <input
                    id={`${formIdPrefix}-demo-price`}
                    name="demoPrice"
                    type="number"
                    inputMode="numeric"
                    min={50}
                    max={2000}
                    value={demoPrice}
                    onChange={(e) => {
                      setDemoPrice(e.target.value);
                      clearFieldError("demoPrice");
                    }}
                    placeholder="e.g. 140"
                    aria-invalid={Boolean(fieldErrors.demoPrice)}
                    className={`${INPUT_CLASS} tnum`}
                  />
                  <p className="mt-1 text-xs text-ink-muted">
                    First-time Demo Offer set by you, helps new buyers try
                    before subscribing.
                  </p>
                  {fieldErrors.demoPrice ? (
                    <p className="mt-1 text-xs font-medium text-danger">
                      {fieldErrors.demoPrice}
                    </p>
                  ) : null}
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${formIdPrefix}-demo-offer-text`}
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Demo Offer Label (optional)
                </label>
                <input
                  id={`${formIdPrefix}-demo-offer-text`}
                  name="demoOfferText"
                  type="text"
                  maxLength={120}
                  value={demoOfferText}
                  onChange={(e) => {
                    setDemoOfferText(e.target.value);
                    clearFieldError("demoOfferText");
                  }}
                  placeholder="e.g. First Demo Box ৳140 · Grilled Chicken + Rice + Veg"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* SECTION 3: Starter Menu Items (1–3) */}
          <section className="rounded-[24px] border border-hairline bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <span className="tnum inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mint-soft font-display text-xs font-bold text-emerald-badge">
                  3
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                    Starter menu items (1–3 dishes) · মেনু আইটেম ও দাম
                  </h2>
                  <p className="mt-0.5 bangla-safe text-sm text-ink-secondary">
                    অন্তত ১টি খাবার ও তার দাম (৳) যোগ করুন, যাতে ক্রেতারা সহজে দেখতে পারেন।
                  </p>
                </div>
              </div>

              {dishes.length < 3 ? (
                <button
                  type="button"
                  onClick={addDish}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.25)] bg-mint-soft px-4 text-sm font-semibold text-emerald-badge transition-colors hover:bg-emerald-brand hover:text-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2"
                >
                  <Plus className="h-4 w-4" />
                  Add dish
                </button>
              ) : null}
            </div>

            {fieldErrors.starterMenuItems ? (
              <p className="mt-3 text-xs font-medium text-danger">
                {fieldErrors.starterMenuItems}
              </p>
            ) : null}

            <div className="mt-4 space-y-4">
              {dishes.map((dish, index) => {
                const nameError =
                  fieldErrors[`starterMenuItems.${index}.name`];
                const priceError =
                  fieldErrors[`starterMenuItems.${index}.priceBdt`];

                return (
                  <div
                    key={dish.key}
                    className="rounded-2xl border border-hairline bg-canvas p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="tnum text-xs font-semibold text-ink-secondary">
                        Starter Dish #{index + 1}
                      </span>
                      {dishes.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => removeDish(dish.key)}
                          aria-label={`Remove starter dish ${index + 1}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full px-3 text-xs font-semibold text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                          Remove
                        </button>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`${formIdPrefix}-dish-name-${dish.key}`}
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          Dish or Plan Name{" "}
                          <span className="text-terracotta">*</span>
                        </label>
                        <input
                          id={`${formIdPrefix}-dish-name-${dish.key}`}
                          type="text"
                          required
                          maxLength={100}
                          value={dish.name}
                          onChange={(e) =>
                            updateDish(dish.key, "name", e.target.value)
                          }
                          placeholder="e.g. Grilled Chicken & Miniket Rice Demo Box"
                          className={INPUT_CLASS}
                        />
                        {nameError ? (
                          <p className="mt-1 text-xs font-medium text-danger">
                            {nameError}
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formIdPrefix}-dish-cat-${dish.key}`}
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          Category
                        </label>
                        <select
                          id={`${formIdPrefix}-dish-cat-${dish.key}`}
                          value={dish.category}
                          onChange={(e) =>
                            updateDish(dish.key, "category", e.target.value)
                          }
                          className={INPUT_CLASS}
                        >
                          {MENU_CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`${formIdPrefix}-dish-price-${dish.key}`}
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          Price (৳ BDT){" "}
                          <span className="text-terracotta">*</span>
                        </label>
                        <input
                          id={`${formIdPrefix}-dish-price-${dish.key}`}
                          type="number"
                          inputMode="numeric"
                          min={50}
                          max={15000}
                          required
                          value={dish.priceBdt}
                          onChange={(e) =>
                            updateDish(dish.key, "priceBdt", e.target.value)
                          }
                          placeholder="e.g. 140"
                          className={`${INPUT_CLASS} tnum`}
                        />
                        {priceError ? (
                          <p className="mt-1 text-xs font-medium text-danger">
                            {priceError}
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label
                          htmlFor={`${formIdPrefix}-dish-kcal-${dish.key}`}
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          Est. Calories (kcal, optional)
                        </label>
                        <input
                          id={`${formIdPrefix}-dish-kcal-${dish.key}`}
                          type="number"
                          inputMode="numeric"
                          min={50}
                          max={3000}
                          value={dish.caloriesEst}
                          onChange={(e) =>
                            updateDish(dish.key, "caloriesEst", e.target.value)
                          }
                          placeholder="e.g. 520"
                          className={`${INPUT_CLASS} tnum`}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`${formIdPrefix}-dish-protein-${dish.key}`}
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          Est. Protein (g, optional)
                        </label>
                        <input
                          id={`${formIdPrefix}-dish-protein-${dish.key}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={250}
                          value={dish.proteinGEst}
                          onChange={(e) =>
                            updateDish(dish.key, "proteinGEst", e.target.value)
                          }
                          placeholder="e.g. 38"
                          className={`${INPUT_CLASS} tnum`}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`${formIdPrefix}-dish-desc-${dish.key}`}
                          className="mb-1 block text-xs font-semibold text-ink"
                        >
                          What’s inside the box (optional)
                        </label>
                        <input
                          id={`${formIdPrefix}-dish-desc-${dish.key}`}
                          type="text"
                          maxLength={240}
                          value={dish.description}
                          onChange={(e) =>
                            updateDish(dish.key, "description", e.target.value)
                          }
                          placeholder="e.g. 150g grilled chicken breast, 1 cup rice, sauteed broccoli & carrots"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* SECTION 4: Locked Owner Contact & 1-Page Kitchen Responsibility Acknowledgment */}
          <section className="rounded-[24px] border border-hairline bg-surface p-5 sm:p-6">
            <div className="flex items-baseline gap-3">
              <span className="tnum inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mint-soft font-display text-xs font-bold text-emerald-badge">
                4
              </span>
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-ink">
                  Owner WhatsApp & agreement · হোয়াটসঅ্যাপ ও শর্তাবলি
                </h2>
                <p className="mt-0.5 bangla-safe text-sm text-ink-secondary">
                  আপনার নম্বর গোপন রাখা হবে — শুধুমাত্র যাচাইকৃত ক্রেতারা অর্ডারের জন্য দেখতে পারবেন।
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor={`${formIdPrefix}-whatsapp`}
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Owner WhatsApp Number{" "}
                  <span className="text-terracotta">*</span>
                </label>
                <input
                  id={`${formIdPrefix}-whatsapp`}
                  name="ownerWhatsapp"
                  type="tel"
                  inputMode="tel"
                  required
                  maxLength={32}
                  value={ownerWhatsapp}
                  onChange={(e) => {
                    setOwnerWhatsapp(e.target.value);
                    clearFieldError("ownerWhatsapp");
                  }}
                  placeholder="01712-345678 or ০১৭১২-৩৪৫৬৭৮"
                  aria-invalid={Boolean(fieldErrors.ownerWhatsapp)}
                  className={`${INPUT_CLASS} tnum bangla-safe`}
                />
                {formattedLocalPhone ? (
                  <p className="tnum mt-1.5 text-xs font-medium text-emerald-brand">
                    Verified BD mobile format: +88{formattedLocalPhone}
                  </p>
                ) : (
                  <p className="mt-1.5 bangla-safe text-xs text-ink-muted">
                    Supports English or Bengali digits (013–019). Used for
                    taste-check coordination and buyer reveal after launch.
                  </p>
                )}
                {fieldErrors.ownerWhatsapp ? (
                  <p className="mt-1 text-xs font-medium text-danger">
                    {fieldErrors.ownerWhatsapp}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`${formIdPrefix}-fb`}
                    className="mb-1.5 block text-sm font-semibold text-ink"
                  >
                    Facebook Page URL (optional)
                  </label>
                  <input
                    id={`${formIdPrefix}-fb`}
                    name="fbPageUrl"
                    type="url"
                    maxLength={300}
                    value={fbPageUrl}
                    onChange={(e) => {
                      setFbPageUrl(e.target.value);
                      clearFieldError("fbPageUrl");
                    }}
                    placeholder="https://facebook.com/yourkitchen"
                    aria-invalid={Boolean(fieldErrors.fbPageUrl)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.fbPageUrl ? (
                    <p className="mt-1 text-xs font-medium text-danger">
                      {fieldErrors.fbPageUrl}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor={`${formIdPrefix}-ig`}
                    className="mb-1.5 block text-sm font-semibold text-ink"
                  >
                    Instagram URL (optional)
                  </label>
                  <input
                    id={`${formIdPrefix}-ig`}
                    name="instagramUrl"
                    type="url"
                    maxLength={300}
                    value={instagramUrl}
                    onChange={(e) => {
                      setInstagramUrl(e.target.value);
                      clearFieldError("instagramUrl");
                    }}
                    placeholder="https://instagram.com/yourkitchen"
                    aria-invalid={Boolean(fieldErrors.instagramUrl)}
                    className={INPUT_CLASS}
                  />
                  {fieldErrors.instagramUrl ? (
                    <p className="mt-1 text-xs font-medium text-danger">
                      {fieldErrors.instagramUrl}
                    </p>
                  ) : null}
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${formIdPrefix}-order-instructions`}
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Order Cutoff / Delivery Note (optional)
                </label>
                <input
                  id={`${formIdPrefix}-order-instructions`}
                  name="orderInstructions"
                  type="text"
                  maxLength={280}
                  value={orderInstructions}
                  onChange={(e) => setOrderInstructions(e.target.value)}
                  placeholder="e.g. Confirm lunch box on WhatsApp before 10:30 AM. COD or bKash accepted."
                  className={INPUT_CLASS}
                />
              </div>

              {/* Optional Allergens / Ingredients Warning (U12) */}
              <div className="mt-4">
                <label
                  htmlFor={`${formIdPrefix}-allergens-note`}
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Allergens / Ingredients Warning (optional)
                </label>
                <input
                  id={`${formIdPrefix}-allergens-note`}
                  name="allergens_note"
                  type="text"
                  maxLength={200}
                  value={allergensNote}
                  onChange={(e) => setAllergensNote(e.target.value)}
                  placeholder="e.g. Contains nuts, dairy, prawn, or gluten"
                  className={INPUT_CLASS}
                />
              </div>

              {/* Readable 1-Page Kitchen Responsibility Acknowledgment */}
              <div className="mt-5 rounded-2xl border border-[rgba(15,118,110,0.18)] bg-canvas p-4 sm:p-5">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck
                    className="h-5 w-5 shrink-0 text-emerald-brand"
                    strokeWidth={1.75}
                  />
                  <h3 className="font-display text-base font-bold text-ink">
                    1-Page Kitchen Responsibility Acknowledgment
                  </h3>
                </div>
                <p className="mt-1.5 bangla-safe text-xs text-ink-secondary">
                  Shob partner kitchen-ke listing-er age ei 5-ta straightforward
                  point confirm korte hoy:
                </p>

                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-secondary">
                  {RESPONSIBILITY_CLAUSES.map((clause) => (
                    <li key={clause} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-brand"
                      />
                      <span>{clause}</span>
                    </li>
                  ))}
                </ul>

                <label
                  htmlFor={`${formIdPrefix}-agreement`}
                  className={`mt-4 flex min-h-[48px] cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors ${
                    agreementAccepted
                      ? "border-emerald-brand bg-mint-soft"
                      : fieldErrors.agreementAccepted
                        ? "border-danger bg-danger-soft"
                        : "border-hairline bg-surface hover:bg-subtle"
                  }`}
                >
                  <span className="flex min-h-[24px] min-w-[24px] items-center justify-center pt-0.5">
                    <input
                      ref={agreementRef}
                      id={`${formIdPrefix}-agreement`}
                      name="agreementAccepted"
                      type="checkbox"
                      checked={agreementAccepted}
                      onChange={(e) => {
                        setAgreementAccepted(e.target.checked);
                        clearFieldError("agreementAccepted");
                      }}
                      className="h-5 w-5 rounded border-[rgba(17,24,21,0.3)] accent-emerald-brand focus:ring-2 focus:ring-emerald-brand"
                    />
                  </span>
                  <span className="bangla-safe text-sm font-medium text-ink">
                    I confirm I own or manage this Dhaka kitchen and accept the{" "}
                    <strong>1-Page Kitchen Responsibility Acknowledgment</strong>{" "}
                    (direct cooking, delivery, direct bKash/Nagad/COD payments,
                    and listing review).{" "}
                    <span className="text-terracotta">*</span>
                  </span>
                </label>

                {fieldErrors.agreementAccepted ? (
                  <p className="mt-2 text-xs font-medium text-danger">
                    {fieldErrors.agreementAccepted}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="bangla-safe text-xs text-ink-muted">
              Your kitchen stays private until admin approval. Free to list until the end of February 2027.
            </p>
            <m.button
              type="submit"
              disabled={submitting}
              whileTap={TAP_SCALE}
              className="inline-flex min-h-[52px] w-full items-center justify-center rounded-full bg-emerald-brand px-7 text-base font-semibold text-surface shadow-[0_6px_20px_rgba(15,118,110,0.22)] transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:cursor-not-allowed disabled:opacity-65 sm:w-auto"
            >
              {submitting
                ? "Submitting application..."
                : "Submit Kitchen Application"}
            </m.button>
          </div>
        </m.form>
      )}
      </AnimatePresence>
    </div>
  );
}
