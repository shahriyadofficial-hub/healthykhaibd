/**
 * Editorial Apple-grade Phase 2 Locked Preview for `/seller` (Self-Serve Seller Portal,
 * Approval Flow, Order Batch Capacity, Delivery Windows & Automated Bazar List).
 *
 * Strictly locked behind `UPCOMING_FEATURE_FLAGS.sellerSelfPortal` / `sellerInventory` (`false` in MVP)
 * and contains ZERO real phone numbers or unmasked contacts (`AGENTS.md` §3, §4.1, §5).
 */
"use client";

import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  ChefHat,
  Clock,
  Lock,
  PackageCheck,
  ShieldCheck,
  ShoppingBasket,
  Store,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import {
  computeDailyInventoryPlan,
  type InventoryBatchInput,
  type IngredientStockInput,
  type MenuIngredientRecipeInput,
} from "@/modules/_future_stubs/seller-inventory/calculator";

type SellerTabId = "profile" | "inventory";
type InventoryScenarioId = "standard" | "peak";

const DEMO_MENU_ITEM_ID = "menu-grilled-chicken-box";

const DEMO_RECIPES: readonly MenuIngredientRecipeInput[] = [
  { menuItemId: DEMO_MENU_ITEM_ID, ingredientId: "ing-chicken", qtyPerServing: 0.16 },
  { menuItemId: DEMO_MENU_ITEM_ID, ingredientId: "ing-miniket", qtyPerServing: 0.12 },
  { menuItemId: DEMO_MENU_ITEM_ID, ingredientId: "ing-mustard-oil", qtyPerServing: 0.015 },
  { menuItemId: DEMO_MENU_ITEM_ID, ingredientId: "ing-greens", qtyPerServing: 0.1 },
  { menuItemId: DEMO_MENU_ITEM_ID, ingredientId: "ing-box", qtyPerServing: 1 },
];

const DEMO_STOCK: readonly IngredientStockInput[] = [
  {
    ingredientId: "ing-chicken",
    name: "Skinless Chicken Breast",
    unit: "kg",
    stockQty: 3.5,
    reorderThreshold: 2.0,
    unitCostBdt: 420,
  },
  {
    ingredientId: "ing-miniket",
    name: "Miniket Rice (Unpolished)",
    unit: "kg",
    stockQty: 8.0,
    reorderThreshold: 3.0,
    unitCostBdt: 82,
  },
  {
    ingredientId: "ing-mustard-oil",
    name: "Cold-Pressed Mustard Oil",
    unit: "L",
    stockQty: 0.5,
    reorderThreshold: 0.5,
    unitCostBdt: 340,
  },
  {
    ingredientId: "ing-greens",
    name: "Seasonal Spinach & Broccoli",
    unit: "kg",
    stockQty: 1.5,
    reorderThreshold: 1.0,
    unitCostBdt: 110,
  },
  {
    ingredientId: "ing-box",
    name: "Food-Grade Microwave Tiffin Box",
    unit: "pcs",
    stockQty: 32,
    reorderThreshold: 15,
    unitCostBdt: 14,
  },
];

const SCENARIO_BATCHES: Readonly<Record<InventoryScenarioId, readonly InventoryBatchInput[]>> = {
  standard: [
    {
      id: "batch-lunch-demo",
      batchDate: "2027-01-03",
      deliverySlot: "lunch",
      deliveryWindowLabel: "12:30 PM – 1:30 PM (Mirpur & Kazipara)",
      maxBoxes: 35,
      ordersCount: 24,
      prepStatus: "prepping",
      menuOrders: [{ menuItemId: DEMO_MENU_ITEM_ID, servings: 24 }],
    },
    {
      id: "batch-dinner-demo",
      batchDate: "2027-01-03",
      deliverySlot: "dinner",
      deliveryWindowLabel: "7:30 PM – 8:30 PM (Mirpur 10 & DOHS)",
      maxBoxes: 25,
      ordersCount: 16,
      prepStatus: "scheduled",
      menuOrders: [{ menuItemId: DEMO_MENU_ITEM_ID, servings: 16 }],
    },
  ],
  peak: [
    {
      id: "batch-lunch-peak",
      batchDate: "2027-01-04",
      deliverySlot: "lunch",
      deliveryWindowLabel: "12:30 PM – 1:30 PM (Mirpur & Kazipara)",
      maxBoxes: 45,
      ordersCount: 41,
      prepStatus: "prepping",
      menuOrders: [{ menuItemId: DEMO_MENU_ITEM_ID, servings: 41 }],
    },
    {
      id: "batch-dinner-peak",
      batchDate: "2027-01-04",
      deliverySlot: "dinner",
      deliveryWindowLabel: "7:30 PM – 8:30 PM (Mirpur 10 & DOHS)",
      maxBoxes: 35,
      ordersCount: 29,
      prepStatus: "scheduled",
      menuOrders: [{ menuItemId: DEMO_MENU_ITEM_ID, servings: 29 }],
    },
  ],
};

const APPROVAL_STAGES = [
  {
    step: "01",
    title: "Draft Submitted (is_active: false)",
    detail:
      "Kitchen submits menu, Dhaka areas, and locked WhatsApp via /list-your-kitchen.",
    statusLabel: "Phase 1 Live",
  },
  {
    step: "02",
    title: "1-Meal Sample Taste-Check",
    detail:
      "HealthyKhai team buys and verifies 1 sample box for low-oil cooking and clean packaging.",
    statusLabel: "Phase 1 Live",
  },
  {
    step: "03",
    title: "Admin Approved & Listed",
    detail:
      "Admin activates the kitchen in /admin and grants kitchen_owners access for Phase 2.",
    statusLabel: "1-Click Admin",
  },
] as const;

const PREP_STATUS_STYLES: Readonly<
  Record<InventoryBatchInput["prepStatus"], { label: string; className: string }>
> = {
  scheduled: {
    label: "Scheduled",
    className: "bg-subtle text-ink-secondary border-[rgba(17,24,21,0.08)]",
  },
  prepping: {
    label: "Prepping Now",
    className: "bg-apricot-soft text-[#9A3412] border-[rgba(234,88,12,0.22)]",
  },
  dispatched: {
    label: "Out for Delivery",
    className: "bg-mint-soft text-[#065F46] border-[rgba(15,118,110,0.2)]",
  },
  completed: {
    label: "Delivered",
    className: "bg-mint-soft text-[#065F46] border-[rgba(15,118,110,0.2)]",
  },
};

/**
 * Interactive Phase 2 Locked Seller Portal & Inventory Preview rendered at `/seller`.
 */
export function LockedSellerPortalClient() {
  const [activeTab, setActiveTab] = useState<SellerTabId>("inventory");
  const [scenario, setScenario] = useState<InventoryScenarioId>("standard");

  const inventoryPlan = useMemo(
    () =>
      computeDailyInventoryPlan({
        batches: SCENARIO_BATCHES[scenario],
        menuIngredients: DEMO_RECIPES,
        stock: DEMO_STOCK,
      }),
    [scenario]
  );

  return (
    <main
      id="main-content"
      className="min-h-dvh bg-canvas text-ink"
      style={{ backgroundImage: "var(--grad-hero-mesh)" }}
    >
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
        {/* Back Navigation (>= 44px touch target) */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[rgba(17,24,21,0.1)] bg-surface/90 px-4 text-sm font-semibold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Back to Dhaka Kitchens</span>
          </Link>

          <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.28)] bg-apricot-soft px-3.5 py-1 text-xs font-bold text-[#9A3412]">
            <Lock className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            <span>Upcoming · Phase 2 (Locked in MVP)</span>
          </span>
        </div>

        {/* Hero & Phase 2 Lock Banner */}
        <header className="rounded-[28px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 shadow-[0_8px_32px_rgba(17,24,21,0.04)] sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft px-3.5 py-1 text-xs font-semibold text-[#065F46]">
                <ChefHat className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                <span>Seller Operations Preview · Dhaka Home Kitchens</span>
              </p>

              <h1 className="mt-3 font-display text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl">
                Self-serve kitchen{" "}
                <span className="text-ojon-gradient">inventory &amp; bazar planner</span>
              </h1>

              <p className="mt-3 bangla-safe text-sm leading-relaxed text-ink-secondary sm:text-base">
                Phase 2-te kitchen owner-ra nijeder daily box limit, delivery
                slot window (&ldquo;when to deliver&rdquo;) ar auto-calculated
                bazar list (&ldquo;what to buy&rdquo;) ek jaygay dekhte parben.
                Phase 1 MVP-te shob listing{" "}
                <strong className="font-semibold text-ink">
                  /list-your-kitchen
                </strong>{" "}
                diye shuru hoy ar direct WhatsApp-e order hoy.
              </p>
            </div>

            {/* Active Phase 1 Onboarding Card */}
            <aside className="w-full rounded-[22px] border border-[rgba(15,118,110,0.22)] bg-mint-soft/70 p-4 sm:p-5 lg:max-w-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-[#065F46]">
                <BadgeCheck className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                <span>Want to join Dhaka Kitchens today?</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                Self-serve dashboard edits are locked until Phase 2, but kitchen
                applications are open now with ৳0 commission.
              </p>
              <Link
                href="/list-your-kitchen"
                style={{ backgroundImage: "var(--grad-vitality)" }}
                className="mt-3.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-surface transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                <span>Open /list-your-kitchen Form</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </aside>
          </div>

          {/* 2-Tab Switcher (>= 44px touch targets) */}
          <div
            role="tablist"
            aria-label="Seller portal preview sections"
            className="mt-6 flex flex-wrap gap-2 border-t border-[rgba(17,24,21,0.08)] pt-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "profile"}
              onClick={() => setActiveTab("profile")}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                activeTab === "profile"
                  ? "border-emerald-brand bg-emerald-brand text-surface"
                  : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <Store className="h-4 w-4" aria-hidden="true" />
              <span>Profile &amp; Approval Flow</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "inventory"}
              onClick={() => setActiveTab("inventory")}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                activeTab === "inventory"
                  ? "border-emerald-brand bg-emerald-brand text-surface"
                  : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
              <span>Inventory, Orders &amp; Bazar List</span>
            </button>
          </div>
        </header>

        {/* TAB 1: PROFILE & APPROVAL FLOW */}
        {activeTab === "profile" ? (
          <section
            aria-label="Seller profile and approval flow preview"
            className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            {/* Approval Flow Card */}
            <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-ink">
                  Kitchen Profile Creation &amp; Admin Approval
                </h2>
                <span className="rounded-full bg-mint-soft px-3 py-1 text-xs font-bold text-[#065F46]">
                  Active in MVP
                </span>
              </div>
              <p className="mt-1.5 text-sm text-ink-secondary">
                Every new kitchen starts as a private draft (`is_active: false`)
                until HealthyKhai completes a 1-meal taste-check and activates it
                from the Admin Operations Console.
              </p>

              <ol className="mt-5 space-y-3.5">
                {APPROVAL_STAGES.map((stage) => (
                  <li
                    key={stage.step}
                    className="flex items-start gap-3.5 rounded-[18px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4"
                  >
                    <span className="tnum inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint-soft font-display text-xs font-bold text-emerald-brand">
                      {stage.step}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-ink">
                          {stage.title}
                        </p>
                        <span className="rounded-full border border-[rgba(15,118,110,0.2)] bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46]">
                          {stage.statusLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                        {stage.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href="/list-your-kitchen"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-opacity hover:opacity-95"
                >
                  <span>Apply via /list-your-kitchen</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/admin"
                  prefetch={false}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-5 py-2.5 text-sm font-semibold text-ink hover:bg-subtle"
                >
                  <span>Admin Approval Console</span>
                </Link>
              </div>
            </div>

            {/* Locked Self-Serve Profile Editor Preview */}
            <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-ink">
                  Self-Serve Profile Editor
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-3 py-1 text-xs font-bold text-[#9A3412]">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Phase 2 Locked</span>
                </span>
              </div>
              <p className="mt-1.5 text-sm text-ink-secondary">
                Preview of the Phase 2 seller profile editor (`POST/PATCH
                /api/seller/profile` returns HTTP 423 while locked).
              </p>

              <div className="mt-5 space-y-3.5 opacity-85">
                <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas p-3.5">
                  <p className="text-xs font-semibold text-ink-muted">
                    Kitchen Name &amp; Verification Tier
                  </p>
                  <p className="mt-1 font-display text-base font-bold text-ink">
                    Sample Fit Tiffin · Mirpur{" "}
                    <span className="ml-1.5 rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-[#065F46]">
                      HealthyKhai Tasted
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas p-3.5">
                    <p className="text-xs font-semibold text-ink-muted">
                      Intro Demo Box
                    </p>
                    <p className="tnum mt-1 font-display text-lg font-bold text-ink">
                      ৳135{" "}
                      <span className="text-xs font-medium text-ink-secondary">
                        (Regular ৳155)
                      </span>
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas p-3.5">
                    <p className="text-xs font-semibold text-ink-muted">
                      Locked WhatsApp Vault
                    </p>
                    <p className="tnum mt-1 font-display text-base font-bold text-ink">
                      +880 17XX-XXXXXX
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas p-3.5">
                  <p className="text-xs font-semibold text-ink-muted">
                    Covered Dhaka Areas
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {["Mirpur 10", "Mirpur DOHS", "Kazipara"].map((area) => (
                      <span
                        key={area}
                        className="rounded-full border border-[rgba(17,24,21,0.08)] bg-surface px-3 py-1 text-xs font-semibold text-ink"
                      >
                        {area}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-[rgba(234,88,12,0.28)] bg-apricot-soft px-4 py-2.5 text-sm font-bold text-[#9A3412]"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>Save Profile Edits (Locked · Phase 2)</span>
                </button>
              </div>
            </div>
          </section>
        ) : (
          /* TAB 2: INVENTORY, ORDERS & BAZAR LIST */
          <section
            aria-label="Seller inventory, delivery schedule, and bazar list preview"
            className="mt-6 space-y-6"
          >
            {/* Scenario Switcher + Top KPIs */}
            <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-display text-xl font-bold text-ink">
                    Daily Orders, Delivery Windows &amp; Bazar Calculator
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Read-only simulation powered by{" "}
                    <code className="rounded bg-canvas px-1.5 py-0.5 text-xs">
                      computeDailyInventoryPlan
                    </code>{" "}
                    — switch sample demand below to preview auto-calculated
                    bazar deficits.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Sample demand scenario"
                  className="flex flex-wrap gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setScenario("standard")}
                    className={`min-h-[44px] rounded-full border px-4 text-xs font-semibold transition-colors touch-manipulation ${
                      scenario === "standard"
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary hover:bg-subtle"
                    }`}
                  >
                    Today: 40 Orders
                  </button>
                  <button
                    type="button"
                    onClick={() => setScenario("peak")}
                    className={`min-h-[44px] rounded-full border px-4 text-xs font-semibold transition-colors touch-manipulation ${
                      scenario === "peak"
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary hover:bg-subtle"
                    }`}
                  >
                    Peak Weekday: 70 Orders
                  </button>
                </div>
              </div>

              {/* 4 KPI Summary Cards */}
              <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
                  <p className="text-xs font-medium text-ink-secondary">
                    Confirmed Orders
                  </p>
                  <p className="tnum mt-1 font-display text-2xl font-extrabold text-ink">
                    {inventoryPlan.totalOrdersCount}
                    <span className="text-sm font-medium text-ink-secondary">
                      /{inventoryPlan.totalCapacityBoxes} boxes
                    </span>
                  </p>
                </div>

                <div className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
                  <p className="text-xs font-medium text-ink-secondary">
                    Remaining Capacity
                  </p>
                  <p className="tnum mt-1 font-display text-2xl font-extrabold text-emerald-brand">
                    {inventoryPlan.remainingCapacityBoxes} boxes
                  </p>
                </div>

                <div className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
                  <p className="text-xs font-medium text-ink-secondary">
                    Estimated Bazar Budget
                  </p>
                  <p className="tnum mt-1 font-display text-2xl font-extrabold text-terracotta">
                    ৳{inventoryPlan.totalBazarBudgetBdt.toLocaleString("en-US")}
                  </p>
                </div>

                <div className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
                  <p className="text-xs font-medium text-ink-secondary">
                    Prep Readiness
                  </p>
                  <p className="mt-1 font-display text-sm font-bold text-ink">
                    {inventoryPlan.prepReadiness.readinessLabel}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* When to Deliver (Delivery Schedule & Batch Capacity) */}
              <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:col-span-5">
                <div className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-emerald-brand" aria-hidden="true" />
                  <h3 className="font-display text-lg font-bold text-ink">
                    When to Deliver (Batch Schedule)
                  </h3>
                </div>
                <p className="mt-1 text-xs text-ink-secondary">
                  Slot-wise order counts, remaining box capacity, and kitchen prep state.
                </p>

                <div className="mt-4 space-y-3">
                  {inventoryPlan.deliverySchedule.map((slot) => {
                    const statusMeta = PREP_STATUS_STYLES[slot.prepStatus];
                    return (
                      <article
                        key={slot.batchId}
                        className="rounded-[18px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wide text-emerald-brand">
                            {slot.deliverySlot} · {slot.batchDate}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>

                        <p className="mt-1.5 font-display text-sm font-bold text-ink">
                          {slot.deliveryWindowLabel}
                        </p>

                        <div className="mt-3 flex items-center justify-between text-xs text-ink-secondary">
                          <span className="tnum font-semibold text-ink">
                            {slot.ordersCount} / {slot.maxBoxes} boxes booked
                          </span>
                          <span className="tnum">
                            {slot.remainingBoxes} slots left ({slot.fillPercent}%)
                          </span>
                        </div>

                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-subtle">
                          <div
                            className="h-full rounded-full bg-emerald-brand transition-all duration-300"
                            style={{ width: `${slot.fillPercent}%` }}
                          />
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-4 py-3 text-xs text-ink-secondary">
                  <PackageCheck
                    className="h-4 w-4 shrink-0 text-emerald-brand"
                    aria-hidden="true"
                  />
                  <span>
                    Zero rider dispatch in Phase 1 — kitchens coordinate directly
                    with buyers via WhatsApp.
                  </span>
                </div>
              </div>

              {/* What to Buy (Auto-Calculated Bazar Shopping List) */}
              <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShoppingBasket
                      className="h-5 w-5 text-terracotta"
                      aria-hidden="true"
                    />
                    <h3 className="font-display text-lg font-bold text-ink">
                      What to Buy (Auto Bazar List)
                    </h3>
                  </div>
                  <span className="tnum rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-3 py-1 text-xs font-bold text-[#9A3412]">
                    Total Deficit: ৳{inventoryPlan.totalBazarBudgetBdt.toLocaleString("en-US")}
                  </span>
                </div>

                <p className="mt-1 text-xs text-ink-secondary">
                  Needed quantity minus current pantry stock across all booked boxes.
                </p>

                <div className="mt-4 space-y-2.5 sm:hidden">
                  {inventoryPlan.shoppingList.map((item) => (
                    <div
                      key={item.ingredientId}
                      className="rounded-[18px] border border-[rgba(17,24,21,0.08)] bg-canvas p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-ink">
                          {item.name}
                        </span>
                        <span
                          className={`tnum shrink-0 font-bold ${
                            item.toBuyQty > 0
                              ? "text-terracotta"
                              : "text-emerald-brand"
                          }`}
                        >
                          {item.toBuyQty > 0
                            ? `Buy ${item.toBuyQty} ${item.unit} · ৳${item.estimatedCostBdt.toLocaleString("en-US")}`
                            : "Stocked · ৳0"}
                        </span>
                      </div>
                      <div className="tnum mt-1.5 flex items-center justify-between text-[11px] text-ink-secondary">
                        <span>
                          Need: {item.requiredQty} {item.unit}
                        </span>
                        <span>
                          In stock: {item.currentStockQty} {item.unit}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 hidden overflow-x-auto rounded-[18px] border border-[rgba(17,24,21,0.08)] sm:block">
                  <table className="w-full min-w-[480px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[rgba(17,24,21,0.08)] bg-canvas text-xs font-semibold text-ink-secondary">
                        <th className="px-4 py-3">Ingredient</th>
                        <th className="px-3 py-3 text-right">Needed</th>
                        <th className="px-3 py-3 text-right">In Stock</th>
                        <th className="px-3 py-3 text-right">To Buy</th>
                        <th className="px-4 py-3 text-right">Est. Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[rgba(17,24,21,0.06)] bg-surface">
                      {inventoryPlan.shoppingList.map((item) => (
                        <tr key={item.ingredientId}>
                          <td className="px-4 py-3 font-semibold text-ink">
                            <span>{item.name}</span>
                            {item.needsReorder && item.toBuyQty === 0 ? (
                              <span className="ml-2 inline-block rounded-full bg-apricot-soft px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                                Low post-prep
                              </span>
                            ) : null}
                          </td>
                          <td className="tnum px-3 py-3 text-right text-ink-secondary">
                            {item.requiredQty} {item.unit}
                          </td>
                          <td className="tnum px-3 py-3 text-right text-ink-secondary">
                            {item.currentStockQty} {item.unit}
                          </td>
                          <td
                            className={`tnum px-3 py-3 text-right font-bold ${
                              item.toBuyQty > 0
                                ? "text-terracotta"
                                : "text-emerald-brand"
                            }`}
                          >
                            {item.toBuyQty > 0
                              ? `${item.toBuyQty} ${item.unit}`
                              : "Stocked"}
                          </td>
                          <td className="tnum px-4 py-3 text-right font-bold text-ink">
                            ৳{item.estimatedCostBdt.toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center gap-2 rounded-full border border-[rgba(234,88,12,0.28)] bg-apricot-soft px-5 py-2.5 text-sm font-bold text-[#9A3412]"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>Save Batch &amp; Bazar Plan (Locked · Phase 2)</span>
                  </button>

                  <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                    <ShieldCheck className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                    <span>API returns HTTP 423 until Phase 2 launch</span>
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        <div className="mt-8">
          <DisclaimerBanner />
        </div>
      </div>
    </main>
  );
}
