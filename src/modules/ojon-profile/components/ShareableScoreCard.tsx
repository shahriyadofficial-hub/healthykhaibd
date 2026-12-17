/**
 * 9:16 ("Ojon Check") Story Card preview & 1080x1920 PNG exporter.
 * Dynamically imports `html-to-image` inside user click handlers to keep initial Dhaka 4G bundles lean,
 * enforces zero-PII defaults (no name/phone; optional weight/kcal/area toggle OFF by default),
 * and renders the official HealthyKhai symbol + healthykhaibd.com footer invariants (AGENTS.md §1.4).
 *
 * Implements docs/02-PRD.md (Story 1.2, §4) and docs/01-BRANDING-DESIGN.md (§5.2 #6).
 */
"use client";

import {
  CheckCircle2,
  Coffee,
  Download,
  Droplets,
  Dumbbell,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  Share2,
  Smartphone,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";

import { trackEvent } from "@/lib/analytics";
import type { OjonMacroTargets } from "../calculations";
import type { HabitQuestionId, OjonScoreResult } from "../score";

export interface ShareableScoreCardProps {
  /** Computed deterministic Ojon Score & breakdown. */
  readonly scoreResult: OjonScoreResult;
  /** Derived weight/kcal/area targets from `useOjonProfile()`. */
  readonly targets: OjonMacroTargets;
}

const CARD_WIDTH_PX = 324;
const CARD_HEIGHT_PX = 576;
const EXPORT_WIDTH_PX = 1080;
const EXPORT_HEIGHT_PX = 1920;

const STAT_ICONS: Record<HabitQuestionId, LucideIcon> = {
  screenTime: Smartphone,
  pushups: Dumbbell,
  chaCups: Coffee,
  sleepHours: Moon,
  waterGlasses: Droplets,
};

function triggerBrowserDownload(dataUrl: string, filename: string): void {
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function detectWebShareFilesSupport(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  try {
    if (typeof navigator.canShare === "function") {
      const probe = new File(["hk"], "probe.png", { type: "image/png" });
      return navigator.canShare({ files: [probe] });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Interactive 9:16 Story Card preview + client-side PNG exporter (`1080x1920`).
 */
export function ShareableScoreCard({
  scoreResult,
  targets,
}: ShareableScoreCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const gradientId = useId().replace(/:/g, "");

  // Strict privacy-by-default: weight, kcal, and Dhaka neighborhood stay hidden unless opted in.
  const [includeOptionalMetrics, setIncludeOptionalMetrics] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [canWebShareFiles] = useState<boolean>(detectWebShareFilesSupport);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleDownloadPng = useCallback(async () => {
    if (!cardRef.current || isExporting) return;

    setIsExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      // Dynamic import ensures html-to-image never inflates initial route JS on Dhaka 4G.
      const { toPng } = await import("html-to-image");

      const dataUrl = await toPng(cardRef.current, {
        width: CARD_WIDTH_PX,
        height: CARD_HEIGHT_PX,
        canvasWidth: EXPORT_WIDTH_PX,
        canvasHeight: EXPORT_HEIGHT_PX,
        pixelRatio: 1,
        backgroundColor: "#FAF9F6",
        cacheBust: true,
      });

      triggerBrowserDownload(dataUrl, "healthykhaibd-ojon-score.png");
      trackEvent("ojon_score_shared", {
        ojon_score: scoreResult.score,
        area_slug: targets.areaSlug,
      });
      setStatusMessage("9:16 Story PNG downloaded (1080×1920). Ready for IG/FB Story!");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Export failed";
      console.error("[ShareableScoreCard] PNG export failed:", reason);
      setErrorMessage("Could not render PNG right now. Please try again.");
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, scoreResult.score, targets.areaSlug]);

  const handleWebShare = useCallback(async () => {
    if (!cardRef.current || isExporting) return;

    setIsExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { toBlob, toPng } = await import("html-to-image");
      const blob = await toBlob(cardRef.current, {
        width: CARD_WIDTH_PX,
        height: CARD_HEIGHT_PX,
        canvasWidth: EXPORT_WIDTH_PX,
        canvasHeight: EXPORT_HEIGHT_PX,
        pixelRatio: 1,
        backgroundColor: "#FAF9F6",
        cacheBust: true,
      });

      if (!blob) {
        throw new Error("Empty image blob returned.");
      }

      const file = new File([blob], "healthykhaibd-ojon-score.png", {
        type: "image/png",
      });

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          files: [file],
          title: `Ojon Score ${scoreResult.score}/100 · ${scoreResult.archetype}`,
          text: `My Dhaka Ojon Check: ${scoreResult.score}/100 (${scoreResult.archetype}) — healthykhaibd.com`,
        });

        trackEvent("ojon_score_shared", {
          ojon_score: scoreResult.score,
          area_slug: targets.areaSlug,
        });
        setStatusMessage("Story card shared!");
      } else {
        // Graceful fallback when Web Share file dispatch is unsupported (e.g. desktop or FB WebView).
        const dataUrl = await toPng(cardRef.current, {
          width: CARD_WIDTH_PX,
          height: CARD_HEIGHT_PX,
          canvasWidth: EXPORT_WIDTH_PX,
          canvasHeight: EXPORT_HEIGHT_PX,
          pixelRatio: 1,
          backgroundColor: "#FAF9F6",
          cacheBust: true,
        });
        triggerBrowserDownload(dataUrl, "healthykhaibd-ojon-score.png");
        trackEvent("ojon_score_shared", {
          ojon_score: scoreResult.score,
          area_slug: targets.areaSlug,
        });
        setStatusMessage("Web Share unavailable here — PNG downloaded instead!");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        // User dismissed the native share sheet cleanly; no error shown.
        return;
      }
      setErrorMessage("Share sheet cancelled or unavailable. Tap Download PNG instead.");
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, scoreResult.archetype, scoreResult.score, targets.areaSlug]);

  const scoreDigits = String(scoreResult.score).length;
  const scoreSvgViewBoxWidth = scoreDigits >= 3 ? 106 : scoreDigits === 2 ? 72 : 40;
  const scoreSvgWidthClass =
    scoreDigits >= 3 ? "w-[100px]" : scoreDigits === 2 ? "w-[68px]" : "w-[38px]";

  const optionalSummaryParts: string[] = [];
  if (includeOptionalMetrics) {
    optionalSummaryParts.push(`${targets.weightKg} kg`);
    optionalSummaryParts.push(`${targets.kcalTarget} kcal`);
    if (targets.area) {
      optionalSummaryParts.push(targets.area.nameEn);
    }
  }

  return (
    <section
      aria-label="Shareable 9:16 Dhaka Health Score Card"
      className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-bold tracking-tight text-ink">
          Share Your 9:16 Story Card
        </h2>
        <p className="bangla-safe text-xs text-ink-secondary">
          Instagram ba Facebook Story-te share korar jonno crisp 1080×1920 card — zero phone
          ba personal name charai.
        </p>
      </div>

      {/* Optional PII-free Metric Toggle (OFF by default) */}
      <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink">
            Show weight, kcal &amp; Dhaka area
          </p>
          <p className="text-[11px] text-ink-secondary">
            Off by default. Phone number &amp; name are never added.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={includeOptionalMetrics}
          aria-label="Show weight, kcal target, and Dhaka area on story card"
          onClick={() => setIncludeOptionalMetrics((prev) => !prev)}
          className={`inline-flex min-h-[44px] min-w-[76px] shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
            includeOptionalMetrics
              ? "border-emerald-brand bg-mint-soft text-emerald-deep"
              : "border-[rgba(17,24,21,0.12)] bg-surface text-ink-secondary"
          }`}
        >
          {includeOptionalMetrics ? (
            <>
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>On</span>
            </>
          ) : (
            <>
              <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Off</span>
            </>
          )}
        </button>
      </div>

      {/* Centered 9:16 Capture Canvas (324x576 exact 9:16 ratio -> scales to 1080x1920 PNG) */}
      <div className="mt-5 flex justify-center">
        <div
          ref={cardRef}
          data-testid="ojon-story-card"
          style={{
            width: `${CARD_WIDTH_PX}px`,
            height: `${CARD_HEIGHT_PX}px`,
            backgroundColor: "#FAF9F6",
            backgroundImage:
              "radial-gradient(circle at 14% 10%, rgba(16, 185, 129, 0.16) 0%, transparent 46%), radial-gradient(circle at 88% 18%, rgba(234, 88, 12, 0.12) 0%, transparent 44%), radial-gradient(circle at 50% 92%, rgba(15, 118, 110, 0.10) 0%, transparent 50%)",
          }}
          className="relative flex shrink-0 flex-col justify-between overflow-hidden rounded-[24px] border border-[rgba(17,24,21,0.08)] p-5 text-ink"
        >
          {/* Card Top Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {/* Official HealthyKhai pin+bowl symbol with crossOrigin="anonymous" for html-to-image */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/healthykhai-symbol.png"
                alt="HealthyKhai"
                crossOrigin="anonymous"
                width={28}
                height={28}
                className="h-7 w-7 shrink-0 object-contain"
              />
              <span className="truncate font-display text-[13px] font-extrabold tracking-tight text-[#111815]">
                HealthyKhai · Ojon Check
              </span>
            </div>

            <span className="shrink-0 rounded-full border border-[rgba(15,118,110,0.20)] bg-[#ECFDF5] px-2.5 py-1 text-[10px] font-bold tracking-wide text-[#065F46]">
              Dhaka 2027
            </span>
          </div>

          {/* Card Score & Archetype Centerpiece */}
          <div className="mt-2 rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-white/95 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#4B5953]">
                Dhaka Health Score
              </span>
              <span className="rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                {scoreResult.badge}
              </span>
            </div>

            <div className="mt-1 flex items-baseline gap-1.5">
              {/* Inline SVG linearGradient guarantees crisp gradient numerals inside html-to-image foreignObject */}
              <svg
                viewBox={`0 0 ${scoreSvgViewBoxWidth} 58`}
                className={`h-[54px] ${scoreSvgWidthClass} shrink-0`}
                role="img"
                aria-label={`Ojon Score ${scoreResult.score} out of 100`}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#064E3B" />
                    <stop offset="48%" stopColor="#0F766E" />
                    <stop offset="100%" stopColor="#EA580C" />
                  </linearGradient>
                </defs>
                <text
                  x="0"
                  y="48"
                  fill={`url(#${gradientId})`}
                  fontFamily="Plus Jakarta Sans, DM Sans, system-ui, sans-serif"
                  fontSize="52"
                  fontWeight="800"
                  letterSpacing="-2"
                >
                  {scoreResult.score}
                </text>
              </svg>
              <span className="tnum font-display text-lg font-bold text-[#4B5953]">
                / 100
              </span>
            </div>

            <p className="mt-1 font-[family-name:var(--font-campaign)] text-base font-extrabold leading-tight tracking-tight text-[#111815]">
              {scoreResult.archetype}
            </p>
            <p className="bangla-safe text-xs font-semibold text-[#065F46]">
              {scoreResult.archetypeBn}
            </p>
          </div>

          {/* 5 Crisp Habit Rows */}
          <ul className="mt-2.5 flex flex-col gap-1.5">
            {scoreResult.breakdown.map((item) => {
              const Icon = STAT_ICONS[item.id];
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[rgba(17,24,21,0.08)] bg-white/90 px-3 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ECFDF5] text-[#0F766E]">
                      <Icon className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                    </span>
                    <span className="truncate text-[11px] font-semibold text-[#4B5953]">
                      {item.label}
                    </span>
                  </div>
                  <span className="tnum shrink-0 text-[11px] font-bold text-[#111815]">
                    {item.shortStat}
                  </span>
                </li>
              );
            })}
          </ul>

          {/* Optional Opt-In Context Row (never phone/name PII) */}
          {includeOptionalMetrics && optionalSummaryParts.length > 0 ? (
            <div className="mt-2 rounded-xl border border-[rgba(15,118,110,0.16)] bg-[#ECFDF5] px-3 py-1.5 text-center">
              <p className="tnum text-[11px] font-semibold text-[#065F46]">
                {optionalSummaryParts.join(" · ")}
              </p>
            </div>
          ) : null}

          {/* Footer Watermark — strictly healthykhaibd.com only */}
          <div className="mt-2 flex items-center justify-between border-t border-[rgba(17,24,21,0.08)] pt-2.5">
            <div>
              <p className="font-display text-xs font-extrabold tracking-tight text-[#064E3B]">
                healthykhaibd.com
              </p>
              <p className="text-[10px] font-medium text-[#4B5953]">
                Dhaka Homemade Healthy Meals
              </p>
            </div>

            <span className="rounded-full bg-[#111815] px-2.5 py-1 text-[10px] font-bold text-[#FAF9F6]">
              Apnar Ojon Koto?
            </span>
          </div>
        </div>
      </div>

      {/* Export Actions (>= 44px touch targets) */}
      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          data-testid="download-story-png"
          onClick={handleDownloadPng}
          disabled={isExporting}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep disabled:cursor-wait disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          {isExporting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{isExporting ? "Rendering PNG..." : "Download PNG"}</span>
        </button>

        {canWebShareFiles ? (
          <button
            type="button"
            onClick={handleWebShare}
            disabled={isExporting}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-emerald-brand hover:bg-mint-soft/50 disabled:cursor-wait disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <Share2 className="h-4 w-4 text-emerald-brand" strokeWidth={1.75} aria-hidden="true" />
            <span>Share Story</span>
          </button>
        ) : null}
      </div>

      {statusMessage ? (
        <p
          role="status"
          className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-deep"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{statusMessage}</span>
        </p>
      ) : null}

      {errorMessage ? (
        <p role="alert" className="mt-3 text-xs font-semibold text-danger">
          {errorMessage}
        </p>
      ) : null}
    </section>
  );
}
