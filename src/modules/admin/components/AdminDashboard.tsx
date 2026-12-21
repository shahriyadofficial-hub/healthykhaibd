/**
 * Interactive 5-tab Apple-grade Admin Operations Console (`Pending Reviews`,
 * `Kitchens`, `Payouts`, `Leads Export`, `Co-Op Ads`) rendered strictly after
 * server-side DB-verified `role === 'admin'` gating in `src/app/admin/page.tsx`.
 *
 * Implements docs/01-BRANDING-DESIGN.md (§3–§6), docs/02-PRD.md (Story 6.2),
 * docs/06-SECURITY-ANTIFRAUD.md (§3.2, §4.1–§4.2), and AGENTS.md (§3, §5).
 */
"use client";

import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Star,
  Store,
  Wallet,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import type { KitchenVerificationTier } from "@/lib/supabase/types";
import { KitchenStudio } from "@/modules/admin/components/KitchenStudio";
import type {
  AdminAdPoolCycleItem,
  AdminDashboardData,
  AdminKitchenItem,
  AdminPendingReviewItem,
  AdminWithdrawalItem,
} from "@/modules/admin/service";
import {
  KITCHEN_DELIVERY_SLOT_VALUES,
  KITCHEN_DIET_TAG_VALUES,
  type KitchenDeliverySlotValue,
  type KitchenDietTagValue,
} from "@/modules/kitchens/schemas";
import { DHAKA_AREAS } from "@/modules/ojon-profile/calculations";

type AdminTabId =
  | "reviews"
  | "kitchens"
  | "studio"
  | "payouts"
  | "leads"
  | "ad-pool";
type KitchenFilterId = "all" | "pending" | "alerts";

interface AdminDashboardProps {
  readonly initialData: AdminDashboardData;
  readonly adminName: string;
}

interface StatusBanner {
  readonly tone: "success" | "error";
  readonly message: string;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const CLUSTER_OPTIONS = [
  { id: "cluster_dhanmondi", label: "Dhanmondi / Mohammadpur / Farmgate" },
  { id: "cluster_mirpur", label: "Mirpur Belt" },
  { id: "cluster_gulshan", label: "Gulshan / Banani / Bashundhara" },
  { id: "cluster_uttara", label: "Uttara / Nikunja" },
  { id: "cluster_central", label: "Motijheel / Khilgaon / Rampura" },
] as const;

const DIET_TAG_LABELS: Readonly<Record<KitchenDietTagValue, string>> = {
  high_protein: "High Protein",
  low_oil: "Low Oil",
  budget_student: "Budget Student",
  balanced_deshi: "Balanced Deshi",
};

const TIER_LABELS: Readonly<Record<KitchenVerificationTier, string>> = {
  listed: "Not taste checked",
  tasted: "Taste Checked",
  verified_partner: "Verified Partner",
};

/**
 * Formats ISO timestamps deterministically in UTC so SSR and client hydration never diverge.
 */
function formatUtcDate(iso: string | null): string {
  if (!iso) return "N/A";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const month = MONTH_NAMES[parsed.getUTCMonth()] ?? "Jan";
  const day = parsed.getUTCDate();
  const year = parsed.getUTCFullYear();
  return `${month} ${day}, ${year}`;
}

function getDefaultMondayIso(): string {
  const now = new Date();
  const day = now.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diffToMonday)
  );
  return monday.toISOString().slice(0, 10);
}

/**
 * Client-side Operations Dashboard mounted only for verified HealthyKhai admins.
 */
export function AdminDashboard({ initialData, adminName }: AdminDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTabId>("reviews");
  const [banner, setBanner] = useState<StatusBanner | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Stateful collections hydrated from server-side DB queries and mutated optimistically after API confirmation.
  // Resynced whenever `router.refresh()` delivers a newer server snapshot (`initialData.generatedAt`),
  // ensuring refreshed 60-second signed receipt URLs and newly submitted reviews/payouts appear immediately
  // without resetting `activeTab` or `banner`.
  const [syncedGeneratedAt, setSyncedGeneratedAt] = useState(
    initialData.generatedAt
  );
  const [pendingReviews, setPendingReviews] = useState<AdminPendingReviewItem[]>(
    () => [...initialData.pendingReviews]
  );
  const [kitchens, setKitchens] = useState<AdminKitchenItem[]>(() => [
    ...initialData.kitchens,
  ]);
  const [withdrawals, setWithdrawals] = useState<AdminWithdrawalItem[]>(() => [
    ...initialData.processingWithdrawals,
  ]);
  const [adCycles, setAdCycles] = useState<AdminAdPoolCycleItem[]>(() => [
    ...initialData.adPoolCycles,
  ]);

  if (initialData.generatedAt !== syncedGeneratedAt) {
    setSyncedGeneratedAt(initialData.generatedAt);
    setPendingReviews([...initialData.pendingReviews]);
    setKitchens([...initialData.kitchens]);
    setWithdrawals([...initialData.processingWithdrawals]);
    setAdCycles([...initialData.adPoolCycles]);
  }

  // Per-item busy & input states
  const [kitchenFilter, setKitchenFilter] = useState<KitchenFilterId>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [openReceiptId, setOpenReceiptId] = useState<string | null>(null);
  const [txnInputs, setTxnInputs] = useState<Record<string, string>>({});
  const [copiedWhatsAppSummary, setCopiedWhatsAppSummary] = useState(false);

  // Add Kitchen collapsible form state
  const [showAddKitchen, setShowAddKitchen] = useState(false);
  const [newKitchenName, setNewKitchenName] = useState("");
  const [newKitchenTagline, setNewKitchenTagline] = useState("");
  const [newKitchenDesc, setNewKitchenDesc] = useState("");
  const [newKitchenAreas, setNewKitchenAreas] = useState<string[]>(["mirpur-10"]);
  const [newKitchenMinPrice, setNewKitchenMinPrice] = useState("160");
  const [newKitchenDemoPrice, setNewKitchenDemoPrice] = useState("140");
  const [newKitchenDemoText, setNewKitchenDemoText] = useState(
    "First Demo: ৳140 · Save ৳20"
  );
  const [newKitchenDietTags, setNewKitchenDietTags] = useState<
    KitchenDietTagValue[]
  >(["high_protein", "low_oil"]);
  const [newKitchenSlots, setNewKitchenSlots] = useState<
    KitchenDeliverySlotValue[]
  >(["lunch", "dinner"]);
  const [newKitchenTier, setNewKitchenTier] =
    useState<KitchenVerificationTier>("listed");
  const [newKitchenActive, setNewKitchenActive] = useState(true);
  const [newKitchenWhatsapp, setNewKitchenWhatsapp] = useState("");
  const [isCreatingKitchen, setIsCreatingKitchen] = useState(false);

  // Co-Op Meta Ad Pool publish form state
  const [adClusterId, setAdClusterId] = useState<string>(CLUSTER_OPTIONS[0].id);
  const [adWeekStart, setAdWeekStart] = useState<string>(() =>
    getDefaultMondayIso()
  );
  const [adTotalSpend, setAdTotalSpend] = useState("3000");
  const [adLeadsGenerated, setAdLeadsGenerated] = useState("45");
  const [adProofUrl, setAdProofUrl] = useState("");
  const [selectedAdKitchenIds, setSelectedAdKitchenIds] = useState<string[]>(
    () => initialData.kitchens.slice(0, 1).map((k) => k.id)
  );
  const [isPublishingAd, setIsPublishingAd] = useState(false);

  const flaggedKitchensCount = kitchens.filter((k) => k.complaintAlert).length;
  const pendingApplicationsCount = kitchens.filter((k) => !k.isActive).length;
  const flaggedPayoutsCount = withdrawals.filter(
    (w) => w.isSharedPayoutFlagged
  ).length;
  const activeKitchensCount = kitchens.filter((k) => k.isActive).length;
  const filteredKitchens = kitchens.filter((k) => {
    if (kitchenFilter === "pending") return !k.isActive;
    if (kitchenFilter === "alerts") return k.complaintAlert;
    return true;
  });

  function showSuccess(message: string) {
    setBanner({ tone: "success", message });
  }

  function showError(message: string) {
    setBanner({ tone: "error", message });
  }

  function handleRefreshData() {
    setIsRefreshing(true);
    router.refresh();
    window.setTimeout(() => setIsRefreshing(false), 450);
  }

  async function handleModerateReview(
    reviewId: string,
    decision: "approve" | "reject"
  ) {
    setBusyId(reviewId);
    setBanner(null);

    try {
      const response = await fetch(`/api/admin/reviews/${reviewId}/moderate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reason: reviewNotes[reviewId]?.trim() || undefined,
        }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: { message?: string };
      };

      if (!response.ok || !payload.ok) {
        showError(payload.error?.message ?? "Could not moderate review.");
        return;
      }

      setPendingReviews((prev) => prev.filter((r) => r.id !== reviewId));
      showSuccess(
        decision === "approve"
          ? "Review approved, +৳10 HealthyWallet credit promoted to Available and kitchen cache revalidated."
          : "Review rejected, pending credit reversed and logged to audit trail."
      );
      router.refresh();
    } catch {
      showError("Network error while moderating review. Please retry.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkWithdrawalPaid(ledgerId: string) {
    const providerTxnId = (txnInputs[ledgerId] ?? "").trim();
    if (providerTxnId.length < 4) {
      showError("Enter a valid bKash/Nagad transaction ID (at least 4 characters).");
      return;
    }

    setBusyId(ledgerId);
    setBanner(null);

    try {
      const response = await fetch(`/api/admin/withdrawals/${ledgerId}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerTxnId }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: { message?: string };
      };

      if (!response.ok || !payload.ok) {
        showError(payload.error?.message ?? "Could not mark payout as paid.");
        return;
      }

      setWithdrawals((prev) => prev.filter((w) => w.id !== ledgerId));
      showSuccess(`Withdrawal marked paid (TxnID: ${providerTxnId}).`);
      router.refresh();
    } catch {
      showError("Network error while updating payout. Please retry.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleKitchenActive(kitchen: AdminKitchenItem) {
    setBusyId(kitchen.id);
    setBanner(null);

    try {
      const response = await fetch(`/api/admin/kitchens/${kitchen.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !kitchen.isActive }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        data?: { kitchen: AdminKitchenItem };
        error?: { message?: string };
      };

      if (!response.ok || !payload.ok || !payload.data) {
        showError(payload.error?.message ?? "Could not update kitchen status.");
        return;
      }

      const updated = payload.data.kitchen;
      setKitchens((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      showSuccess(
        updated.isActive
          ? `${updated.name} is now live on the directory.`
          : `${updated.name} paused/delisted immediately and hidden from public pages.`
      );
    } catch {
      showError("Network error while updating kitchen status.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleChangeKitchenTier(
    kitchen: AdminKitchenItem,
    verificationTier: KitchenVerificationTier
  ) {
    setBusyId(kitchen.id);
    setBanner(null);

    try {
      const response = await fetch(`/api/admin/kitchens/${kitchen.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verificationTier }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        data?: { kitchen: AdminKitchenItem };
        error?: { message?: string };
      };

      if (!response.ok || !payload.ok || !payload.data) {
        showError(payload.error?.message ?? "Could not update verification tier.");
        return;
      }

      const updated = payload.data.kitchen;
      setKitchens((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      showSuccess(
        `Updated ${updated.name} badge to ${TIER_LABELS[updated.verificationTier]}.`
      );
    } catch {
      showError("Network error while updating verification tier.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateKitchen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCreatingKitchen(true);
    setBanner(null);

    try {
      const response = await fetch("/api/admin/kitchens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newKitchenName,
          tagline: newKitchenTagline,
          description: newKitchenDesc,
          areaSlugs: newKitchenAreas,
          minMealPrice: Number(newKitchenMinPrice),
          demoPrice: newKitchenDemoPrice.trim()
            ? Number(newKitchenDemoPrice)
            : null,
          demoOfferText: newKitchenDemoText.trim() || null,
          dietTags: newKitchenDietTags,
          deliverySlots: newKitchenSlots,
          verificationTier: newKitchenTier,
          isActive: newKitchenActive,
          whatsappNumber: newKitchenWhatsapp.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as {
        ok: boolean;
        data?: { kitchen: AdminKitchenItem };
        error?: { message?: string };
      };

      if (!response.ok || !payload.ok || !payload.data) {
        showError(payload.error?.message ?? "Could not create kitchen.");
        return;
      }

      setKitchens((prev) => [payload.data!.kitchen, ...prev]);
      setNewKitchenName("");
      setNewKitchenTagline("");
      setNewKitchenDesc("");
      setNewKitchenWhatsapp("");
      setNewKitchenTier("listed");
      setShowAddKitchen(false);
      showSuccess(`Created kitchen "${payload.data.kitchen.name}" and revalidated directory.`);
    } catch {
      showError("Network error while creating kitchen.");
    } finally {
      setIsCreatingKitchen(false);
    }
  }

  async function handleCopyWhatsAppLeadsSummary() {
    try {
      const response = await fetch("/api/admin/leads/export?days=7&format=whatsapp");
      const payload = (await response.json()) as {
        ok: boolean;
        data?: { text?: string };
        error?: { message?: string };
      };

      if (!response.ok || !payload.ok || !payload.data?.text) {
        showError(payload.error?.message ?? "Could not prepare WhatsApp summary.");
        return;
      }

      await navigator.clipboard.writeText(payload.data.text);
      setCopiedWhatsAppSummary(true);
      showSuccess("Copied 7-day kitchen WhatsApp lead summary to clipboard.");
      window.setTimeout(() => setCopiedWhatsAppSummary(false), 2500);
    } catch {
      showError("Clipboard copy failed. Use Download Weekly CSV instead.");
    }
  }

  async function handlePublishAdCycle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedAdKitchenIds.length === 0) {
      showError("Select at least one participating kitchen for this Co-Op cycle.");
      return;
    }

    setIsPublishingAd(true);
    setBanner(null);

    const totalSpend = Math.max(0, Math.round(Number(adTotalSpend) || 0));
    const totalLeads = Math.max(0, Math.round(Number(adLeadsGenerated) || 0));
    const perKitchenContribution = Math.round(
      totalSpend / selectedAdKitchenIds.length
    );

    const leadsByKitchenId = new Map(
      initialData.weeklyLeads.map((row) => [row.kitchenId, row.totalReveals])
    );

    const participatingKitchens = selectedAdKitchenIds
      .map((id) => kitchens.find((k) => k.id === id))
      .filter((k): k is AdminKitchenItem => Boolean(k))
      .map((k) => ({
        kitchenId: k.id,
        name: k.name,
        contributionBdt: perKitchenContribution,
        reveals: leadsByKitchenId.get(k.id) ?? 0,
      }));

    try {
      const response = await fetch("/api/admin/ad-pool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clusterId: adClusterId,
          weekStart: adWeekStart,
          totalSpendBdt: totalSpend,
          participatingKitchens,
          leadsGenerated: totalLeads,
          proofScreenshotUrl: adProofUrl.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as {
        ok: boolean;
        data?: { cycle: AdminAdPoolCycleItem };
        error?: { message?: string };
      };

      if (!response.ok || !payload.ok || !payload.data) {
        showError(payload.error?.message ?? "Could not publish Co-Op ad cycle.");
        return;
      }

      const published = payload.data.cycle;
      setAdCycles((prev) => {
        const filtered = prev.filter((c) => c.id !== published.id);
        return [published, ...filtered];
      });
      setAdProofUrl("");
      showSuccess(
        `Published Co-Op Ad cycle for ${published.clusterId} (${published.weekStart}).`
      );
    } catch {
      showError("Network error while publishing Co-Op ad cycle.");
    } finally {
      setIsPublishingAd(false);
    }
  }

  function toggleStringSelection(
    list: string[],
    value: string,
    setter: (next: string[]) => void
  ) {
    if (list.includes(value)) {
      if (list.length > 1) {
        setter(list.filter((item) => item !== value));
      }
    } else {
      setter([...list, value]);
    }
  }

  const tabs: ReadonlyArray<{
    readonly id: AdminTabId;
    readonly label: string;
    readonly badge?: number;
    readonly alert?: boolean;
  }> = [
    {
      id: "reviews",
      label: "Pending Reviews",
      badge: pendingReviews.length,
    },
    {
      id: "kitchens",
      label: "Kitchens",
      badge:
        flaggedKitchensCount > 0
          ? flaggedKitchensCount
          : pendingApplicationsCount > 0
            ? pendingApplicationsCount
            : kitchens.length,
      alert: flaggedKitchensCount > 0 || pendingApplicationsCount > 0,
    },
    {
      id: "studio",
      label: "Kitchen Studio",
      badge: kitchens.length,
    },
    {
      id: "payouts",
      label: "Payouts",
      badge: withdrawals.length,
      alert: flaggedPayoutsCount > 0,
    },
    {
      id: "leads",
      label: "Leads Export",
      badge: initialData.summary.weeklyLeadsCount,
    },
    {
      id: "ad-pool",
      label: "Co-Op Ads",
      badge: adCycles.length,
    },
  ];

  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8"
    >
      {/* Header & Refresh Bar */}
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 inline-flex items-center gap-2 rounded-full border border-emerald-brand/20 bg-mint-soft px-3 py-1 text-xs font-medium text-emerald-deep">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Verified Admin · {adminName}</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            HealthyKhai Operations Console
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Moderate photo reviews, oversee Dhaka kitchens, verify ৳100 payouts, and publish weekly Co-Op ad transparency.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshData}
          disabled={isRefreshing}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-full border border-ink/10 bg-surface px-4 py-2.5 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(17,24,21,0.04)] transition-colors hover:bg-subtle disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw
            className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh data</span>
        </button>
      </header>

      {/* Compact Operational KPI Strip */}
      <section
        aria-label="Operations overview"
        className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <div className="rounded-[20px] border border-ink/10 bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">Pending reviews</p>
          <p className="tnum mt-1 font-display text-2xl font-bold text-ink">
            {pendingReviews.length}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">
            +৳10 approval queue
          </p>
        </div>

        <div
          className={`rounded-[20px] border p-4 ${
            flaggedPayoutsCount > 0
              ? "border-terracotta/40 bg-apricot-soft"
              : "border-ink/10 bg-surface"
          }`}
        >
          <p className="text-xs font-medium text-ink-muted">Processing payouts</p>
          <p className="tnum mt-1 font-display text-2xl font-bold text-ink">
            {withdrawals.length}
          </p>
          <p
            className={`mt-0.5 text-xs ${
              flaggedPayoutsCount > 0
                ? "font-semibold text-terracotta"
                : "text-ink-secondary"
            }`}
          >
            {flaggedPayoutsCount > 0
              ? `${flaggedPayoutsCount} shared-number alert`
              : "0 fraud flags"}
          </p>
        </div>

        <div
          className={`rounded-[20px] border p-4 ${
            flaggedKitchensCount > 0
              ? "border-terracotta/40 bg-apricot-soft"
              : "border-ink/10 bg-surface"
          }`}
        >
          <p className="text-xs font-medium text-ink-muted">Active kitchens</p>
          <p className="tnum mt-1 font-display text-2xl font-bold text-ink">
            {activeKitchensCount}
            <span className="text-sm font-normal text-ink-muted">
              /{kitchens.length}
            </span>
          </p>
          <p
            className={`mt-0.5 text-xs ${
              flaggedKitchensCount > 0 || pendingApplicationsCount > 0
                ? "font-semibold text-terracotta-ink"
                : "text-ink-secondary"
            }`}
          >
            {flaggedKitchensCount > 0
              ? `${flaggedKitchensCount} with 2+ complaints`
              : pendingApplicationsCount > 0
                ? `${pendingApplicationsCount} pending application${pendingApplicationsCount === 1 ? "" : "s"}`
                : "All healthy"}
          </p>
        </div>

        <div className="rounded-[20px] border border-ink/10 bg-surface p-4">
          <p className="text-xs font-medium text-ink-muted">7-day WhatsApp leads</p>
          <p className="tnum mt-1 font-display text-2xl font-bold text-emerald-brand">
            {initialData.summary.weeklyLeadsCount}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Across {initialData.weeklyLeads.length} kitchens
          </p>
        </div>
      </section>

      {/* Live Action Status Banner */}
      {banner ? (
        <div
          role="status"
          className={`mb-5 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            banner.tone === "success"
              ? "border-emerald-brand/25 bg-mint-soft text-emerald-deep"
              : "border-terracotta/35 bg-apricot-soft text-ink"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.tone === "success" ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand"
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-terracotta"
                aria-hidden="true"
              />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss message"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full hover:bg-ink/5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* 5-Tab Segmented Navigation */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="mb-6 flex flex-wrap gap-2 rounded-[22px] border border-ink/10 bg-surface p-2"
      >
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                isSelected
                  ? "bg-emerald-brand text-surface"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined ? (
                <span
                  className={`tnum inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold ${
                    tab.alert
                      ? "bg-terracotta text-surface"
                      : isSelected
                        ? "bg-surface/20 text-surface"
                        : "bg-subtle text-ink"
                  }`}
                >
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PENDING REVIEWS */}
      {activeTab === "reviews" ? (
        <section aria-label="Pending photo reviews" className="space-y-4">
          {pendingReviews.length === 0 ? (
            <div className="rounded-[24px] border border-ink/10 bg-surface p-8 text-center">
              <CheckCircle2
                className="mx-auto h-8 w-8 text-emerald-brand"
                aria-hidden="true"
              />
              <h2 className="mt-3 font-display text-lg font-bold text-ink">
                Review queue is clear
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                All verified meal photo reviews have been moderated.
              </p>
            </div>
          ) : (
            pendingReviews.map((review) => {
              const isBusy = busyId === review.id;
              const isReceiptOpen = openReceiptId === review.id;
              return (
                <article
                  key={review.id}
                  className={`rounded-[24px] border bg-surface p-5 ${
                    review.hygieneFlag
                      ? "border-terracotta/50"
                      : "border-ink/10"
                  }`}
                >
                  <div className="flex flex-col gap-4 lg:flex-row">
                    {/* Meal Photo Thumbnail */}
                    <div className="w-full shrink-0 lg:w-52">
                      <div className="aspect-[16/10] overflow-hidden rounded-2xl border border-ink/10 bg-subtle">
                        {/* Standard img supports both local offline previews and remote Supabase public-media URLs. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={review.mealPhotoUrl}
                          alt={`Submitted meal photo for ${review.kitchenName}`}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>

                      {review.hasReceipt ? (
                        <div className="mt-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenReceiptId(isReceiptOpen ? null : review.id)
                            }
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-ink/15 bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:bg-subtle"
                          >
                            <Eye className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                            <span>
                              {isReceiptOpen
                                ? "Hide private receipt"
                                : "View 60s signed receipt"}
                            </span>
                          </button>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-ink-muted">
                          No receipt uploaded (meal photo only)
                        </p>
                      )}
                    </div>

                    {/* Review Metadata & Actions */}
                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-lg font-bold text-ink">
                          {review.kitchenName}
                        </h2>
                        <span className="tnum inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink">
                          <Star
                            className="h-3.5 w-3.5 fill-turmeric text-turmeric"
                            aria-hidden="true"
                          />
                          {review.ratingOverall}/5
                        </span>
                        {review.rewardEligible ? (
                          <span className="tnum rounded-full bg-mint-soft px-2.5 py-1 text-xs font-semibold text-emerald-deep">
                            +৳10 Pending Credit
                          </span>
                        ) : (
                          <span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary">
                            Unrewarded (cap)
                          </span>
                        )}
                        {review.hygieneFlag ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-apricot-soft px-2.5 py-1 text-xs font-semibold text-terracotta-ink">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            Hygiene flag
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-ink-muted">
                        By <strong className="text-ink">{review.reviewerName}</strong> ·{" "}
                        {formatUtcDate(review.createdAt)}
                        {review.demoCode ? ` · Demo code: ${review.demoCode}` : ""}
                      </p>

                      <p className="rounded-2xl bg-canvas p-3.5 text-sm leading-relaxed text-ink">
                        {review.comment}
                      </p>

                      {/* 60-Second Private Receipt Proof Drawer */}
                      {isReceiptOpen && review.receiptSignedUrl ? (
                        <div className="rounded-2xl border border-emerald-brand/25 bg-canvas p-3.5">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-emerald-deep">
                              Private receipt proof (60-second signed link)
                            </span>
                            <a
                              href={review.receiptSignedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-2 text-xs font-semibold text-emerald-brand underline"
                            >
                              <span>Open in new tab</span>
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          </div>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={review.receiptSignedUrl}
                            alt={`Private receipt proof for ${review.kitchenName}`}
                            className="max-h-64 w-auto rounded-xl border border-ink/10 object-contain"
                          />
                        </div>
                      ) : null}

                      {/* Moderation Note + Approve / Reject */}
                      <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={reviewNotes[review.id] ?? ""}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({
                              ...prev,
                              [review.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional moderation note (saved in audit log)"
                          aria-label={`Moderation note for ${review.kitchenName}`}
                          className="min-h-[44px] flex-1 rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none"
                        />

                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleModerateReview(review.id, "approve")}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald-brand px-4 py-2 text-sm font-semibold text-surface transition-opacity hover:opacity-95 disabled:opacity-50 sm:flex-none"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {review.rewardEligible ? "Approve (+৳10)" : "Approve"}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleModerateReview(review.id, "reject")}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-terracotta/40 bg-apricot-soft px-4 py-2 text-sm font-semibold text-terracotta-ink transition-colors hover:bg-terracotta hover:text-surface disabled:opacity-50 sm:flex-none"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : null}

      {/* TAB 2: KITCHENS */}
      {activeTab === "kitchens" ? (
        <section aria-label="Kitchen directory management" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Dhaka Partner Kitchens ({kitchens.length})
              </h2>
              <p className="text-xs text-ink-secondary">
                Listings with 2 or more complaints are pinned to the top for fast delisting review.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAddKitchen((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-sm font-semibold text-surface transition-opacity hover:opacity-95"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{showAddKitchen ? "Close form" : "Add kitchen"}</span>
            </button>
          </div>

          {/* Kitchen Queue Filter Pills (All vs Pending Applications vs Complaint Alerts) */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setKitchenFilter("all")}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors ${
                kitchenFilter === "all"
                  ? "border-emerald-brand bg-emerald-brand text-surface"
                  : "border-ink/15 bg-surface text-ink-secondary hover:bg-subtle"
              }`}
            >
              <span>All Kitchens</span>
              <span className="tnum rounded-full bg-surface/20 px-1.5 py-0.5 text-[11px] font-bold">
                {kitchens.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setKitchenFilter("pending")}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors ${
                kitchenFilter === "pending"
                  ? "border-terracotta bg-terracotta text-surface"
                  : pendingApplicationsCount > 0
                    ? "border-terracotta/40 bg-apricot-soft text-terracotta-ink hover:bg-apricot-soft/80"
                    : "border-ink/15 bg-surface text-ink-secondary hover:bg-subtle"
              }`}
            >
              <span>Pending Applications</span>
              <span className="tnum rounded-full bg-surface/25 px-1.5 py-0.5 text-[11px] font-bold">
                {pendingApplicationsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setKitchenFilter("alerts")}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors ${
                kitchenFilter === "alerts"
                  ? "border-terracotta bg-terracotta text-surface"
                  : "border-ink/15 bg-surface text-ink-secondary hover:bg-subtle"
              }`}
            >
              <span>Complaint Alerts</span>
              <span className="tnum rounded-full bg-surface/20 px-1.5 py-0.5 text-[11px] font-bold">
                {flaggedKitchensCount}
              </span>
            </button>
          </div>

          {showAddKitchen ? (
            <form
              onSubmit={handleCreateKitchen}
              className="space-y-4 rounded-[24px] border border-emerald-brand/25 bg-surface p-5"
            >
              <h3 className="font-display text-base font-bold text-ink">
                Create new Dhaka kitchen listing
              </h3>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Kitchen name
                  </span>
                  <input
                    required
                    minLength={2}
                    value={newKitchenName}
                    onChange={(e) => setNewKitchenName(e.target.value)}
                    placeholder="e.g. Deshi Protein Tiffin Dhanmondi"
                    className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Owner WhatsApp (locked vault)
                  </span>
                  <input
                    value={newKitchenWhatsapp}
                    onChange={(e) => setNewKitchenWhatsapp(e.target.value)}
                    placeholder="01712-345678 or +8801..."
                    className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Tagline
                  </span>
                  <input
                    required
                    minLength={4}
                    value={newKitchenTagline}
                    onChange={(e) => setNewKitchenTagline(e.target.value)}
                    placeholder="Low-oil homemade high-protein boxes for students & offices"
                    className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Description
                  </span>
                  <textarea
                    required
                    minLength={10}
                    rows={3}
                    value={newKitchenDesc}
                    onChange={(e) => setNewKitchenDesc(e.target.value)}
                    placeholder="Oil quality, portion hygiene, container details, delivery cutoffs..."
                    className="w-full rounded-xl border border-ink/15 bg-canvas p-3.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Starting meal price (৳)
                  </span>
                  <input
                    type="number"
                    required
                    min={50}
                    max={5000}
                    value={newKitchenMinPrice}
                    onChange={(e) => setNewKitchenMinPrice(e.target.value)}
                    className="tnum min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-secondary">
                    First demo price (৳, optional)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={5000}
                    value={newKitchenDemoPrice}
                    onChange={(e) => setNewKitchenDemoPrice(e.target.value)}
                    className="tnum min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Demo badge label
                  </span>
                  <input
                    value={newKitchenDemoText}
                    onChange={(e) => setNewKitchenDemoText(e.target.value)}
                    placeholder="First Demo: ৳140 · Save ৳20"
                    className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </label>

                <div className="flex flex-col justify-end space-y-1">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Taste check status
                  </span>
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={
                        newKitchenTier === "tasted" ||
                        newKitchenTier === "verified_partner"
                      }
                      onChange={(e) =>
                        setNewKitchenTier(e.target.checked ? "tasted" : "listed")
                      }
                      className="h-4 w-4 accent-emerald-brand"
                    />
                    <span>Taste checked (show badge)</span>
                  </label>
                  <p className="text-[11px] text-ink-muted">
                    Only check if we have actually tasted this kitchen&apos;s food.
                  </p>
                </div>
              </div>

              {/* Dhaka Areas */}
              <div>
                <p className="mb-2 text-xs font-semibold text-ink-secondary">
                  Covered Dhaka areas
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DHAKA_AREAS.map((area) => {
                    const selected = newKitchenAreas.includes(area.slug);
                    return (
                      <button
                        key={area.slug}
                        type="button"
                        onClick={() =>
                          toggleStringSelection(
                            newKitchenAreas,
                            area.slug,
                            setNewKitchenAreas
                          )
                        }
                        className={`min-h-[44px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                          selected
                            ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                            : "border-ink/15 bg-canvas text-ink-secondary"
                        }`}
                      >
                        {area.nameEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Diet Tags & Slots */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold text-ink-secondary">
                    Diet tags
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {KITCHEN_DIET_TAG_VALUES.map((tag) => {
                      const selected = newKitchenDietTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            toggleStringSelection(
                              newKitchenDietTags,
                              tag,
                              (next) =>
                                setNewKitchenDietTags(next as KitchenDietTagValue[])
                            )
                          }
                          className={`min-h-[44px] rounded-full border px-3 text-xs font-semibold ${
                            selected
                              ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                              : "border-ink/15 bg-canvas text-ink-secondary"
                          }`}
                        >
                          {DIET_TAG_LABELS[tag]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-ink-secondary">
                    Delivery slots & visibility
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {KITCHEN_DELIVERY_SLOT_VALUES.map((slot) => {
                      const selected = newKitchenSlots.includes(slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() =>
                            toggleStringSelection(
                              newKitchenSlots,
                              slot,
                              (next) =>
                                setNewKitchenSlots(
                                  next as KitchenDeliverySlotValue[]
                                )
                            )
                          }
                          className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold capitalize ${
                            selected
                              ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                              : "border-ink/15 bg-canvas text-ink-secondary"
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}

                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-ink/15 bg-canvas px-3.5 text-xs font-semibold text-ink">
                      <input
                        type="checkbox"
                        checked={newKitchenActive}
                        onChange={(e) => setNewKitchenActive(e.target.checked)}
                        className="h-4 w-4 accent-emerald-brand"
                      />
                      <span>Publish live now</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddKitchen(false)}
                  className="min-h-[44px] rounded-full border border-ink/15 px-4 text-sm font-semibold text-ink-secondary hover:bg-subtle"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingKitchen}
                  className="min-h-[44px] rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface hover:opacity-95 disabled:opacity-50"
                >
                  {isCreatingKitchen ? "Saving..." : "Create kitchen"}
                </button>
              </div>
            </form>
          ) : null}

          <div className="space-y-3">
            {filteredKitchens.length === 0 ? (
              <div className="rounded-[24px] border border-ink/10 bg-surface p-8 text-center text-sm text-ink-secondary">
                No kitchens match the selected filter.
              </div>
            ) : (
              filteredKitchens.map((kitchen) => {
                const isBusy = busyId === kitchen.id;
                return (
                  <article
                    key={kitchen.id}
                    className={`rounded-[24px] border p-5 ${
                      kitchen.complaintAlert
                        ? "border-terracotta bg-apricot-soft/70"
                        : !kitchen.isActive
                          ? "border-terracotta/35 bg-apricot-soft/40"
                          : "border-ink/10 bg-surface"
                    }`}
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Store
                            className="h-4 w-4 text-emerald-brand"
                            aria-hidden="true"
                          />
                          <h3 className="font-display text-base font-bold text-ink">
                            {kitchen.name}
                          </h3>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              kitchen.isActive
                                ? "bg-mint-soft text-emerald-deep"
                                : "bg-apricot-soft text-terracotta-ink"
                            }`}
                          >
                            {kitchen.isActive ? "Live" : "Pending Application / Draft"}
                          </span>
                          {kitchen.complaintAlert ? (
                            <span className="tnum inline-flex items-center gap-1 rounded-full bg-terracotta px-2.5 py-0.5 text-xs font-bold text-surface">
                              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                              Delist review · {kitchen.complaintCount} complaints
                            </span>
                          ) : null}
                        </div>

                        <p className="text-sm text-ink-secondary">
                          {kitchen.tagline}
                        </p>

                        <div className="tnum flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                          <span>Starts ৳{kitchen.minMealPrice}</span>
                          {kitchen.demoPrice ? (
                            <span>Demo ৳{kitchen.demoPrice}</span>
                          ) : null}
                          <span>
                            Rating {kitchen.avgRating.toFixed(1)} ({kitchen.reviewCount}{" "}
                            reviews)
                          </span>
                          <span>Areas: {kitchen.areaSlugs.join(", ")}</span>
                          {kitchen.contact.whatsappNumber ? (
                            <span className="font-semibold text-ink">
                              Locked WA: {kitchen.contact.whatsappNumber}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                            kitchen.verificationTier === "tasted" ||
                            kitchen.verificationTier === "verified_partner"
                              ? "border-emerald-brand/30 bg-mint-soft text-emerald-deep"
                              : "border-ink/15 bg-surface text-ink-secondary"
                          } ${isBusy ? "opacity-50" : ""}`}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Taste checked for ${kitchen.name}`}
                            disabled={isBusy}
                            checked={
                              kitchen.verificationTier === "tasted" ||
                              kitchen.verificationTier === "verified_partner"
                            }
                            onChange={(e) =>
                              handleChangeKitchenTier(
                                kitchen,
                                e.target.checked ? "tasted" : "listed"
                              )
                            }
                            className="h-4 w-4 accent-emerald-brand"
                          />
                          <span>
                            {kitchen.verificationTier === "verified_partner"
                              ? "Verified Partner"
                              : kitchen.verificationTier === "tasted"
                                ? "Taste Checked"
                                : "Taste checked"}
                          </span>
                        </label>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleKitchenActive(kitchen)}
                          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors disabled:opacity-50 ${
                            kitchen.isActive
                              ? "border border-terracotta/40 bg-apricot-soft text-terracotta-ink hover:bg-terracotta hover:text-surface"
                              : "bg-emerald-brand text-surface hover:opacity-95"
                          }`}
                        >
                          {kitchen.isActive ? (
                            <>
                              <PauseCircle className="h-4 w-4" aria-hidden="true" />
                              <span>Pause / Delist</span>
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-4 w-4" aria-hidden="true" />
                              <span>Approve &amp; Go Live</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      ) : null}

      {/* TAB 3: PAYOUTS */}
      {activeTab === "payouts" ? (
        <section aria-label="Withdrawal payouts queue" className="space-y-4">
          {withdrawals.length === 0 ? (
            <div className="rounded-[24px] border border-ink/10 bg-surface p-8 text-center">
              <Wallet
                className="mx-auto h-8 w-8 text-emerald-brand"
                aria-hidden="true"
              />
              <h2 className="mt-3 font-display text-lg font-bold text-ink">
                No pending withdrawals
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Verified ৳100+ bKash and Nagad withdrawal requests will queue here.
              </p>
            </div>
          ) : (
            withdrawals.map((payout) => {
              const isBusy = busyId === payout.id;
              return (
                <article
                  key={payout.id}
                  className={`rounded-[24px] border p-5 ${
                    payout.isSharedPayoutFlagged
                      ? "border-terracotta bg-apricot-soft"
                      : "border-ink/10 bg-surface"
                  }`}
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tnum font-display text-xl font-bold text-ink">
                          ৳{payout.amountBdt}
                        </span>
                        <span className="rounded-full bg-subtle px-2.5 py-0.5 text-xs font-semibold uppercase text-ink">
                          {payout.payoutMethod ?? "wallet"}
                        </span>
                        <span className="tnum text-sm font-semibold text-ink">
                          {payout.payoutNumber ?? "No number"}
                        </span>
                        {payout.isSharedPayoutFlagged ? (
                          <span className="tnum inline-flex items-center gap-1 rounded-full bg-terracotta px-2.5 py-1 text-xs font-bold text-surface">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            Multi-Account Payout Warning ({payout.sharedAccountCount}{" "}
                            accounts)
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-ink-secondary">
                        Requested by <strong className="text-ink">{payout.userName}</strong>{" "}
                        · {formatUtcDate(payout.createdAt)}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={txnInputs[payout.id] ?? ""}
                        onChange={(e) =>
                          setTxnInputs((prev) => ({
                            ...prev,
                            [payout.id]: e.target.value,
                          }))
                        }
                        placeholder="bKash/Nagad TxnID (min 4 chars)"
                        aria-label={`Provider transaction ID for ${payout.userName}`}
                        className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none sm:w-64"
                      />

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleMarkWithdrawalPaid(payout.id)}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface hover:opacity-95 disabled:opacity-50"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Mark Paid</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : null}

      {/* TAB 4: LEADS EXPORT */}
      {activeTab === "leads" ? (
        <section aria-label="Weekly leads export" className="space-y-4">
          <div className="flex flex-col gap-3 rounded-[24px] border border-ink/10 bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Weekly WhatsApp Lead Attribution (Last 7 Days)
              </h2>
              <p className="mt-0.5 text-sm text-ink-secondary">
                Formula-safe CSV export for Sunday partner ROI updates and Co-Op Ad reconciliation.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href="/api/admin/leads/export?days=7&format=csv"
                download
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-sm font-semibold text-surface hover:opacity-95"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download Weekly CSV</span>
              </a>

              <button
                type="button"
                onClick={handleCopyWhatsAppLeadsSummary}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-ink/15 bg-canvas px-4 py-2 text-sm font-semibold text-ink hover:bg-subtle"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>
                  {copiedWhatsAppSummary
                    ? "Copied summary"
                    : "Copy WhatsApp Summary"}
                </span>
              </button>
            </div>
          </div>

          {initialData.weeklyLeads.length === 0 ? (
            <div className="rounded-[24px] border border-ink/10 bg-surface p-8 text-center text-sm text-ink-secondary">
              No kitchen WhatsApp reveals logged in the last 7 days yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[24px] border border-ink/10 bg-surface">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-ink/10 text-xs font-semibold text-ink-muted">
                    <th className="px-5 py-3.5">Kitchen</th>
                    <th className="px-4 py-3.5 text-right">Reveals (7d)</th>
                    <th className="px-4 py-3.5 text-right">Unique Buyers</th>
                    <th className="px-5 py-3.5">Top Areas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/5">
                  {initialData.weeklyLeads.map((row) => (
                    <tr key={row.kitchenId} className="hover:bg-canvas/70">
                      <td className="px-5 py-3.5 font-semibold text-ink">
                        {row.kitchenName}
                      </td>
                      <td className="tnum px-4 py-3.5 text-right font-bold text-emerald-brand">
                        {row.totalReveals}
                      </td>
                      <td className="tnum px-4 py-3.5 text-right text-ink-secondary">
                        {row.uniqueBuyers}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-ink-secondary">
                        {row.topAreas.length > 0 ? row.topAreas.join(", ") : "N/A"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 5: CO-OP ADS & AUDIT TRAIL */}
      {activeTab === "ad-pool" ? (
        <section aria-label="Co-Op Meta Ad pool publisher" className="space-y-6">
          <form
            onSubmit={handlePublishAdCycle}
            className="space-y-4 rounded-[24px] border border-ink/10 bg-surface p-5"
          >
            <div className="flex items-center gap-2">
              <Megaphone
                className="h-5 w-5 text-emerald-brand"
                aria-hidden="true"
              />
              <h2 className="font-display text-lg font-bold text-ink">
                Publish Weekly Co-Op Meta Ad Cycle
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-secondary">
                  Dhaka Cluster
                </span>
                <select
                  value={adClusterId}
                  onChange={(e) => setAdClusterId(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                >
                  {CLUSTER_OPTIONS.map((cluster) => (
                    <option key={cluster.id} value={cluster.id}>
                      {cluster.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-secondary">
                  Week Start (YYYY-MM-DD)
                </span>
                <input
                  type="date"
                  required
                  value={adWeekStart}
                  onChange={(e) => setAdWeekStart(e.target.value)}
                  className="tnum min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-secondary">
                  Total Spend (৳)
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  value={adTotalSpend}
                  onChange={(e) => setAdTotalSpend(e.target.value)}
                  className="tnum min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-secondary">
                  WhatsApp Leads Generated
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  value={adLeadsGenerated}
                  onChange={(e) => setAdLeadsGenerated(e.target.value)}
                  className="tnum min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </label>

              <label className="block space-y-1 sm:col-span-2 lg:col-span-4">
                <span className="text-xs font-semibold text-ink-secondary">
                  Meta Ads Manager Proof Screenshot URL (optional, https:// only)
                </span>
                <input
                  type="url"
                  value={adProofUrl}
                  onChange={(e) => setAdProofUrl(e.target.value)}
                  placeholder="https://..."
                  className="min-h-[44px] w-full rounded-xl border border-ink/15 bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none"
                />
              </label>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-ink-secondary">
                Participating kitchens (spend split equally across selected kitchens)
              </p>
              <div className="flex flex-wrap gap-2">
                {kitchens.map((kitchen) => {
                  const selected = selectedAdKitchenIds.includes(kitchen.id);
                  return (
                    <button
                      key={kitchen.id}
                      type="button"
                      onClick={() =>
                        toggleStringSelection(
                          selectedAdKitchenIds,
                          kitchen.id,
                          setSelectedAdKitchenIds
                        )
                      }
                      className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold ${
                        selected
                          ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                          : "border-ink/15 bg-canvas text-ink-secondary"
                      }`}
                    >
                      {kitchen.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isPublishingAd}
                className="min-h-[44px] rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface hover:opacity-95 disabled:opacity-50"
              >
                {isPublishingAd ? "Publishing..." : "Publish Co-Op Cycle"}
              </button>
            </div>
          </form>

          {/* Published Cycles */}
          <div className="space-y-3">
            <h3 className="font-display text-base font-bold text-ink">
              Published Co-Op Cycles ({adCycles.length})
            </h3>
            {adCycles.length === 0 ? (
              <div className="rounded-[20px] border border-ink/10 bg-surface p-6 text-sm text-ink-secondary">
                No Co-Op Meta Ad cycles published yet.
              </div>
            ) : (
              adCycles.map((cycle) => {
                const cpl =
                  cycle.leadsGenerated > 0
                    ? Math.round(cycle.totalSpendBdt / cycle.leadsGenerated)
                    : 0;
                return (
                  <article
                    key={cycle.id}
                    className="rounded-[20px] border border-ink/10 bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-ink">
                          {cycle.clusterId} · Week of {cycle.weekStart}
                        </p>
                        <p className="tnum text-xs text-ink-secondary">
                          Spend ৳{cycle.totalSpendBdt} · {cycle.leadsGenerated} leads
                          {cpl > 0 ? ` · ~৳${cpl}/lead` : ""} ·{" "}
                          {cycle.participatingKitchens.length} kitchens
                        </p>
                      </div>
                      {cycle.proofScreenshotUrl ? (
                        <a
                          href={cycle.proofScreenshotUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-ink/15 px-3.5 text-xs font-semibold text-emerald-badge hover:bg-mint-soft"
                        >
                          <span>Ad proof</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Immutable Admin Audit Trail */}
          <div className="space-y-3">
            <h3 className="font-display text-base font-bold text-ink">
              Recent Admin Audit Log
            </h3>
            {initialData.recentAuditLogs.length === 0 ? (
              <div className="rounded-[20px] border border-ink/10 bg-surface p-6 text-sm text-ink-secondary">
                Audit log entries will appear here after moderation, kitchen, payout, or ad pool actions.
              </div>
            ) : (
              <div className="divide-y divide-ink/5 rounded-[20px] border border-ink/10 bg-surface">
                {initialData.recentAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-ink">{log.action}</span>{" "}
                      <span className="text-ink-muted">
                        on {log.targetType} ({log.targetId.slice(0, 8)}…) by{" "}
                        {log.adminName}
                      </span>
                    </div>
                    <span className="tnum text-ink-muted">
                      {formatUtcDate(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* TAB: KITCHEN STUDIO */}
      {activeTab === "studio" ? (
        <KitchenStudio
          kitchens={kitchens}
          onHeroUpdated={(kitchenId, heroImageUrl) => {
            setKitchens((prev) =>
              prev.map((k) =>
                k.id === kitchenId ? { ...k, heroImageUrl } : k
              )
            );
          }}
          onSuccess={showSuccess}
          onError={showError}
        />
      ) : null}
    </main>
  );
}
