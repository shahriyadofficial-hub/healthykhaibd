/**
 * Interactive Co-Op Meta Ad Pool Transparency Ledger (`AdPoolLedger`).
 * Renders cluster filter pills, aggregate KPI summary cards, weekly cycle split cards,
 * strict `https://`-validated Meta proof links, an honest empty/sample preview state,
 * and the Phase 1 Direct Kitchen Order disclaimer (`<DisclaimerBanner />`).
 *
 * Implements T-21 (`docs/01-MARKET-RESEARCH-AND-GROWTH-STRATEGY.md` §3.3,
 * `docs/01-BRANDING-DESIGN.md` §3–§6, and `AGENTS.md` §1.1, §1.4, §3).
 */
"use client";

import { m } from "framer-motion";
import {
  ArrowRight,
  ChevronDown,
  ExternalLink,
  Eye,
  FileCheck2,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { EASE_OUT_APPLE } from "@/lib/motion";
import type { PublicAdPoolCycleDTO } from "../service";

export interface ClusterFilterOption {
  readonly id: string;
  readonly label: string;
  readonly fullLabel: string;
  readonly zones: string;
}

/**
 * Canonical 5 Dhaka Co-Op Meta Ad clusters matching `areas.cluster_id` in migration 003
 * (`docs/01-MARKET-RESEARCH-AND-GROWTH-STRATEGY.md` §3.3).
 */
export const CLUSTER_FILTER_OPTIONS: readonly ClusterFilterOption[] = [
  {
    id: "all",
    label: "All Clusters",
    fullLabel: "All Dhaka Clusters",
    zones: "All 5 hyper-local 3–5 km Dhaka delivery zones",
  },
  {
    id: "cluster_mirpur",
    label: "Mirpur",
    fullLabel: "Mirpur Cluster",
    zones: "Mirpur 10 · Mirpur 1 · Kazipara · Shewrapara",
  },
  {
    id: "cluster_dhanmondi",
    label: "Dhanmondi",
    fullLabel: "Dhanmondi Cluster",
    zones: "Dhanmondi · Mohammadpur · Lalmatia · Farmgate",
  },
  {
    id: "cluster_gulshan",
    label: "Gulshan/Banani",
    fullLabel: "Gulshan & Banani Cluster",
    zones: "Gulshan · Banani · Mohakhali · Bashundhara R/A · Badda",
  },
  {
    id: "cluster_uttara",
    label: "Uttara",
    fullLabel: "Uttara Cluster",
    zones: "Uttara · Nikunja",
  },
  {
    id: "cluster_central",
    label: "Central",
    fullLabel: "Central Dhaka Cluster",
    zones: "Motijheel · Khilgaon · Rampura · Bailey Road",
  },
] as const;

const CLUSTER_META_BY_ID = new Map<string, ClusterFilterOption>(
  CLUSTER_FILTER_OPTIONS.map((option) => [option.id, option])
);

const CLUSTER_ALIASES: Readonly<Record<string, string>> = {
  all: "all",
  mirpur: "cluster_mirpur",
  cluster_mirpur: "cluster_mirpur",
  dhanmondi: "cluster_dhanmondi",
  cluster_dhanmondi: "cluster_dhanmondi",
  gulshan: "cluster_gulshan",
  "gulshan/banani": "cluster_gulshan",
  "gulshan-banani": "cluster_gulshan",
  cluster_gulshan: "cluster_gulshan",
  uttara: "cluster_uttara",
  cluster_uttara: "cluster_uttara",
  central: "cluster_central",
  cluster_central: "cluster_central",
};

const UTC_MONTHS = [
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

/**
 * Illustrative `[SAMPLE]` format preview cycle shown ONLY on user toggle when zero real
 * cycles have been published yet. Uses `[SAMPLE]` labels so it is never confused with
 * live pricing (`[COOP_AD_PRICE_TBD]` stays uninvented).
 */
const SAMPLE_PREVIEW_CYCLE: PublicAdPoolCycleDTO = {
  id: "sample-preview-cycle",
  cluster_id: "cluster_mirpur",
  week_start: "2027-01-04",
  total_spend_bdt: 0,
  participating_kitchens: [
    {
      kitchen_id: "00000000-0000-4000-8000-000000000001",
      name: "[SAMPLE] Fit Tiffin Mirpur",
      contribution_bdt: 0,
      reveals: 0,
    },
    {
      kitchen_id: "00000000-0000-4000-8000-000000000002",
      name: "[SAMPLE] Clean Box Kazipara",
      contribution_bdt: 0,
      reveals: 0,
    },
  ],
  leads_generated: 0,
  proof_screenshot_url: null,
  published_at: "2027-01-04T00:00:00.000Z",
};

/**
 * Normalizes cluster identifiers (e.g. `"mirpur"` -> `"cluster_mirpur"`) so filters
 * match consistently regardless of whether admin rows store short or canonical IDs.
 *
 * @param clusterId - Raw `ad_pool_cycles.cluster_id` or filter pill ID.
 * @returns Canonical cluster key.
 */
export function normalizeClusterId(clusterId: string): string {
  const normalized = clusterId.trim().toLowerCase();
  if (!normalized) return "all";
  return CLUSTER_ALIASES[normalized] ?? normalized;
}

/**
 * Validates that a Meta Ads Manager proof link uses strict `https://` with a public
 * hostname and zero embedded credentials, returning `null` for `javascript:`, `data:`,
 * `http://`, or malformed strings.
 *
 * @param rawUrl - Raw proof URL string.
 * @returns Safe `https://` URL string, or `null`.
 */
export function sanitizeProofUrl(
  rawUrl: string | null | undefined
): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password || !parsed.hostname.includes(".")) {
    return null;
  }

  return parsed.toString();
}

/**
 * Computes Cost-Per-Lead (BDT per WhatsApp reveal) safely, avoiding division by zero
 * or negative inputs. Rounds to 1 decimal place when fractional.
 *
 * @param totalSpendBdt - Total Co-Op Meta Ad spend in BDT.
 * @param leadsGenerated - Total WhatsApp contact reveals attributed to the cycle.
 * @returns BDT cost per lead, or `null` when `leadsGenerated <= 0`.
 */
export function computeCostPerLeadBdt(
  totalSpendBdt: number,
  leadsGenerated: number
): number | null {
  if (
    !Number.isFinite(totalSpendBdt) ||
    !Number.isFinite(leadsGenerated) ||
    totalSpendBdt < 0 ||
    leadsGenerated <= 0
  ) {
    return null;
  }

  const raw = totalSpendBdt / leadsGenerated;
  return Number(raw.toFixed(1));
}

/**
 * Filters published Co-Op ad pool cycles by the selected Dhaka cluster pill.
 *
 * @param cycles - Array of `PublicAdPoolCycleDTO`.
 * @param selectedCluster - Active cluster pill ID (`"all"` or `"cluster_*"`).
 * @returns Filtered cycles in original order.
 */
export function filterAdPoolCyclesByCluster(
  cycles: readonly PublicAdPoolCycleDTO[],
  selectedCluster: string
): PublicAdPoolCycleDTO[] {
  const normalizedTarget = normalizeClusterId(selectedCluster);
  if (normalizedTarget === "all") {
    return [...cycles];
  }

  return cycles.filter(
    (cycle) => normalizeClusterId(cycle.cluster_id) === normalizedTarget
  );
}

export interface AdPoolMetricsSummary {
  readonly totalSpendBdt: number;
  readonly totalLeadsGenerated: number;
  readonly avgCostPerLeadBdt: number | null;
  readonly cycleCount: number;
  readonly uniqueKitchenCount: number;
}

/**
 * Computes aggregate KPI metrics (Total Spend, Total WhatsApp Reveals, Avg CPL) across
 * the currently visible cluster cycles.
 *
 * @param cycles - Filtered list of published Co-Op ad pool cycles.
 * @returns Aggregate KPI summary with `.tnum`-ready numeric values.
 */
export function summarizeAdPoolMetrics(
  cycles: readonly PublicAdPoolCycleDTO[]
): AdPoolMetricsSummary {
  let totalSpendBdt = 0;
  let totalLeadsGenerated = 0;
  const kitchenIds = new Set<string>();

  for (const cycle of cycles) {
    const spend = Number.isFinite(cycle.total_spend_bdt)
      ? Math.max(0, cycle.total_spend_bdt)
      : 0;
    const leads = Number.isFinite(cycle.leads_generated)
      ? Math.max(0, cycle.leads_generated)
      : 0;

    totalSpendBdt += spend;
    totalLeadsGenerated += leads;

    for (const participant of cycle.participating_kitchens) {
      if (participant.kitchen_id) {
        kitchenIds.add(participant.kitchen_id);
      }
    }
  }

  return {
    totalSpendBdt,
    totalLeadsGenerated,
    avgCostPerLeadBdt: computeCostPerLeadBdt(totalSpendBdt, totalLeadsGenerated),
    cycleCount: cycles.length,
    uniqueKitchenCount: kitchenIds.size,
  };
}

/**
 * Formats an ISO `YYYY-MM-DD` week_start date deterministically in UTC so SSR and
 * client hydration never diverge across server/browser timezones.
 */
function formatCycleWeekLabel(weekStart: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weekStart.trim());
  if (!match) return weekStart;

  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = UTC_MONTHS[monthIdx];

  if (!monthName || day < 1 || day > 31) return weekStart;
  return `Week of ${monthName} ${day}, ${year}`;
}

function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString("en-US")}`;
}

function getClusterMeta(clusterId: string): ClusterFilterOption {
  const normalized = normalizeClusterId(clusterId);
  return (
    CLUSTER_META_BY_ID.get(normalized) ?? {
      id: normalized,
      label: normalized.replace(/^cluster_/, ""),
      fullLabel: normalized,
      zones: "Dhaka neighborhood cluster",
    }
  );
}

export interface AdPoolLedgerProps {
  /** Published Co-Op Meta Ad cycles loaded server-side from `ad_pool_cycles`. */
  readonly cycles: readonly PublicAdPoolCycleDTO[];
}

interface CycleCardProps {
  readonly cycle: PublicAdPoolCycleDTO;
  readonly isExpanded: boolean;
  readonly onToggleExpand: () => void;
  readonly isSamplePreview?: boolean;
}

function AdPoolCycleCard({
  cycle,
  isExpanded,
  onToggleExpand,
  isSamplePreview = false,
}: CycleCardProps) {
  const clusterMeta = getClusterMeta(cycle.cluster_id);
  const safeProofUrl = sanitizeProofUrl(cycle.proof_screenshot_url);
  const cycleCpl = computeCostPerLeadBdt(
    cycle.total_spend_bdt,
    cycle.leads_generated
  );
  const kitchenCount = cycle.participating_kitchens.length;

  return (
    <article className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 shadow-[0_2px_12px_rgba(17,24,21,0.03)] sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-[rgba(15,118,110,0.18)] bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-deep">
              {clusterMeta.fullLabel}
            </span>
            {isSamplePreview ? (
              <span className="inline-flex items-center rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3 py-1 text-xs font-semibold text-[#9A3412]">
                [SAMPLE] Layout Preview
              </span>
            ) : null}
          </div>

          <h3 className="mt-2.5 font-display text-lg font-bold tracking-tight text-ink sm:text-xl">
            <span className="tnum">{formatCycleWeekLabel(cycle.week_start)}</span>
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted sm:text-sm">
            {clusterMeta.zones}
          </p>
        </div>

        {/* Strict https:// validated proof link — never renders href for unsafe schemes */}
        <div className="shrink-0">
          {safeProofUrl ? (
            <a
              href={safeProofUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.22)] bg-mint-soft px-4 text-xs font-semibold text-emerald-deep transition-colors hover:bg-emerald-brand hover:text-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <FileCheck2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>Verified Meta Proof</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            </a>
          ) : (
            <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-4 text-xs font-medium text-ink-muted">
              <FileCheck2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>
                {isSamplePreview
                  ? "Verified https:// proof link slot"
                  : "Proof screenshot pending"}
              </span>
            </span>
          )}
        </div>
      </div>

      {isSamplePreview ? (
        <p className="mt-3 rounded-2xl border border-[rgba(234,88,12,0.16)] bg-apricot-soft px-3.5 py-2.5 text-xs leading-relaxed text-[#7C2D12]">
          Sample format preview only, actual weekly pool spend and per-kitchen
          contributions are published here only when a Dhaka cluster cycle goes
          live.
        </p>
      ) : null}

      {/* Cycle Summary Metrics */}
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[rgba(17,24,21,0.07)] pt-4 sm:grid-cols-4">
        <div className="rounded-2xl bg-canvas px-3.5 py-3">
          <dt className="text-[11px] font-medium text-ink-muted">Pool Spend</dt>
          <dd className="tnum mt-1 font-display text-lg font-extrabold text-ink">
            {isSamplePreview ? "TBD" : formatBdt(cycle.total_spend_bdt)}
          </dd>
        </div>
        <div className="rounded-2xl bg-canvas px-3.5 py-3">
          <dt className="text-[11px] font-medium text-ink-muted">
            WhatsApp Reveals
          </dt>
          <dd className="tnum mt-1 font-display text-lg font-extrabold text-emerald-brand">
            {isSamplePreview
              ? "N/A"
              : cycle.leads_generated.toLocaleString("en-US")}
          </dd>
        </div>
        <div className="rounded-2xl bg-canvas px-3.5 py-3">
          <dt className="text-[11px] font-medium text-ink-secondary">
            Cost-Per-Lead
          </dt>
          <dd className="tnum mt-1 font-display text-lg font-extrabold text-[#9A3412]">
            {cycleCpl !== null ? formatBdt(cycleCpl) : "N/A"}
          </dd>
        </div>
        <div className="rounded-2xl bg-canvas px-3.5 py-3">
          <dt className="text-[11px] font-medium text-ink-secondary">
            Pool Kitchens
          </dt>
          <dd className="tnum mt-1 font-display text-lg font-extrabold text-ink">
            {kitchenCount}
          </dd>
        </div>
      </dl>

      {/* Expand / Collapse Per-Kitchen Contribution Split */}
      <div className="mt-4">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={isExpanded}
          className="inline-flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl border border-[rgba(17,24,21,0.09)] bg-canvas px-4 text-left text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <span>
            Per-kitchen contribution &amp; lead split ({kitchenCount}{" "}
            {kitchenCount === 1 ? "kitchen" : "kitchens"})
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-200 ${
              isExpanded ? "rotate-180" : ""
            }`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>

        {isExpanded ? (
          <m.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT_APPLE }}
            className="mt-3 overflow-hidden rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas"
          >
            {cycle.participating_kitchens.length === 0 ? (
              <p className="px-4 py-3 text-xs text-ink-muted">
                Per-kitchen breakdown has not been itemized for this cycle yet.
              </p>
            ) : (
              <div className="divide-y divide-[rgba(17,24,21,0.07)]">
                {/* Desktop Column Header */}
                <div className="hidden grid-cols-12 gap-3 px-4 py-2.5 text-[11px] font-semibold text-ink-muted sm:grid">
                  <span className="col-span-5">Kitchen Partner</span>
                  <span className="col-span-3 text-right">Contribution</span>
                  <span className="col-span-2 text-right">Reveals</span>
                  <span className="col-span-2 text-right">Est. CPL</span>
                </div>

                {cycle.participating_kitchens.map((participant) => {
                  const kitchenCpl = computeCostPerLeadBdt(
                    participant.contribution_bdt,
                    participant.reveals
                  );
                  const sharePct =
                    cycle.total_spend_bdt > 0
                      ? Math.round(
                          (participant.contribution_bdt /
                            cycle.total_spend_bdt) *
                            100
                        )
                      : null;

                  return (
                    <div
                      key={`${cycle.id}-${participant.kitchen_id}-${participant.name}`}
                      className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-12 sm:items-center sm:gap-3"
                    >
                      <div className="min-w-0 sm:col-span-5">
                        <p className="truncate text-sm font-semibold text-ink">
                          {participant.name}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-xs sm:col-span-3 sm:justify-end">
                        <span className="text-ink-muted sm:hidden">
                          Contribution
                        </span>
                        <span className="tnum font-semibold text-ink">
                          {isSamplePreview
                            ? "Published per cycle"
                            : formatBdt(participant.contribution_bdt)}
                          {sharePct !== null ? (
                            <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                              ({sharePct}%)
                            </span>
                          ) : null}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs sm:col-span-2 sm:justify-end">
                        <span className="text-ink-muted sm:hidden">
                          WhatsApp Reveals
                        </span>
                        <span className="tnum font-semibold text-emerald-brand">
                          {isSamplePreview
                            ? "N/A"
                            : participant.reveals.toLocaleString("en-US")}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs sm:col-span-2 sm:justify-end">
                        <span className="text-ink-muted sm:hidden">
                          Est. CPL
                        </span>
                        <span className="tnum font-semibold text-terracotta">
                          {kitchenCpl !== null ? formatBdt(kitchenCpl) : "N/A"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </m.div>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Interactive Co-Op Meta Ad Pool transparency dashboard rendered on `/partners/ads`.
 */
export function AdPoolLedger({ cycles }: AdPoolLedgerProps) {
  const [selectedCluster, setSelectedCluster] = useState<string>("all");
  const [showSamplePreview, setShowSamplePreview] = useState<boolean>(false);
  const [expandedCycleIds, setExpandedCycleIds] = useState<
    Readonly<Record<string, boolean>>
  >(() => {
    const firstId = cycles[0]?.id;
    return firstId ? { [firstId]: true } : {};
  });

  const filteredCycles = useMemo(
    () => filterAdPoolCyclesByCluster(cycles, selectedCluster),
    [cycles, selectedCluster]
  );

  const metrics = useMemo(
    () => summarizeAdPoolMetrics(filteredCycles),
    [filteredCycles]
  );

  const selectedClusterMeta = getClusterMeta(selectedCluster);

  function toggleCycleExpanded(cycleId: string): void {
    setExpandedCycleIds((prev) => ({
      ...prev,
      [cycleId]: !prev[cycleId],
    }));
  }

  return (
    <section
      aria-labelledby="ad-pool-ledger-heading"
      className="space-y-6"
    >
      {/* Cluster Filter Bar (>= 44px touch targets, wraps cleanly on 390px mobile) */}
      <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="ad-pool-ledger-heading"
              className="font-display text-base font-bold tracking-tight text-ink sm:text-lg"
            >
              Filter by Dhaka Cluster
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {selectedClusterMeta.zones}
            </p>
          </div>
          <span className="tnum inline-flex w-fit items-center rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-3 py-1 text-xs font-semibold text-ink-secondary">
            {filteredCycles.length}{" "}
            {filteredCycles.length === 1 ? "cycle" : "cycles"} published
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter Co-Op ad cycles by Dhaka cluster"
          className="mt-3.5 flex flex-wrap gap-2"
        >
          {CLUSTER_FILTER_OPTIONS.map((cluster) => {
            const isSelected = selectedCluster === cluster.id;
            return (
              <button
                key={cluster.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedCluster(cluster.id)}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                  isSelected
                    ? "border border-emerald-brand bg-emerald-brand text-surface"
                    : "border border-[rgba(17,24,21,0.1)] bg-canvas text-ink-secondary hover:bg-subtle hover:text-ink"
                }`}
              >
                {cluster.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Aggregate KPI Summary Cards */}
      <dl
        aria-label="Co-Op Meta Ad pool aggregate metrics"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-3"
      >
        <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5">
          <dt className="text-xs font-semibold text-ink-secondary">
            Total Cluster Spend
          </dt>
          <dd className="tnum mt-2 font-display text-3xl font-extrabold tracking-tight text-ink">
            {formatBdt(metrics.totalSpendBdt)}
          </dd>
          <p className="tnum mt-1 text-xs text-ink-muted">
            Across {metrics.cycleCount} published{" "}
            {metrics.cycleCount === 1 ? "cycle" : "cycles"}
          </p>
        </div>

        <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5">
          <dt className="text-xs font-semibold text-ink-secondary">
            Total WhatsApp Reveals Generated
          </dt>
          <dd className="tnum mt-2 font-display text-3xl font-extrabold tracking-tight text-emerald-brand">
            {metrics.totalLeadsGenerated.toLocaleString("en-US")}
          </dd>
          <p className="mt-1 text-xs text-ink-muted">
            Verified Dhaka buyers unlocking kitchen contacts
          </p>
        </div>

        <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5">
          <dt className="text-xs font-semibold text-ink-secondary">
            Avg Cost-Per-Lead
          </dt>
          <dd className="tnum mt-2 font-display text-3xl font-extrabold tracking-tight text-[#9A3412]">
            {metrics.avgCostPerLeadBdt !== null
              ? formatBdt(metrics.avgCostPerLeadBdt)
              : "N/A"}
          </dd>
          <p className="tnum mt-1 text-xs text-ink-muted">
            {metrics.uniqueKitchenCount > 0
              ? `Shared across ${metrics.uniqueKitchenCount} participating kitchens`
              : "Calculated as total spend ÷ WhatsApp reveals"}
          </p>
        </div>
      </dl>

      {/* Ledger Feed: Live Cycles OR Honest Empty State (+ Optional Sample Layout Preview) */}
      {cycles.length === 0 ? (
        <div className="space-y-4">
          <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 sm:p-8">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.18)] bg-mint-soft px-3 py-1 text-xs font-semibold text-emerald-deep">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                Live Ledger Ready
              </span>

              <h3 className="mt-3 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
                No cluster ad cycles published yet
              </h3>

              <p className="mt-2 bangla-safe text-sm leading-relaxed text-ink-secondary sm:text-base">
                Kitchens optionally pool weekly Meta Ad budgets per Dhaka
                cluster; per-kitchen contribution is published transparently here
                once a cluster cycle goes live.
              </p>

              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  href="/list-your-kitchen"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <span>Join a Dhaka Kitchen Cluster</span>
                  <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                </Link>

                <button
                  type="button"
                  aria-expanded={showSamplePreview}
                  onClick={() => setShowSamplePreview((prev) => !prev)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-5 text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <Eye className="h-4 w-4 shrink-0 text-emerald-brand" strokeWidth={1.75} />
                  <span>
                    {showSamplePreview
                      ? "Hide [SAMPLE] Cycle Format"
                      : "Preview [SAMPLE] Cycle Format"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {showSamplePreview ? (
            <AdPoolCycleCard
              cycle={SAMPLE_PREVIEW_CYCLE}
              isExpanded={Boolean(expandedCycleIds[SAMPLE_PREVIEW_CYCLE.id] ?? true)}
              onToggleExpand={() => toggleCycleExpanded(SAMPLE_PREVIEW_CYCLE.id)}
              isSamplePreview
            />
          ) : null}
        </div>
      ) : filteredCycles.length === 0 ? (
        <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 sm:p-8">
          <h3 className="font-display text-lg font-bold tracking-tight text-ink">
            No published cycles for {selectedClusterMeta.label} yet
          </h3>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Kitchens in {selectedClusterMeta.zones} have not launched a pooled
            weekly cycle yet, or you can view cycles from all active clusters.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setSelectedCluster("all")}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Show All Clusters
            </button>
            <Link
              href="/list-your-kitchen"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-5 text-sm font-semibold text-ink transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              List Your Kitchen
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredCycles.map((cycle) => (
            <AdPoolCycleCard
              key={cycle.id}
              cycle={cycle}
              isExpanded={Boolean(expandedCycleIds[cycle.id])}
              onToggleExpand={() => toggleCycleExpanded(cycle.id)}
            />
          ))}
        </div>
      )}

      {/* Partner Onboarding Callout + Phase 1 Operational Boundary */}
      <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-brand">
              <Users className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>For Dhaka Home Kitchens</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-bold tracking-tight text-ink">
              Want to list your kitchen with ৳0 commission?
            </h3>
            <p className="mt-1 bangla-safe text-sm text-ink-secondary">
              Free marketplace listing, pre-listing taste verification, and
              optional neighborhood Co-Op Meta Ads when your cluster is ready.
            </p>
          </div>

          <Link
            href="/list-your-kitchen"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <span>List Your Kitchen</span>
            <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          </Link>
        </div>
      </div>

      <DisclaimerBanner />
    </section>
  );
}
