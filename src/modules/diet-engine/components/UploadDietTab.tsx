/**
 * Diet Plan Tab — Option 1: Zero-wall instant Dhaka kitchen matcher + encrypted private
 * diet chart cloud upload (`PDF/JPEG/PNG/WebP`, `<= 5MB`, 60-second signed URL access).
 * Supports inline dual-mode WhatsApp verification (`instant_soft_verify` & `whatsapp_inbound`)
 * only when a guest chooses to save their private file to the cloud.
 * Implements docs/01-BRANDING-DESIGN.md (§3, §5.1, §6), docs/02-PRD.md (Story 5.1, §4),
 * docs/03-TRD.md (§4–§5), and AGENTS.md (§1.2, §3–§5).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";

import { identifyAnonymousUser, trackEvent } from "@/lib/analytics";
import { parseBdPhone } from "@/lib/bd-phone";
import {
  ImageCompressError,
  compressImageForUpload,
} from "@/lib/image-compress";
import { EASE_OUT_APPLE, SPRING_APPLE } from "@/lib/motion";
import type { PublicKitchenDTO, PublicUserDTO } from "@/lib/supabase/types";
import {
  DIET_MEAL_TAG_OPTIONS,
  getDietMealTagLabel,
  matchKitchensToDiet,
  type DietMealTag,
} from "@/modules/diet-engine/matcher";
import { KitchenCard } from "@/modules/kitchens/components/KitchenCard";
import type { PublicAreaDTO } from "@/modules/kitchens/service";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface UploadDietTabProps {
  /** Strictly public active Dhaka kitchens (zero private phone/contact fields). */
  readonly kitchens: readonly PublicKitchenDTO[];
  /** Active Dhaka neighborhoods for area matching. */
  readonly areas: readonly PublicAreaDTO[];
}

interface PreparedDietFile {
  readonly file: File;
  readonly displayName: string;
  readonly isPdf: boolean;
  readonly originalBytes: number;
  readonly uploadBytes: number;
  readonly compressed: boolean;
}

interface SavedDietPlanPayload {
  readonly planId: string;
  readonly title: string;
  readonly privateFilePath: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly exifSegmentsStripped: number;
  readonly signedUrl: string;
  readonly signedUrlExpiresInSec: number;
  readonly matchedKitchenIds: readonly string[];
  readonly mealTags: readonly DietMealTag[];
  readonly areaSlug: string | null;
}

interface PendingInboundAuthState {
  readonly verificationId: string;
  readonly nonce: string;
  readonly waVerifyUrl: string | null;
  readonly officialWhatsappNumber: string;
  readonly expired: boolean;
}

interface ApiErrorShape {
  readonly ok: false;
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
  };
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SELECTED_TAGS = 6;
const INBOUND_POLL_INTERVAL_MS = 2500;

const BUDGET_PRESETS: ReadonlyArray<{ label: string; value: number | null }> = [
  { label: "Any Budget", value: null },
  { label: "Under ৳150", value: 150 },
  { label: "Under ৳200", value: 200 },
  { label: "Under ৳250", value: 250 },
];

const PANEL_VARIANTS = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.16, ease: EASE_OUT_APPLE },
  },
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb >= 1024) return `${(kb / 1024).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(kb))} KB`;
}

function isPdfFile(file: File): boolean {
  return (
    file.type.toLowerCase() === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

function isSupportedImageFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/png" ||
    mime === "image/webp"
  ) {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

function isExternalHostedSignedUrl(url: string): boolean {
  return (
    (url.startsWith("https://") || url.startsWith("http://")) &&
    !url.startsWith("https://private-uploads.local/")
  );
}

/**
 * Copies text safely inside Dhaka mobile browsers and restricted Facebook/Instagram
 * Android in-app WebViews where `navigator.clipboard` can be blocked.
 */
async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea selection copy for restricted WebViews.
  }

  try {
    if (typeof document === "undefined") return false;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Option 1 tab combining instant zero-wall Dhaka kitchen matching via meal tags
 * with private cloud storage for PDF/image diet charts (`POST /api/diet/upload`).
 */
export function UploadDietTab({ kitchens, areas }: UploadDietTabProps) {
  const areaSelectId = useId();
  const fileInputId = useId();
  const titleInputId = useId();
  const authNameInputId = useId();
  const authPhoneInputId = useId();
  const honeypotInputId = useId();

  const { profile, setAreaSlug } = useOjonProfile();

  // Zero-wall instant matcher state
  const [selectedTags, setSelectedTags] = useState<DietMealTag[]>([
    "high_protein",
    "low_oil",
  ]);
  const [maxPriceBdt, setMaxPriceBdt] = useState<number | null>(null);

  // Private upload & session state
  const [sessionUser, setSessionUser] = useState<PublicUserDTO | null>(null);
  const [planTitle, setPlanTitle] = useState("");
  const [preparedFile, setPreparedFile] = useState<PreparedDietFile | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Inline WhatsApp verification state (shown only if a guest clicks "Save Plan to Cloud")
  const [showInlineAuth, setShowInlineAuth] = useState(false);
  const [authName, setAuthName] = useState("");
  const [authPhone, setAuthPhone] = useState("");
  const [authHoneypot, setAuthHoneypot] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [pendingInbound, setPendingInbound] = useState<PendingInboundAuthState | null>(
    null
  );
  const [checkingInbound, setCheckingInbound] = useState(false);
  const [copiedNonce, setCopiedNonce] = useState(false);

  // Cloud save & confirmation state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [savedPlan, setSavedPlan] = useState<SavedDietPlanPayload | null>(null);
  const [signedUrlSecondsLeft, setSignedUrlSecondsLeft] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Non-blocking session probe on mount so returning verified users save in 1 tap.
  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "include", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { ok?: boolean; data?: { user?: PublicUserDTO | null } } | null) => {
        if (!active) return;
        const user = payload?.ok ? payload.data?.user ?? null : null;
        setSessionUser(user);
      })
      .catch(() => {
        // Guest mode remains fully functional even if session probe fails offline.
      });

    return () => {
      active = false;
    };
  }, []);

  // Live 60-second countdown reflecting the private signed URL lifetime.
  useEffect(() => {
    if (!savedPlan || signedUrlSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSignedUrlSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [savedPlan, signedUrlSecondsLeft]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeAreaSlug = profile.areaSlug || "all";

  const activeAreaLabel = useMemo(() => {
    if (!activeAreaSlug || activeAreaSlug === "all") return "All Dhaka";
    const found = areas.find((a) => a.slug === activeAreaSlug);
    return found ? found.name_en : activeAreaSlug;
  }, [activeAreaSlug, areas]);

  // Pure instant match computation — updates synchronously with zero login wall.
  const matchedResults = useMemo(
    () =>
      matchKitchensToDiet({
        kitchens,
        areaSlug: activeAreaSlug,
        mealTags: selectedTags,
        maxPriceBdt,
        limit: 6,
      }),
    [kitchens, activeAreaSlug, selectedTags, maxPriceBdt]
  );

  const exactAreaMatchCount = useMemo(
    () => matchedResults.filter((item) => item.areaMatch).length,
    [matchedResults]
  );

  const savedMatchedIdSet = useMemo(
    () => new Set(savedPlan?.matchedKitchenIds ?? []),
    [savedPlan]
  );

  const toggleMealTag = useCallback((tagId: DietMealTag) => {
    setSelectedTags((prev) => {
      if (prev.includes(tagId)) {
        return prev.filter((item) => item !== tagId);
      }
      if (prev.length >= MAX_SELECTED_TAGS) {
        return prev;
      }
      return [...prev, tagId];
    });
  }, []);

  const processSelectedFile = useCallback(async (rawFile: File) => {
    setFileError(null);
    setUploadError(null);

    if (rawFile.size <= 0) {
      setFileError("Selected file is empty. Please pick a valid PDF or image.");
      return;
    }

    if (rawFile.size > MAX_UPLOAD_BYTES) {
      setFileError(
        `File is ${formatFileSize(rawFile.size)} — please pick a PDF or image under 5 MB.`
      );
      return;
    }

    if (isPdfFile(rawFile)) {
      setPreparedFile({
        file: rawFile,
        displayName: rawFile.name || "diet-plan.pdf",
        isPdf: true,
        originalBytes: rawFile.size,
        uploadBytes: rawFile.size,
        compressed: false,
      });
      return;
    }

    if (isSupportedImageFile(rawFile)) {
      setIsCompressing(true);
      try {
        const compressed = await compressImageForUpload(rawFile, {
          maxBytes: 600 * 1024,
        });
        setPreparedFile({
          file: compressed.file,
          displayName: rawFile.name || compressed.file.name,
          isPdf: false,
          originalBytes: rawFile.size,
          uploadBytes: compressed.compressedBytes,
          compressed: true,
        });
      } catch (error) {
        if (error instanceof ImageCompressError) {
          setFileError(error.message);
        } else {
          setFileError(
            "Could not process this image. Please upload a standard JPG, PNG, WebP, or PDF."
          );
        }
      } finally {
        setIsCompressing(false);
      }
      return;
    }

    setFileError("Only PDF, JPG, PNG, or WebP files (up to 5 MB) are supported.");
  }, []);

  const handleFileInputChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const selected = event.target.files?.[0];
      if (!selected) return;
      await processSelectedFile(selected);
      event.target.value = "";
    },
    [processSelectedFile]
  );

  const handleDrop = useCallback(
    async (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragActive(false);
      const dropped = event.dataTransfer.files?.[0];
      if (!dropped) return;
      await processSelectedFile(dropped);
    },
    [processSelectedFile]
  );

  const uploadPlanToCloud = useCallback(
    async (verifiedUser?: PublicUserDTO | null) => {
      if (!preparedFile) {
        setFileError("Please choose your PDF or image diet chart first.");
        return;
      }

      if (verifiedUser?.id) {
        identifyAnonymousUser(verifiedUser.id);
      }

      setIsUploading(true);
      setUploadError(null);

      try {
        const formData = new FormData();
        formData.append("file", preparedFile.file);
        formData.append("mealTags", JSON.stringify(selectedTags));
        if (activeAreaSlug && activeAreaSlug !== "all") {
          formData.append("areaSlug", activeAreaSlug);
        }
        if (planTitle.trim()) {
          formData.append("title", planTitle.trim());
        }

        const response = await fetch("/api/diet/upload", {
          method: "POST",
          credentials: "include",
          body: formData,
        });

        const payload = (await response.json()) as
          | { ok: true; data: SavedDietPlanPayload }
          | ApiErrorShape;

        if (response.status === 401) {
          // Session expired or not present — reopen inline WhatsApp verification smoothly.
          setSessionUser(null);
          setShowInlineAuth(true);
          setUploadError("Please verify your WhatsApp number to save privately.");
          return;
        }

        if (!response.ok || !payload.ok) {
          const message = !payload.ok
            ? payload.error?.message ?? "Upload failed. Please check your file and retry."
            : "Upload failed. Please try again.";
          setUploadError(message);
          return;
        }

        setSavedPlan(payload.data);
        setSignedUrlSecondsLeft(payload.data.signedUrlExpiresInSec);
        setShowInlineAuth(false);
        setPendingInbound(null);

        trackEvent("diet_plan_generated", {
          option_type: "upload",
        });
      } catch {
        setUploadError(
          "Network hiccup on mobile data. Your file is still ready — tap Save Plan to retry."
        );
      } finally {
        setIsUploading(false);
      }
    },
    [preparedFile, selectedTags, activeAreaSlug, planTitle]
  );

  const handleSavePlanClick = useCallback(() => {
    setUploadError(null);
    setAuthError(null);

    if (!preparedFile) {
      setFileError("Attach your PDF or image diet chart first so we can save it privately.");
      return;
    }

    if (sessionUser) {
      void uploadPlanToCloud(sessionUser);
      return;
    }

    setShowInlineAuth(true);
  }, [preparedFile, sessionUser, uploadPlanToCloud]);

  const handleInlineAuthSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setAuthError(null);

      const trimmedName = authName.trim();
      if (trimmedName.length < 2) {
        setAuthError("Please enter your name (at least 2 characters).");
        return;
      }

      const parsedPhone = parseBdPhone(authPhone);
      if (!parsedPhone.ok) {
        setAuthError(parsedPhone.message);
        return;
      }

      setSubmittingAuth(true);
      try {
        const response = await fetch("/api/auth/whatsapp/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            name: trimmedName,
            phone: parsedPhone.phone,
            areaSlug: activeAreaSlug !== "all" ? activeAreaSlug : undefined,
            company_website: authHoneypot,
          }),
        });

        const payload = (await response.json()) as
          | {
              ok: true;
              data: {
                mode: "instant_soft_verify" | "whatsapp_inbound";
                verified: boolean;
                verificationId: string | null;
                nonce: string | null;
                waVerifyUrl: string | null;
                officialWhatsappNumber: string;
                user: PublicUserDTO | null;
              };
            }
          | ApiErrorShape;

        if (!response.ok || !payload.ok) {
          const message = !payload.ok
            ? payload.error?.message ?? "Could not start WhatsApp verification."
            : "Could not start WhatsApp verification.";
          setAuthError(message);
          return;
        }

        if (payload.data.verified && payload.data.user) {
          setSessionUser(payload.data.user);
          setShowInlineAuth(false);
          setPendingInbound(null);
          await uploadPlanToCloud(payload.data.user);
          return;
        }

        if (payload.data.verificationId && payload.data.nonce) {
          setPendingInbound({
            verificationId: payload.data.verificationId,
            nonce: payload.data.nonce,
            waVerifyUrl: payload.data.waVerifyUrl,
            officialWhatsappNumber: payload.data.officialWhatsappNumber,
            expired: false,
          });
          return;
        }

        setAuthError("Verification could not be initialized. Please try again.");
      } catch {
        setAuthError("Network error while verifying WhatsApp. Please try again.");
      } finally {
        setSubmittingAuth(false);
      }
    },
    [authName, authPhone, authHoneypot, activeAreaSlug, uploadPlanToCloud]
  );

  const pollInboundStatus = useCallback(async () => {
    if (!pendingInbound || pendingInbound.expired) return;
    setCheckingInbound(true);
    try {
      const response = await fetch(
        `/api/auth/whatsapp/status?verificationId=${encodeURIComponent(
          pendingInbound.verificationId
        )}`,
        { credentials: "include", cache: "no-store" }
      );
      if (!response.ok) return;

      const payload = (await response.json()) as {
        ok: boolean;
        data?: {
          status: "pending" | "verified" | "expired";
          verified: boolean;
          user: PublicUserDTO | null;
        };
      };

      if (!payload.ok || !payload.data) return;

      if (payload.data.status === "expired") {
        setPendingInbound((prev) => (prev ? { ...prev, expired: true } : null));
        return;
      }

      if (payload.data.verified && payload.data.user) {
        setSessionUser(payload.data.user);
        setPendingInbound(null);
        setShowInlineAuth(false);
        await uploadPlanToCloud(payload.data.user);
      }
    } catch {
      // Transient polling failures retry cleanly on the next tick.
    } finally {
      setCheckingInbound(false);
    }
  }, [pendingInbound, uploadPlanToCloud]);

  useEffect(() => {
    if (!pendingInbound || pendingInbound.expired) return;
    const interval = window.setInterval(() => {
      void pollInboundStatus();
    }, INBOUND_POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [pendingInbound, pollInboundStatus]);

  const handleCopyNonce = useCallback(async () => {
    if (!pendingInbound) return;
    const ok = await copyTextSafe(`VERIFY ${pendingInbound.nonce}`);
    if (ok) {
      setCopiedNonce(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedNonce(false), 2200);
    }
  }, [pendingInbound]);

  const handleResetUpload = useCallback(() => {
    setSavedPlan(null);
    setPreparedFile(null);
    setPlanTitle("");
    setFileError(null);
    setUploadError(null);
    setSignedUrlSecondsLeft(0);
  }, []);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left column: Zero-wall Tag Matcher + Private Vault Upload Card */}
      <div className="space-y-5 lg:col-span-5">
        {/* 1. Zero-Wall Instant Meal Tag & Area Matcher */}
        <section
          aria-labelledby="diet-matcher-heading"
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="diet-matcher-heading"
                className="font-display text-lg font-bold tracking-tight text-ink"
              >
                Match Your Chart to Dhaka Kitchens
              </h2>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                Chart-e ki ki item ache tap korun — instant nearby kitchen match dekhun,
                login charai.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full bg-mint-soft px-2.5 py-1 text-xs font-semibold text-emerald-deep">
              Free &amp; Instant
            </span>
          </div>

          {/* Dhaka Area Selector (synced with useOjonProfile) */}
          <div className="mt-4">
            <label
              htmlFor={areaSelectId}
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary"
            >
              <MapPin
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span>Your Dhaka Neighborhood</span>
            </label>
            <select
              id={areaSelectId}
              value={activeAreaSlug}
              onChange={(e) => setAreaSlug(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-[14px] border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink transition-colors focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/20"
            >
              <option value="all">All Dhaka Neighborhoods</option>
              {areas.map((area) => (
                <option key={area.slug} value={area.slug}>
                  {area.name_en} ({area.name_bn})
                </option>
              ))}
            </select>
          </div>

          {/* Meal Tag Chips */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-secondary">
                Core Meal Tags on Your Plan
              </span>
              <span className="tnum text-xs font-medium text-ink-muted">
                {selectedTags.length}/{MAX_SELECTED_TAGS} selected
              </span>
            </div>

            <div
              role="group"
              aria-label="Diet plan meal tags"
              className="mt-2.5 flex flex-wrap gap-2"
            >
              {DIET_MEAL_TAG_OPTIONS.map((tag) => {
                const isSelected = selectedTags.includes(tag.id);
                const disabled = !isSelected && selectedTags.length >= MAX_SELECTED_TAGS;

                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={disabled}
                    data-testid={`diet-tag-${tag.id}`}
                    onClick={() => toggleMealTag(tag.id)}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3.5 py-2 text-left text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                      isSelected
                        ? "border-emerald-brand bg-emerald-brand text-surface"
                        : disabled
                          ? "cursor-not-allowed border-[rgba(17,24,21,0.06)] bg-subtle text-ink-muted opacity-60"
                          : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink hover:border-emerald-brand/40 hover:bg-mint-soft/50"
                    }`}
                  >
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                    ) : null}
                    <span>{tag.label}</span>
                    <span
                      className={`bangla-safe text-[11px] font-medium ${
                        isSelected ? "text-mint-soft" : "text-ink-muted"
                      }`}
                    >
                      {tag.labelBn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Per-Meal Budget Cap */}
          <div className="mt-5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <SlidersHorizontal
                className="h-3.5 w-3.5 text-emerald-brand"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span>Max Budget per Meal (Optional)</span>
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {BUDGET_PRESETS.map((preset) => {
                const active = maxPriceBdt === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMaxPriceBdt(preset.value)}
                    className={`tnum inline-flex min-h-[44px] items-center rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                      active
                        ? "border-[rgba(15,118,110,0.28)] bg-mint-soft text-emerald-deep"
                        : "border-[rgba(17,24,21,0.08)] bg-canvas text-ink-secondary hover:bg-subtle hover:text-ink"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. Private Plan Upload & Cloud Vault Card */}
        <section
          aria-labelledby="diet-vault-heading"
          className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="diet-vault-heading"
                className="font-display text-lg font-bold tracking-tight text-ink"
              >
                Save Your Diet Chart Privately
              </h2>
              <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                Doctor ba nutritionist-er PDF/photo ekhane rakhun — pore jekono shomoy
                access korte parben.
              </p>
            </div>
          </div>

          {/* Explicit Privacy Guarantee Badge */}
          <div className="mt-3.5 flex items-center gap-2.5 rounded-[16px] border border-[rgba(15,118,110,0.16)] bg-mint-soft/70 px-3.5 py-2.5">
            <Lock
              className="h-4 w-4 shrink-0 text-emerald-brand"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <p className="text-xs font-semibold text-emerald-deep">
              Stored in encrypted private vault — 60s signed access only
            </p>
          </div>

          <AnimatePresence mode="wait">
            {savedPlan ? (
              <m.div
                key="saved-confirmation"
                variants={PANEL_VARIANTS}
                initial="hidden"
                animate="visible"
                exit="exit"
                data-testid="diet-upload-confirmation"
                className="mt-4 rounded-[20px] border border-[rgba(16,185,129,0.28)] bg-mint-soft p-4 sm:p-5"
              >
                <m.div
                  initial={{ scale: 0.92, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={SPRING_APPLE}
                  className="flex items-start gap-3"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-brand text-surface">
                    <CheckCircle2 className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-bold text-emerald-deep">
                      Plan Saved to Private Vault
                    </h3>
                    <p className="mt-0.5 truncate text-sm font-medium text-ink">
                      {savedPlan.title}
                    </p>
                    <p className="tnum mt-1 text-xs text-ink-secondary">
                      {savedPlan.mimeType === "application/pdf" ? "PDF Document" : "Sanitized Image"}{" "}
                      · {formatFileSize(savedPlan.sizeBytes)} ·{" "}
                      {savedPlan.matchedKitchenIds.length} Dhaka kitchen
                      {savedPlan.matchedKitchenIds.length === 1 ? "" : "s"} matched
                    </p>
                  </div>
                </m.div>

                {savedPlan.mealTags.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {savedPlan.mealTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-emerald-deep"
                      >
                        {getDietMealTagLabel(tag)}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[rgba(15,118,110,0.16)] bg-surface/90 px-3 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-deep">
                    <Clock className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                    <span className="tnum">
                      {signedUrlSecondsLeft > 0
                        ? `60s signed link expires in ${signedUrlSecondsLeft}s`
                        : "60s signed link expired for your privacy"}
                    </span>
                  </span>

                  {isExternalHostedSignedUrl(savedPlan.signedUrl) &&
                  signedUrlSecondsLeft > 0 ? (
                    <a
                      href={savedPlan.signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-xs font-bold text-emerald-brand hover:underline"
                    >
                      <span>Open File</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={handleResetUpload}
                  className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[rgba(15,118,110,0.24)] bg-surface px-4 py-2.5 text-sm font-semibold text-emerald-deep transition-colors hover:bg-canvas touch-manipulation"
                >
                  <FileUp className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  <span>Upload Another Plan</span>
                </button>
              </m.div>
            ) : (
              <m.div
                key="upload-form"
                variants={PANEL_VARIANTS}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="mt-4 space-y-4"
              >
                {/* Optional Title Input */}
                <div>
                  <label
                    htmlFor={titleInputId}
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Plan Name (Optional)
                  </label>
                  <input
                    id={titleInputId}
                    type="text"
                    maxLength={120}
                    value={planTitle}
                    onChange={(e) => setPlanTitle(e.target.value)}
                    placeholder="e.g. Dr. Rahman's Fat Loss Chart"
                    className="mt-1.5 min-h-[44px] w-full rounded-[14px] border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/20"
                  />
                </div>

                {/* Drag-and-Drop / Tap File Picker */}
                <div>
                  <input
                    ref={fileInputRef}
                    id={fileInputId}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    onChange={handleFileInputChange}
                    data-testid="diet-file-input"
                    className="sr-only"
                  />

                  {!preparedFile ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragActive(true);
                      }}
                      onDragLeave={() => setIsDragActive(false)}
                      onDrop={handleDrop}
                      className={`rounded-[20px] border-2 border-dashed p-5 text-center transition-colors ${
                        isDragActive
                          ? "border-emerald-brand bg-mint-soft/70"
                          : "border-[rgba(17,24,21,0.14)] bg-canvas hover:border-emerald-brand/50"
                      }`}
                    >
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-surface text-emerald-brand shadow-[0_2px_10px_rgba(17,24,21,0.06)]">
                        {isCompressing ? (
                          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                        ) : (
                          <FileUp className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-3 font-display text-sm font-bold text-ink">
                        {isCompressing
                          ? "Optimizing image & stripping EXIF..."
                          : "Drop your PDF or diet photo here"}
                      </p>
                      <p className="mt-1 text-xs text-ink-muted">
                        PDF, JPG, PNG, or WebP · Max 5 MB · Images auto-compressed for 4G
                      </p>
                      <button
                        type="button"
                        disabled={isCompressing}
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-3.5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.12)] bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-emerald-brand/40 hover:text-emerald-brand touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                      >
                        <span>Choose File</span>
                      </button>
                    </div>
                  ) : (
                    <div
                      data-testid="diet-selected-file"
                      className="flex items-center gap-3 rounded-[18px] border border-[rgba(15,118,110,0.2)] bg-canvas p-3.5"
                    >
                      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-mint-soft text-emerald-brand">
                        {preparedFile.isPdf ? (
                          <FileText className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                        ) : (
                          <ImageIcon className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">
                          {preparedFile.displayName}
                        </p>
                        <p className="tnum mt-0.5 text-xs text-ink-secondary">
                          {preparedFile.isPdf ? "PDF" : "Image"} ·{" "}
                          {formatFileSize(preparedFile.uploadBytes)}
                          {preparedFile.compressed
                            ? ` (from ${formatFileSize(preparedFile.originalBytes)} · EXIF stripped)`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove selected file"
                        onClick={() => {
                          setPreparedFile(null);
                          setFileError(null);
                          setUploadError(null);
                        }}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[rgba(17,24,21,0.08)] bg-surface text-ink-secondary transition-colors hover:border-danger/30 hover:text-danger touch-manipulation"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {fileError ? (
                    <p
                      role="alert"
                      className="mt-2 flex items-start gap-1.5 text-xs font-medium text-danger"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{fileError}</span>
                    </p>
                  ) : null}
                </div>

                {/* Inline WhatsApp Verification Step (only triggered if guest clicks Save) */}
                <AnimatePresence>
                  {showInlineAuth && !sessionUser ? (
                    <m.div
                      key="inline-wa-auth"
                      variants={PANEL_VARIANTS}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      data-testid="diet-inline-auth"
                      className="rounded-[20px] border border-[rgba(15,118,110,0.22)] bg-canvas p-4"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint-soft text-emerald-brand">
                          <ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-display text-sm font-bold text-ink">
                            Quick WhatsApp Verify to Lock Your Vault
                          </h3>
                          <p className="mt-0.5 bangla-safe text-xs text-ink-secondary">
                            Apnar personal diet chart private rakhte 1-bar WhatsApp number
                            confirm korun — tarpor auto-save hoye jabe.
                          </p>
                        </div>
                      </div>

                      {pendingInbound ? (
                        <div className="mt-3.5 space-y-3">
                          <div className="rounded-[14px] border border-[rgba(17,24,21,0.08)] bg-surface p-3">
                            <p className="text-xs font-medium text-ink-secondary">
                              Send this code to HealthyKhai WhatsApp:
                            </p>
                            <p className="tnum mt-1 font-display text-lg font-extrabold tracking-wide text-emerald-deep">
                              VERIFY {pendingInbound.nonce}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {pendingInbound.waVerifyUrl ? (
                              <a
                                href={pendingInbound.waVerifyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-semibold text-surface transition-colors hover:bg-emerald-deep"
                              >
                                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                                <span>Open WhatsApp</span>
                              </a>
                            ) : null}

                            {/* Facebook/Instagram Android in-app WebView fallback */}
                            <button
                              type="button"
                              onClick={handleCopyNonce}
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.12)] bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-subtle touch-manipulation"
                            >
                              {copiedNonce ? (
                                <Check className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                              ) : (
                                <Copy className="h-4 w-4" aria-hidden="true" />
                              )}
                              <span>{copiedNonce ? "Copied Code" : "Copy Verify Code"}</span>
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                            <span>
                              {pendingInbound.expired
                                ? "Code expired — request a fresh one."
                                : "Waiting for WhatsApp confirmation..."}
                            </span>
                            <button
                              type="button"
                              disabled={checkingInbound}
                              onClick={() => {
                                if (pendingInbound.expired) {
                                  setPendingInbound(null);
                                } else {
                                  void pollInboundStatus();
                                }
                              }}
                              className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-emerald-brand hover:underline"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${checkingInbound ? "animate-spin" : ""}`}
                                aria-hidden="true"
                              />
                              <span>
                                {pendingInbound.expired ? "Try Again" : "Check Now"}
                              </span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <form onSubmit={handleInlineAuthSubmit} className="mt-3.5 space-y-3">
                          {/* Hidden bot honeypot */}
                          <div className="hidden" aria-hidden="true">
                            <label htmlFor={honeypotInputId}>Company website</label>
                            <input
                              id={honeypotInputId}
                              name="company_website"
                              type="text"
                              tabIndex={-1}
                              autoComplete="off"
                              value={authHoneypot}
                              onChange={(e) => setAuthHoneypot(e.target.value)}
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={authNameInputId}
                              className="block text-xs font-semibold text-ink-secondary"
                            >
                              Your Name
                            </label>
                            <input
                              id={authNameInputId}
                              type="text"
                              required
                              minLength={2}
                              maxLength={80}
                              autoComplete="name"
                              value={authName}
                              onChange={(e) => setAuthName(e.target.value)}
                              placeholder="e.g. Tanvir Hasan"
                              className="mt-1 min-h-[44px] w-full rounded-[14px] border border-[rgba(17,24,21,0.12)] bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/20"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={authPhoneInputId}
                              className="block text-xs font-semibold text-ink-secondary"
                            >
                              Bangladeshi WhatsApp Number
                            </label>
                            <input
                              id={authPhoneInputId}
                              type="tel"
                              required
                              autoComplete="tel"
                              inputMode="tel"
                              value={authPhone}
                              onChange={(e) => setAuthPhone(e.target.value)}
                              placeholder="017XXXXXXXX বা ০১৭XXXXXXXX"
                              className="tnum mt-1 min-h-[44px] w-full rounded-[14px] border border-[rgba(17,24,21,0.12)] bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/20"
                            />
                          </div>

                          {authError ? (
                            <p
                              role="alert"
                              className="flex items-start gap-1.5 text-xs font-medium text-danger"
                            >
                              <AlertCircle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{authError}</span>
                            </p>
                          ) : null}

                          <button
                            type="submit"
                            disabled={submittingAuth || isUploading}
                            data-testid="diet-auth-submit"
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2.5 text-sm font-semibold text-surface transition-colors hover:bg-emerald-deep disabled:opacity-60 touch-manipulation"
                          >
                            {submittingAuth ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <MessageCircle className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span>
                              {submittingAuth
                                ? "Verifying & Saving..."
                                : "Verify WhatsApp & Save Plan"}
                            </span>
                          </button>
                        </form>
                      )}
                    </m.div>
                  ) : null}
                </AnimatePresence>

                {uploadError ? (
                  <p
                    role="alert"
                    className="flex items-start gap-1.5 rounded-[14px] border border-danger/20 bg-danger/5 px-3 py-2.5 text-xs font-medium text-danger"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{uploadError}</span>
                  </p>
                ) : null}

                {/* Primary Cloud Save CTA (hidden while inline auth form is actively open) */}
                {!(showInlineAuth && !sessionUser) ? (
                  <button
                    type="button"
                    disabled={!preparedFile || isCompressing || isUploading}
                    onClick={handleSavePlanClick}
                    data-testid="diet-save-cloud-btn"
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-3 text-sm font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-muted touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Encrypting &amp; Saving...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                        <span>
                          {sessionUser
                            ? "Save Plan to Cloud"
                            : "Save Plan to Cloud (Quick Verify)"}
                        </span>
                      </>
                    )}
                  </button>
                ) : null}
              </m.div>
            )}
          </AnimatePresence>
        </section>
      </div>

      {/* Right column: Instant Zero-Wall Matched Dhaka Kitchens */}
      <section
        aria-labelledby="matched-kitchens-heading"
        className="space-y-4 lg:col-span-7"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Utensils
                className="h-4 w-4 text-emerald-brand"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <h2
                id="matched-kitchens-heading"
                className="font-display text-lg font-bold tracking-tight text-ink"
              >
                Matched Kitchens for Your Plan
              </h2>
            </div>
            <p className="tnum mt-1 text-xs font-medium text-ink-secondary">
              Showing{" "}
              <span className="font-bold text-ink">{matchedResults.length}</span>{" "}
              kitchen{matchedResults.length === 1 ? "" : "s"} for{" "}
              <span className="font-semibold text-emerald-deep">{activeAreaLabel}</span>
              {selectedTags.length > 0
                ? ` · ${selectedTags.map(getDietMealTagLabel).join(", ")}`
                : ""}
            </p>
          </div>

          {activeAreaSlug !== "all" && exactAreaMatchCount === 0 && matchedResults.length > 0 ? (
            <span className="rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-3 py-1 text-xs font-semibold text-[#9A3412]">
              Showing nearest Dhaka alternatives
            </span>
          ) : null}
        </div>

        {matchedResults.length === 0 ? (
          <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-6 text-center">
            <p className="font-display text-base font-bold text-ink">
              No active kitchens loaded yet
            </p>
            <p className="mt-1 bangla-safe text-sm text-ink-secondary">
              Try switching to All Dhaka or adjusting your meal tags.
            </p>
          </div>
        ) : (
          <div
            data-testid="diet-matched-kitchens"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            {matchedResults.map((match) => {
              const isSavedMatch = savedMatchedIdSet.has(match.kitchen.id);
              return (
                <div
                  key={match.kitchen.id}
                  className="flex flex-col"
                >
                  {/* Transparent match reasons header strip */}
                  <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
                    {isSavedMatch ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-brand px-2.5 py-0.5 text-[11px] font-bold text-surface">
                        <Check className="h-3 w-3" strokeWidth={2.25} aria-hidden="true" />
                        <span>Saved Plan Match</span>
                      </span>
                    ) : null}
                    {match.matchReasons.slice(0, 2).map((reason) => (
                      <span
                        key={reason}
                        className="tnum inline-flex items-center rounded-full border border-[rgba(15,118,110,0.16)] bg-mint-soft/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-deep"
                      >
                        {reason}
                      </span>
                    ))}
                  </div>

                  <div className="flex-1">
                    <KitchenCard
                      kitchen={match.kitchen}
                      matchesOjonGoal={match.matchedTags.length > 0}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
