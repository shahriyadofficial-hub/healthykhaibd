/**
 * Mobile-first verified photo review submission flow supporting both an in-page
 * `<GlassSheet />` modal (`mode="modal"` on `/kitchen/[slug]`) and an embedded
 * form (`mode="inline"` on the 36-hour WhatsApp knock page `/review/[kitchenSlug]`).
 *
 * Handles `/api/auth/me` session inspection, inline Banglish WhatsApp verification
 * (`instant_soft_verify` & `whatsapp_inbound` polling), tactile 1–5 star ratings,
 * client-side Canvas EXIF-stripping compression (`<= 600KB`), optional private
 * receipt uploads (`<= 3MB`, JPEG/PNG/WebP/PDF), multipart submission to
 * `POST /api/reviews`, PostHog telemetry, and an animated `+৳10 Added (Pending)`
 * celebration state.
 *
 * Implements docs/01-BRANDING-DESIGN.md (§2.2, §3, §5.1), docs/02-PRD.md (Story 4.1, §4),
 * docs/06-SECURITY-ANTIFRAUD.md (§3), and AGENTS.md (§3–§5).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  Lock,
  MessageCircle,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { identifyAnonymousUser, trackEvent } from "@/lib/analytics";
import { parseBdPhone } from "@/lib/bd-phone";
import {
  ImageCompressError,
  compressImageForUpload,
  type CompressedImageResult,
} from "@/lib/image-compress";
import { EASE_OUT_APPLE, SPRING_APPLE, SPRING_SNAPPY } from "@/lib/motion";
import type { PublicUserDTO } from "@/lib/supabase/types";

/**
 * Successful review payload returned by `POST /api/reviews` (`HTTP 201`).
 */
export interface SubmittedReviewResponse {
  readonly reviewId: string;
  readonly rewardEligible: boolean;
  readonly creditAddedBdt: number;
  readonly message: string;
}

export interface ReviewFormModalProps {
  /** Renders inside `<GlassSheet />` for `/kitchen/[slug]` or directly on `/review/[kitchenSlug]`. */
  mode: "modal" | "inline";
  /** Controls `<GlassSheet />` visibility when `mode="modal"`. Ignored in `inline` mode. */
  isOpen?: boolean;
  /** Called when the user dismisses the modal sheet. */
  onClose?: () => void;
  /** Public kitchen UUID submitted to `POST /api/reviews`. */
  kitchenId: string;
  /** Public kitchen URL slug for back-navigation links. */
  kitchenSlug: string;
  /** Public kitchen display name for contextual headings and copy. */
  kitchenName: string;
  /** Optional Dhaka area slug passed to WhatsApp auth init for attribution. */
  areaSlug?: string;
  /** Optional Demo Code pre-filled from `?code=` on the 36h WhatsApp knock link. */
  initialDemoCode?: string;
  /** Optional callback fired once a verified review is created (`HTTP 201`). */
  onSubmitted?: (data: SubmittedReviewResponse) => void;
}

type FlowStep =
  | "checking_session"
  | "auth_form"
  | "pending_inbound"
  | "review_form"
  | "celebration";

interface PendingInboundState {
  readonly verificationId: string;
  readonly nonce: string;
  readonly waVerifyUrl: string | null;
  readonly officialWhatsappNumber: string;
  readonly expired: boolean;
}

interface PreparedMealPhoto {
  readonly file: File;
  readonly previewUrl: string;
  readonly originalBytes: number;
  readonly compressedBytes: number;
  readonly mimeType: "image/webp" | "image/jpeg";
  readonly width: number;
  readonly height: number;
}

interface PreparedReceiptFile {
  readonly file: File;
  readonly previewUrl: string | null;
  readonly isPdf: boolean;
  readonly sizeBytes: number;
  readonly label: string;
}

interface ApiErrorPayload {
  readonly ok: false;
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
  };
}

type SubRatingKey = "taste" | "hygiene" | "portion" | "delivery";

interface SubRatingConfig {
  readonly key: SubRatingKey;
  readonly label: string;
  readonly hint: string;
}

const MIN_COMMENT_LENGTH = 20;
const MAX_COMMENT_LENGTH = 1500;
const MAX_RECEIPT_BYTES = 3 * 1024 * 1024;
const DEMO_CODE_PATTERN = /^[A-Za-z0-9-]{4,32}$/;
const INBOUND_POLL_INTERVAL_MS = 2500;

const OVERALL_RATING_LABELS: Readonly<Record<number, string>> = {
  1: "Khub baje experience",
  2: "Bhalo laglo na",
  3: "Motamuti thik ache",
  4: "Bhalo homemade meal!",
  5: "Darun! Highly recommended",
};

const SUB_RATING_FIELDS: readonly SubRatingConfig[] = [
  { key: "taste", label: "Taste", hint: "Swad & tel-moshla balance" },
  { key: "hygiene", label: "Hygiene", hint: "Cleanliness & fresh packaging" },
  { key: "portion", label: "Portion", hint: "Pet bhorlo kina" },
  { key: "delivery", label: "Delivery", hint: "On-time & intact box" },
] as const;

const STEP_TRANSITION_VARIANTS = {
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

const CELEBRATION_BADGE_VARIANTS = {
  hidden: { opacity: 0, scale: 0.84 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: SPRING_APPLE,
  },
};

function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(kb))} KB`;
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
 * Maps server error codes from `POST /api/reviews` into clear, supportive Dhaka Banglish guidance.
 */
function formatReviewApiError(
  status: number,
  code?: string,
  serverMessage?: string
): string {
  if (status === 409 || code === "DUPLICATE_PHOTO") {
    return "Ei meal-er chobi agei submit kora hoyeche! Apnar nijer meal-er ekta notun, original chobi upload korun.";
  }
  if (status === 403 || code === "SELF_REVIEW_FORBIDDEN") {
    return "Kitchen owner nijer listing-e review dite parben na. Shudhu real buyer-der review accept kora hoy.";
  }
  if (status === 429 || code === "RATE_LIMITED") {
    return "Kichu shomoy-er moddhe onek review pathano hoyeche. Ektu por abar try korun.";
  }
  if (code === "INVALID_MIME_TYPE") {
    return "Unsupported file format. Meal photo-r jonno JPG, PNG, ba WebP (ar receipt-e PDF o) upload korun.";
  }
  if (code === "FILE_TOO_LARGE") {
    return "File-ta 3 MB-er beshi boro. Ektu choto file select korun.";
  }
  if (serverMessage && serverMessage.trim().length > 0) {
    return serverMessage;
  }
  return "Review submit kora jacche na. Network check kore abar try korun.";
}

interface StarRatingRowProps {
  id: string;
  label: string;
  hint?: string;
  value: number | null;
  required?: boolean;
  size?: "lg" | "md";
  testIdPrefix?: string;
  onChange: (nextValue: number | null) => void;
}

/**
 * Accessible tactile 1–5 star rating control with `>= 44x44px` hit targets,
 * keyboard ArrowLeft/ArrowRight navigation, and optional clear-on-reclick.
 */
function StarRatingRow({
  id,
  label,
  hint,
  value,
  required = false,
  size = "md",
  testIdPrefix,
  onChange,
}: StarRatingRowProps) {
  const activeValue = value ?? 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, star: number) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      onChange(Math.min(5, star + 1));
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      const next = star - 1;
      onChange(next >= 1 ? next : required ? 1 : null);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span
            id={id}
            className={`font-display font-bold text-ink ${
              size === "lg" ? "text-base" : "text-sm"
            }`}
          >
            {label}
          </span>
          {required ? (
            <span className="ml-1.5 rounded-full bg-apricot-soft px-2 py-0.5 text-[11px] font-bold text-[#9A3412]">
              Required
            </span>
          ) : (
            <span className="ml-1.5 text-xs font-medium text-ink-muted">
              Optional
            </span>
          )}
          {hint ? (
            <p className="bangla-safe text-xs text-ink-muted">{hint}</p>
          ) : null}
        </div>

        <span className="tnum shrink-0 text-xs font-bold text-ink-secondary">
          {activeValue > 0 ? `${activeValue}/5` : "Not rated"}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-labelledby={id}
        aria-required={required}
        className="flex flex-wrap items-center gap-1.5"
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isFilled = star <= activeValue;
          const isChecked = activeValue === star;

          return (
            <m.button
              key={star}
              type="button"
              role="radio"
              aria-checked={isChecked}
              aria-label={`${label}: ${star} out of 5 stars`}
              data-testid={testIdPrefix ? `${testIdPrefix}-${star}` : undefined}
              whileTap={{ scale: 0.92 }}
              transition={SPRING_SNAPPY}
              onKeyDown={(event) => handleKeyDown(event, star)}
              onClick={() => {
                // Allow clearing optional sub-ratings by tapping the currently selected star again.
                if (!required && activeValue === star) {
                  onChange(null);
                } else {
                  onChange(star);
                }
              }}
              className={`inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-[14px] border transition-colors duration-150 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                isFilled
                  ? "border-[rgba(217,119,6,0.34)] bg-apricot-soft text-turmeric"
                  : "border-[rgba(17,24,21,0.1)] bg-canvas text-ink-muted hover:border-[rgba(217,119,6,0.28)] hover:bg-apricot-soft/50"
              }`}
            >
              <Star
                className={
                  size === "lg"
                    ? `h-6 w-6 ${isFilled ? "fill-turmeric text-turmeric" : ""}`
                    : `h-5 w-5 ${isFilled ? "fill-turmeric text-turmeric" : ""}`
                }
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </m.button>
          );
        })}
      </div>

      {size === "lg" && activeValue > 0 ? (
        <p className="bangla-safe text-xs font-semibold text-emerald-deep">
          {OVERALL_RATING_LABELS[activeValue]}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Verified photo review submission component for both in-page modal (`mode="modal"`)
 * and dedicated 36h WhatsApp knock landing page (`mode="inline"`).
 */
export function ReviewFormModal({
  mode,
  isOpen = false,
  onClose,
  kitchenId,
  kitchenSlug,
  kitchenName,
  areaSlug = "dhaka",
  initialDemoCode = "",
  onSubmitted,
}: ReviewFormModalProps) {
  const isActive = mode === "inline" ? true : isOpen;

  const authNameId = useId();
  const authPhoneId = useId();
  const honeypotId = useId();
  const overallLabelId = useId();
  const demoCodeId = useId();
  const commentId = useId();
  const mealPhotoInputId = useId();
  const receiptInputId = useId();

  // Session & inline WhatsApp auth state
  const [step, setStep] = useState<FlowStep>("checking_session");
  const [user, setUser] = useState<PublicUserDTO | null>(null);
  const [authFullName, setAuthFullName] = useState("");
  const [authPhone, setAuthPhone] = useState("");
  const [authHoneypot, setAuthHoneypot] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [inboundState, setInboundState] = useState<PendingInboundState | null>(null);
  const [checkingInbound, setCheckingInbound] = useState(false);
  const [copiedNonce, setCopiedNonce] = useState(false);

  // Review form state
  const [ratingOverall, setRatingOverall] = useState<number>(5);
  const [subRatings, setSubRatings] = useState<Record<SubRatingKey, number | null>>({
    taste: null,
    hygiene: null,
    portion: null,
    delivery: null,
  });
  const [demoCode, setDemoCode] = useState(initialDemoCode);
  const [comment, setComment] = useState("");

  // Media upload state (meal photo compressed client-side via Canvas; receipt image compressed or PDF preserved)
  const [mealPhoto, setMealPhoto] = useState<PreparedMealPhoto | null>(null);
  const [compressingMeal, setCompressingMeal] = useState(false);
  const [mealPhotoError, setMealPhotoError] = useState<string | null>(null);

  const [receiptFile, setReceiptFile] = useState<PreparedReceiptFile | null>(null);
  const [processingReceipt, setProcessingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  // Submission & celebration state
  const [formError, setFormError] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [demoCodeError, setDemoCodeError] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<SubmittedReviewResponse | null>(
    null
  );

  // Refs for cleanup, focus-first-error, and race-safe async checks
  const activeRequestIdRef = useRef(0);
  const mealPreviewUrlRef = useRef<string | null>(null);
  const receiptPreviewUrlRef = useRef<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const mealInputRef = useRef<HTMLInputElement>(null);
  const mealTriggerRef = useRef<HTMLButtonElement>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const commentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const demoCodeInputRef = useRef<HTMLInputElement>(null);
  const onSubmittedRef = useRef(onSubmitted);

  useEffect(() => {
    onSubmittedRef.current = onSubmitted;
  }, [onSubmitted]);

  // Revoke object URLs and clear copy timers on unmount to prevent mobile WebView memory leaks.
  useEffect(() => {
    return () => {
      if (mealPreviewUrlRef.current) {
        URL.revokeObjectURL(mealPreviewUrlRef.current);
      }
      if (receiptPreviewUrlRef.current) {
        URL.revokeObjectURL(receiptPreviewUrlRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Check `/api/auth/me` whenever the form mounts (inline) or modal opens so returning users skip auth.
  useEffect(() => {
    if (!isActive || submittedResult || user) return;

    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (cancelled || activeRequestIdRef.current !== requestId) return;

        if (response.ok) {
          const json = (await response.json()) as {
            ok?: boolean;
            data?: { user: PublicUserDTO | null };
          };
          const existingUser = json.data?.user ?? null;
          if (existingUser) {
            identifyAnonymousUser(existingUser.id);
            setUser(existingUser);
            return;
          }
        }

        setStep("auth_form");
      } catch {
        if (!cancelled && activeRequestIdRef.current === requestId) {
          setStep("auth_form");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isActive, submittedResult, user]);

  // Poll `/api/auth/whatsapp/status` when operating in `whatsapp_inbound` verification mode.
  const pollInboundStatus = useCallback(
    async (verificationId: string, requestId: number) => {
      setCheckingInbound(true);
      try {
        const response = await fetch(
          `/api/auth/whatsapp/status?verificationId=${encodeURIComponent(verificationId)}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          }
        );

        if (activeRequestIdRef.current !== requestId || !response.ok) return;

        const json = (await response.json()) as {
          ok: boolean;
          data?: {
            status: "pending" | "verified" | "expired";
            verified: boolean;
            user: PublicUserDTO | null;
          };
        };

        if (!json.ok || !json.data) return;

        if (json.data.verified && json.data.user) {
          identifyAnonymousUser(json.data.user.id);
          setUser(json.data.user);
          setInboundState(null);
          setStep("review_form");
          return;
        }

        if (json.data.status === "expired") {
          setInboundState((prev) => (prev ? { ...prev, expired: true } : prev));
        }
      } catch {
        // Silent retry on next polling interval for spotty Dhaka 4G connections.
      } finally {
        if (activeRequestIdRef.current === requestId) {
          setCheckingInbound(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isActive || step !== "pending_inbound" || !inboundState || inboundState.expired) {
      return;
    }

    const requestId = activeRequestIdRef.current;
    const verificationId = inboundState.verificationId;

    const timer = window.setInterval(() => {
      void pollInboundStatus(verificationId, requestId);
    }, INBOUND_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [inboundState, isActive, pollInboundStatus, step]);

  const handleCloseModal = useCallback(() => {
    onClose?.();
  }, [onClose]);

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError(null);

    const trimmedName = authFullName.trim();
    if (trimmedName.length < 2) {
      setAuthError("Apnar naam likhun (minimum 2 characters).");
      return;
    }

    const parsedPhone = parseBdPhone(authPhone);
    if (!parsedPhone.ok) {
      setAuthError(parsedPhone.message);
      return;
    }

    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;
    setSubmittingAuth(true);

    try {
      const response = await fetch("/api/auth/whatsapp/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          fullName: trimmedName,
          phone: parsedPhone.phone,
          areaSlug,
          company_website: authHoneypot,
        }),
      });

      if (activeRequestIdRef.current !== requestId) return;

      const payload = (await response.json()) as
        | {
            ok: true;
            data: {
              mode: "whatsapp_inbound" | "instant_soft_verify";
              verified: boolean;
              verificationId: string | null;
              nonce: string | null;
              waVerifyUrl: string | null;
              officialWhatsappNumber: string;
              user: PublicUserDTO | null;
              ignored?: boolean;
            };
          }
        | ApiErrorPayload;

      if (!response.ok || !payload.ok) {
        const message =
          !payload.ok && payload.error?.message
            ? payload.error.message
            : "Verification start kora jacche na. Abar try korun.";
        setAuthError(message);
        return;
      }

      if (payload.data.ignored) {
        setAuthError("Unable to verify this request. Please refresh and try again.");
        return;
      }

      if (payload.data.verified) {
        if (payload.data.user) {
          identifyAnonymousUser(payload.data.user.id);
          setUser(payload.data.user);
        }
        setStep("review_form");
        return;
      }

      if (payload.data.verificationId && payload.data.nonce) {
        setInboundState({
          verificationId: payload.data.verificationId,
          nonce: payload.data.nonce,
          waVerifyUrl: payload.data.waVerifyUrl,
          officialWhatsappNumber: payload.data.officialWhatsappNumber,
          expired: false,
        });
        setStep("pending_inbound");
        return;
      }

      setAuthError("Verification response incomplete. Please try again.");
    } catch {
      if (activeRequestIdRef.current === requestId) {
        setAuthError("Network ektu slow lagche. Internet check kore abar try korun.");
      }
    } finally {
      if (activeRequestIdRef.current === requestId) {
        setSubmittingAuth(false);
      }
    }
  };

  const replaceMealPhotoPreview = (nextPhoto: PreparedMealPhoto | null) => {
    if (mealPreviewUrlRef.current) {
      URL.revokeObjectURL(mealPreviewUrlRef.current);
      mealPreviewUrlRef.current = null;
    }
    if (nextPhoto) {
      mealPreviewUrlRef.current = nextPhoto.previewUrl;
    }
    setMealPhoto(nextPhoto);
  };

  const replaceReceiptPreview = (nextReceipt: PreparedReceiptFile | null) => {
    if (receiptPreviewUrlRef.current) {
      URL.revokeObjectURL(receiptPreviewUrlRef.current);
      receiptPreviewUrlRef.current = null;
    }
    if (nextReceipt?.previewUrl) {
      receiptPreviewUrlRef.current = nextReceipt.previewUrl;
    }
    setReceiptFile(nextReceipt);
  };

  const handleMealPhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    // Reset input value so re-picking the same file after fixing an error still triggers onChange.
    event.target.value = "";
    if (!selected) return;

    setMealPhotoError(null);
    setFormError(null);
    setCompressingMeal(true);

    try {
      // Compress via Canvas (<= 600KB) so Dhaka 4G uploads succeed quickly and GPS EXIF is stripped client-side.
      const compressed: CompressedImageResult = await compressImageForUpload(selected, {
        maxDimension: 1200,
        targetBytes: 450 * 1024,
        maxBytes: 600 * 1024,
      });

      const previewUrl = URL.createObjectURL(compressed.file);
      replaceMealPhotoPreview({
        file: compressed.file,
        previewUrl,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
        mimeType: compressed.mimeType,
        width: compressed.width,
        height: compressed.height,
      });
    } catch (error) {
      if (error instanceof ImageCompressError) {
        setMealPhotoError(error.message);
      } else {
        setMealPhotoError(
          "Chobi process kora jacche na. Standard JPG, PNG, ba WebP meal photo select korun."
        );
      }
    } finally {
      setCompressingMeal(false);
    }
  };

  const handleReceiptChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;

    setReceiptError(null);
    setFormError(null);

    const lowerType = selected.type.toLowerCase();
    const isPdf =
      lowerType === "application/pdf" || selected.name.toLowerCase().endsWith(".pdf");

    if (isPdf) {
      if (selected.size <= 0) {
        setReceiptError("Selected PDF file is empty.");
        return;
      }
      if (selected.size > MAX_RECEIPT_BYTES) {
        setReceiptError("PDF receipt 3 MB-er choto hote hobe.");
        return;
      }

      replaceReceiptPreview({
        file: selected,
        previewUrl: null,
        isPdf: true,
        sizeBytes: selected.size,
        label: selected.name || "receipt.pdf",
      });
      return;
    }

    setProcessingReceipt(true);
    try {
      // Compress image receipts automatically to strip EXIF and keep mobile uploads snappy.
      const compressed = await compressImageForUpload(selected, {
        maxDimension: 1400,
        targetBytes: 500 * 1024,
        maxBytes: 600 * 1024,
      });

      const previewUrl = URL.createObjectURL(compressed.file);
      replaceReceiptPreview({
        file: compressed.file,
        previewUrl,
        isPdf: false,
        sizeBytes: compressed.compressedBytes,
        label: `Receipt (${compressed.mimeType === "image/webp" ? "WebP" : "JPEG"})`,
      });
    } catch (error) {
      if (error instanceof ImageCompressError) {
        setReceiptError(error.message);
      } else {
        setReceiptError(
          "Receipt file read kora jacche na. JPG, PNG, WebP, ba PDF (<= 3 MB) select korun."
        );
      }
    } finally {
      setProcessingReceipt(false);
    }
  };

  const handleReviewSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setCommentError(null);
    setDemoCodeError(null);
    setMealPhotoError(null);

    const trimmedComment = comment.trim();
    const trimmedDemoCode = demoCode.trim();

    if (trimmedDemoCode.length > 0 && !DEMO_CODE_PATTERN.test(trimmedDemoCode)) {
      setDemoCodeError(
        "Demo code 4–32 characters (letters, digits, hyphen only) hote hobe."
      );
      demoCodeInputRef.current?.focus();
      return;
    }

    if (trimmedComment.length < MIN_COMMENT_LENGTH) {
      const needed = MIN_COMMENT_LENGTH - trimmedComment.length;
      setCommentError(
        `Please write at least ${MIN_COMMENT_LENGTH} characters (aro ${needed} character likhun) so Dhaka buyers get an honest review.`
      );
      commentTextareaRef.current?.focus();
      return;
    }

    if (trimmedComment.length > MAX_COMMENT_LENGTH) {
      setCommentError(`Review maximum ${MAX_COMMENT_LENGTH} characters-er moddhe rakhun.`);
      commentTextareaRef.current?.focus();
      return;
    }

    if (!mealPhoto) {
      setMealPhotoError(
        "Verified review ar +৳10 reward-er jonno apnar meal-er 1ta clear chobi upload korun."
      );
      mealTriggerRef.current?.focus();
      return;
    }

    setSubmittingReview(true);

    try {
      const formData = new FormData();
      formData.append("kitchenId", kitchenId);
      formData.append("ratingOverall", String(ratingOverall));
      if (subRatings.taste !== null) {
        formData.append("ratingTaste", String(subRatings.taste));
      }
      if (subRatings.hygiene !== null) {
        formData.append("ratingHygiene", String(subRatings.hygiene));
      }
      if (subRatings.portion !== null) {
        formData.append("ratingPortion", String(subRatings.portion));
      }
      if (subRatings.delivery !== null) {
        formData.append("ratingDelivery", String(subRatings.delivery));
      }
      if (trimmedDemoCode.length > 0) {
        formData.append("demoCode", trimmedDemoCode.toUpperCase());
      }
      formData.append("comment", trimmedComment);
      formData.append("mealPhoto", mealPhoto.file, mealPhoto.file.name);
      if (receiptFile) {
        formData.append("receipt", receiptFile.file, receiptFile.file.name);
      }

      const response = await fetch("/api/reviews", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        body: formData,
      });

      const payload = (await response.json()) as
        | { ok: true; data: SubmittedReviewResponse }
        | ApiErrorPayload;

      if (response.status === 401) {
        // Session expired mid-form: keep filled stars/comment/photo intact and re-verify WhatsApp cleanly.
        setUser(null);
        setAuthError(
          "Session expired — apnar review ar chobi save ache. Shudhu WhatsApp number verify kore Submit korun."
        );
        setStep("auth_form");
        return;
      }

      if (!response.ok || !payload.ok) {
        const errorCode = !payload.ok ? payload.error?.code : undefined;
        const errorMsg = !payload.ok ? payload.error?.message : undefined;
        const friendlyMessage = formatReviewApiError(response.status, errorCode, errorMsg);
        setFormError(friendlyMessage);
        if (response.status === 409 || errorCode === "DUPLICATE_PHOTO") {
          setMealPhotoError(friendlyMessage);
          mealTriggerRef.current?.focus();
        }
        return;
      }

      trackEvent("review_submitted", {
        kitchen_id: kitchenId,
        rating_overall: ratingOverall,
        has_photo: true,
        reward_eligible: payload.data.rewardEligible,
      });

      setSubmittedResult(payload.data);
      setStep("celebration");
      onSubmittedRef.current?.(payload.data);
    } catch {
      setFormError(
        "Network ektu slow lagche. Reload na kore abar Submit tap korun — apnar likha ar chobi save ache."
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const trimmedCommentLen = comment.trim().length;
  const commentReady = trimmedCommentLen >= MIN_COMMENT_LENGTH;

  // Derive active flow step cleanly during render to avoid synchronous setState inside effects.
  const effectiveStep: FlowStep = submittedResult
    ? "celebration"
    : user
      ? "review_form"
      : step;

  const content = (
    <AnimatePresence mode="wait">
      {effectiveStep === "checking_session" ? (
        <m.div
          key="review-checking-session"
          variants={STEP_TRANSITION_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="flex flex-col items-center justify-center rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas px-5 py-10 text-center"
        >
          <Loader2
            className="h-7 w-7 animate-spin text-emerald-brand"
            strokeWidth={2}
            aria-hidden="true"
          />
          <p className="mt-3 font-display text-base font-bold text-ink">
            Checking your HealthyKhai session…
          </p>
          <p className="mt-1 bangla-safe text-xs text-ink-secondary">
            Ek second — apnar review form ready hocche.
          </p>
        </m.div>
      ) : null}

      {effectiveStep === "auth_form" ? (
        <m.div
          key="review-auth-step"
          variants={STEP_TRANSITION_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="space-y-4"
        >
          {/* Compact 2-step indicator for guest visitors arriving from 36h WhatsApp knock */}
          <div className="flex items-center justify-between gap-2 rounded-[16px] border border-[rgba(15,118,110,0.2)] bg-mint-soft/75 px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Wallet
                className="h-4 w-4 shrink-0 text-emerald-brand"
                strokeWidth={2}
                aria-hidden="true"
              />
              <p className="bangla-safe text-xs font-semibold text-emerald-deep">
                Step 1 of 2: Verify WhatsApp so your{" "}
                <span className="tnum font-bold">+৳10</span> credit lands in your
                HealthyWallet.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAuthSubmit}
            noValidate
            data-testid="review-auth-form"
            className="space-y-3.5"
          >
            <div>
              <label
                htmlFor={authNameId}
                className="block text-sm font-semibold text-ink"
              >
                Your Name
              </label>
              <input
                id={authNameId}
                name="fullName"
                type="text"
                autoComplete="name"
                required
                data-testid="review-auth-name"
                value={authFullName}
                onChange={(event) => {
                  setAuthFullName(event.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="e.g., Nafisa Rahman…"
                className="mt-1.5 min-h-[44px] w-full rounded-[16px] border border-[rgba(17,24,21,0.14)] bg-surface px-4 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
              />
            </div>

            <div>
              <label
                htmlFor={authPhoneId}
                className="block text-sm font-semibold text-ink"
              >
                Bangladeshi WhatsApp Number
              </label>
              <input
                id={authPhoneId}
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                data-testid="review-auth-phone"
                value={authPhone}
                onChange={(event) => {
                  setAuthPhone(event.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="01712-345678 বা ০১৭১২৩৪৫৬৭৮…"
                className="tnum mt-1.5 min-h-[44px] w-full rounded-[16px] border border-[rgba(17,24,21,0.14)] bg-surface px-4 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
              />
              <p className="mt-1 bangla-safe text-xs text-ink-muted">
                Kono password lagbe na, spam korbo na. Order-er por review dilei{" "}
                <span className="tnum font-semibold text-emerald-deep">+৳10</span>{" "}
                wallet credit!
              </p>
            </div>

            {/* Hidden anti-bot honeypot field */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor={honeypotId}>Company Website</label>
              <input
                id={honeypotId}
                name="company_website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={authHoneypot}
                onChange={(event) => setAuthHoneypot(event.target.value)}
              />
            </div>

            {authError ? (
              <div
                role="alert"
                aria-live="polite"
                className="flex items-start gap-2 rounded-[16px] border border-[rgba(220,38,38,0.24)] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-danger"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span className="bangla-safe">{authError}</span>
              </div>
            ) : null}

            <m.button
              type="submit"
              disabled={submittingAuth}
              whileTap={{ scale: 0.985 }}
              transition={SPRING_SNAPPY}
              data-testid="review-auth-submit"
              style={{ backgroundImage: "var(--grad-vitality)" }}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 disabled:opacity-65 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {submittingAuth ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>Verifying WhatsApp…</span>
                </>
              ) : (
                <>
                  <MessageCircle
                    className="h-4 w-4 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>Verify &amp; Continue to Review</span>
                </>
              )}
            </m.button>
          </form>
        </m.div>
      ) : null}

      {effectiveStep === "pending_inbound" && inboundState ? (
        <m.div
          key="review-pending-inbound"
          variants={STEP_TRANSITION_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="space-y-4"
        >
          <div className="rounded-[20px] border border-[rgba(15,118,110,0.22)] bg-mint-soft/70 p-4">
            <p className="font-display text-sm font-bold text-emerald-deep">
              Send this 1-time code on WhatsApp
            </p>
            <p className="mt-1 bangla-safe text-xs text-ink-secondary">
              Nicher code-ta HealthyKhai WhatsApp-e pathan — verify hoye gelei
              review form khule jabe.
            </p>

            <div className="mt-3 flex items-center justify-between gap-2 rounded-[14px] border border-[rgba(15,118,110,0.2)] bg-surface px-3.5 py-2.5">
              <span
                translate="no"
                className="tnum font-display text-lg font-extrabold tracking-wider text-emerald-deep"
              >
                VERIFY {inboundState.nonce}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextSafe(`VERIFY ${inboundState.nonce}`);
                  if (ok) {
                    setCopiedNonce(true);
                    if (copyTimerRef.current !== null) {
                      window.clearTimeout(copyTimerRef.current);
                    }
                    copyTimerRef.current = window.setTimeout(() => {
                      setCopiedNonce(false);
                    }, 2200);
                  }
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full border border-[rgba(17,24,21,0.1)] bg-canvas px-3 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                {copiedNonce ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-brand"
                      aria-hidden="true"
                    />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {inboundState.expired ? (
            <div
              role="alert"
              className="rounded-[16px] border border-[rgba(220,38,38,0.24)] bg-[#FEF2F2] p-3.5 text-xs font-medium text-danger"
            >
              Verification code expired (5 min limit). Request a fresh code to continue.
            </div>
          ) : (
            <div className="space-y-2.5">
              {inboundState.waVerifyUrl ? (
                <a
                  href={inboundState.waVerifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ backgroundImage: "var(--grad-vitality)" }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <MessageCircle className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Open WhatsApp to Verify</span>
                </a>
              ) : (
                <p className="bangla-safe rounded-[14px] border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2.5 text-xs text-ink-secondary">
                  Send{" "}
                  <strong translate="no" className="tnum text-ink">
                    VERIFY {inboundState.nonce}
                  </strong>{" "}
                  to{" "}
                  <span translate="no" className="tnum font-semibold text-ink">
                    {inboundState.officialWhatsappNumber}
                  </span>{" "}
                  from your WhatsApp number.
                </p>
              )}

              <button
                type="button"
                disabled={checkingInbound}
                onClick={() =>
                  void pollInboundStatus(
                    inboundState.verificationId,
                    activeRequestIdRef.current
                  )
                }
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[rgba(15,118,110,0.24)] bg-surface px-4 py-2 text-xs font-semibold text-emerald-deep transition-colors duration-150 hover:bg-mint-soft touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                {checkingInbound ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>I&apos;ve Sent It — Check Verification</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setInboundState(null);
              setStep("auth_form");
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-4 py-2 text-xs font-semibold text-ink-secondary transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            Change WhatsApp Number
          </button>
        </m.div>
      ) : null}

      {effectiveStep === "review_form" ? (
        <m.form
          key="review-main-form"
          variants={STEP_TRANSITION_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          onSubmit={handleReviewSubmit}
          noValidate
          data-testid="review-form"
          className="space-y-5"
        >
          {/* Verified Reviewer Pill */}
          {user ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[rgba(15,118,110,0.2)] bg-mint-soft/75 px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-deep">
                <BadgeCheck
                  className="h-4 w-4 shrink-0 text-emerald-brand"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>
                  Verified as{" "}
                  <strong className="font-bold">
                    {user.display_name || "HealthyKhai Member"}
                  </strong>
                </span>
              </span>
              <span className="tnum rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold text-emerald-deep border border-[rgba(15,118,110,0.18)]">
                +৳10 Pending on Submit
              </span>
            </div>
          ) : null}

          {/* Overall Star Rating (Required) */}
          <div className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
            <StarRatingRow
              id={overallLabelId}
              label={`Overall Rating for ${kitchenName}`}
              hint="Tap 1–5 stars for your honest meal experience."
              value={ratingOverall}
              required
              size="lg"
              testIdPrefix="review-overall-star"
              onChange={(next) => {
                if (next !== null) setRatingOverall(next);
              }}
            />

            {/* Optional Sub-Ratings Grid (Taste, Hygiene, Portion, Delivery) */}
            <div className="mt-5 border-t border-[rgba(17,24,21,0.08)] pt-4">
              <p className="text-xs font-bold text-ink-secondary">
                Quick Sub-Ratings (Optional — tap active star again to clear)
              </p>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {SUB_RATING_FIELDS.map((field) => (
                  <StarRatingRow
                    key={field.key}
                    id={`${overallLabelId}-${field.key}`}
                    label={field.label}
                    hint={field.hint}
                    value={subRatings[field.key]}
                    testIdPrefix={`review-${field.key}-star`}
                    onChange={(next) =>
                      setSubRatings((prev) => ({ ...prev, [field.key]: next }))
                    }
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Demo Code (Pre-filled from ?code= on 36h WhatsApp knock, editable) */}
          <div>
            <label
              htmlFor={demoCodeId}
              className="flex items-center justify-between gap-2 text-sm font-semibold text-ink"
            >
              <span>Demo Code (Optional)</span>
              <span className="text-xs font-medium text-ink-muted">
                From your WhatsApp unlock
              </span>
            </label>
            <input
              id={demoCodeId}
              ref={demoCodeInputRef}
              name="demoCode"
              type="text"
              autoComplete="off"
              spellCheck={false}
              translate="no"
              maxLength={32}
              data-testid="review-demo-code"
              value={demoCode}
              onChange={(event) => {
                setDemoCode(event.target.value);
                if (demoCodeError) setDemoCodeError(null);
              }}
              placeholder="e.g., HK-MIR42…"
              className="tnum mt-1.5 min-h-[44px] w-full rounded-[16px] border border-[rgba(17,24,21,0.14)] bg-surface px-4 py-2.5 text-base font-semibold uppercase tracking-wide text-ink placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
            />
            {demoCodeError ? (
              <p
                role="alert"
                className="mt-1.5 bangla-safe text-xs font-medium text-danger"
              >
                {demoCodeError}
              </p>
            ) : null}
          </div>

          {/* Honest Written Review (>= 20 chars with live .tnum counter) */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={commentId}
                className="text-sm font-semibold text-ink"
              >
                Your Honest Meal Review{" "}
                <span className="text-[#9A3412]">*</span>
              </label>
              <span
                data-testid="review-char-count"
                aria-live="polite"
                className={`tnum inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  commentReady
                    ? "bg-mint-soft text-emerald-deep"
                    : "bg-subtle text-ink-secondary"
                }`}
              >
                {commentReady ? (
                  <Check className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                ) : null}
                <span>
                  {trimmedCommentLen}/{MIN_COMMENT_LENGTH} min
                </span>
              </span>
            </div>

            <textarea
              id={commentId}
              ref={commentTextareaRef}
              name="comment"
              rows={4}
              maxLength={MAX_COMMENT_LENGTH}
              required
              data-testid="review-comment"
              value={comment}
              onChange={(event) => {
                setComment(event.target.value);
                if (commentError) setCommentError(null);
                if (formError) setFormError(null);
              }}
              placeholder="Khabar-er tel kemon chilo? Portion, hygiene, ar delivery time niye apnar honest experience likhun…"
              className="bangla-safe mt-1.5 w-full rounded-[18px] border border-[rgba(17,24,21,0.14)] bg-surface px-4 py-3 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
            />

            {commentError ? (
              <p
                role="alert"
                data-testid="review-comment-error"
                className="mt-1.5 bangla-safe text-xs font-medium text-danger"
              >
                {commentError}
              </p>
            ) : (
              <p className="mt-1 bangla-safe text-xs text-ink-muted">
                Specific detail (oil level, protein portion, packaging) Dhaka-r
                onno buyer-der help korbe.
              </p>
            )}
          </div>

          {/* Meal Photo Upload (Required, client-compressed <= 600KB + EXIF stripped) */}
          <div className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={mealPhotoInputId}
                  className="flex items-center gap-1.5 font-display text-sm font-bold text-ink"
                >
                  <Camera
                    className="h-4 w-4 text-emerald-brand"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>Meal Photo</span>
                  <span className="rounded-full bg-apricot-soft px-2 py-0.5 text-[11px] font-bold text-[#9A3412]">
                    Required
                  </span>
                </label>
                <p className="mt-0.5 bangla-safe text-xs text-ink-secondary">
                  Apnar meal box-er real chobi din. Auto-compressed to &le;600 KB
                  for 4G with GPS EXIF stripped.
                </p>
              </div>
            </div>

            <input
              id={mealPhotoInputId}
              ref={mealInputRef}
              type="file"
              name="mealPhoto"
              accept="image/jpeg,image/png,image/webp"
              data-testid="review-meal-photo-input"
              onChange={handleMealPhotoChange}
              className="sr-only"
            />

            {compressingMeal ? (
              <div className="mt-3 flex items-center gap-3 rounded-[16px] border border-[rgba(15,118,110,0.2)] bg-surface px-4 py-4">
                <Loader2
                  className="h-5 w-5 shrink-0 animate-spin text-emerald-brand"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">
                    Compressing meal photo for 4G…
                  </p>
                  <p className="text-xs text-ink-muted">
                    Stripping camera GPS EXIF &amp; resizing safely.
                  </p>
                </div>
              </div>
            ) : mealPhoto ? (
              <div className="mt-3 flex flex-col gap-3 rounded-[16px] border border-[rgba(15,118,110,0.22)] bg-surface p-3 sm:flex-row sm:items-center">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[12px] border border-[rgba(17,24,21,0.08)] bg-[#EFECE6] sm:w-36 sm:shrink-0">
                  {/* Local blob: preview URLs generated by URL.createObjectURL cannot use next/image optimization. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mealPhoto.previewUrl}
                    alt={`Uploaded meal photo preview for ${kitchenName}`}
                    width={mealPhoto.width}
                    height={mealPhoto.height}
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      data-testid="review-meal-photo-size"
                      className="tnum inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-bold text-emerald-deep"
                    >
                      <Check
                        className="h-3.5 w-3.5 text-emerald-brand"
                        aria-hidden="true"
                      />
                      <span>{formatFileSizeKb(mealPhoto.compressedBytes)}</span>
                    </span>
                    <span className="rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                      {mealPhoto.mimeType === "image/webp" ? "WebP" : "JPEG"} · EXIF
                      Stripped
                    </span>
                  </div>

                  <p className="tnum text-xs text-ink-muted">
                    {mealPhoto.width}×{mealPhoto.height}px · Original{" "}
                    {formatFileSizeKb(mealPhoto.originalBytes)}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <button
                      ref={mealTriggerRef}
                      type="button"
                      onClick={() => mealInputRef.current?.click()}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Change Photo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => replaceMealPhotoPreview(null)}
                      aria-label="Remove meal photo"
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[rgba(220,38,38,0.2)] bg-[#FEF2F2] px-3.5 py-2 text-xs font-semibold text-danger transition-colors duration-150 hover:bg-[#FEE2E2] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                ref={mealTriggerRef}
                type="button"
                onClick={() => mealInputRef.current?.click()}
                data-testid="review-meal-photo-trigger"
                className="mt-3 flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-[16px] border border-dashed border-[rgba(15,118,110,0.38)] bg-surface px-4 py-4 text-sm font-bold text-emerald-deep transition-colors duration-150 hover:border-emerald-brand hover:bg-mint-soft/50 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                <Camera className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>Add Meal Photo (JPG, PNG, WebP)</span>
              </button>
            )}

            {mealPhotoError ? (
              <p
                role="alert"
                data-testid="review-meal-photo-error"
                className="mt-2 bangla-safe text-xs font-medium text-danger"
              >
                {mealPhotoError}
              </p>
            ) : null}
          </div>

          {/* Receipt / Delivery Proof Upload (Optional, Private bucket) */}
          <div className="rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-canvas p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={receiptInputId}
                  className="flex items-center gap-1.5 font-display text-sm font-bold text-ink"
                >
                  <Receipt
                    className="h-4 w-4 text-emerald-brand"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>bKash / Order Receipt Proof</span>
                  <span className="text-xs font-medium text-ink-muted">
                    Optional
                  </span>
                </label>
                <p className="mt-0.5 bangla-safe text-xs text-ink-secondary">
                  Faster admin approval — JPG, PNG, WebP, or PDF (&le;3 MB).
                </p>
              </div>
            </div>

            <input
              id={receiptInputId}
              ref={receiptInputRef}
              type="file"
              name="receipt"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              data-testid="review-receipt-input"
              onChange={handleReceiptChange}
              className="sr-only"
            />

            {processingReceipt ? (
              <div className="mt-3 flex items-center gap-2.5 rounded-[14px] border border-[rgba(17,24,21,0.08)] bg-surface px-3.5 py-3 text-xs font-semibold text-ink">
                <Loader2
                  className="h-4 w-4 animate-spin text-emerald-brand"
                  aria-hidden="true"
                />
                <span>Preparing private receipt…</span>
              </div>
            ) : receiptFile ? (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(15,118,110,0.2)] bg-surface p-3">
                <div className="flex min-w-0 items-center gap-3">
                  {receiptFile.previewUrl ? (
                    // Local blob: preview URLs cannot use next/image optimization.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={receiptFile.previewUrl}
                      alt="Private receipt proof preview"
                      width={48}
                      height={48}
                      className="h-12 w-12 shrink-0 rounded-[10px] border border-[rgba(17,24,21,0.08)] object-cover"
                    />
                  ) : (
                    <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] bg-mint-soft text-emerald-brand">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </span>
                  )}

                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink">
                      {receiptFile.label}
                    </p>
                    <p className="tnum text-[11px] font-medium text-ink-muted">
                      {formatFileSizeKb(receiptFile.sizeBytes)} · Private upload
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => replaceReceiptPreview(null)}
                  aria-label="Remove receipt proof"
                  className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[rgba(220,38,38,0.2)] bg-[#FEF2F2] text-danger transition-colors duration-150 hover:bg-[#FEE2E2] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => receiptInputRef.current?.click()}
                data-testid="review-receipt-trigger"
                className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[14px] border border-[rgba(17,24,21,0.14)] bg-surface px-4 py-2.5 text-xs font-semibold text-ink-secondary transition-colors duration-150 hover:border-emerald-brand hover:text-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Attach Receipt Screenshot or PDF (Optional)</span>
              </button>
            )}

            {/* Explicit privacy reassurance for private-uploads bucket (AGENTS.md §4.5) */}
            <div className="mt-3 flex items-start gap-2 rounded-[12px] border border-[rgba(15,118,110,0.16)] bg-mint-soft/55 px-3 py-2 text-[11px] font-medium text-emerald-deep">
              <Lock
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-brand"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="bangla-safe">
                Only HealthyKhai admins view receipts via 60s private links —
                never shown publicly.
              </span>
            </div>

            {receiptError ? (
              <p
                role="alert"
                className="mt-2 bangla-safe text-xs font-medium text-danger"
              >
                {receiptError}
              </p>
            ) : null}
          </div>

          {/* Form-level server error banner */}
          {formError ? (
            <div
              role="alert"
              aria-live="polite"
              data-testid="review-form-error"
              className="flex items-start gap-2.5 rounded-[16px] border border-[rgba(220,38,38,0.24)] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-danger"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="bangla-safe">{formError}</span>
            </div>
          ) : null}

          {/* Submit CTA */}
          <m.button
            type="submit"
            disabled={submittingReview || compressingMeal || processingReceipt}
            whileTap={{ scale: 0.985 }}
            transition={SPRING_SNAPPY}
            data-testid="review-submit-btn"
            style={{ backgroundImage: "var(--grad-vitality)" }}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 disabled:opacity-65 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {submittingReview ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Submitting Verified Review…</span>
              </>
            ) : (
              <>
                <ShieldCheck
                  className="h-4 w-4 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span className="tnum">Submit Verified Review (+৳10)</span>
              </>
            )}
          </m.button>
        </m.form>
      ) : null}

      {effectiveStep === "celebration" && submittedResult ? (
        <m.div
          key="review-celebration"
          variants={STEP_TRANSITION_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          data-testid="review-celebration-card"
          className="space-y-5 py-2 text-center sm:py-4"
        >
          <m.div
            variants={CELEBRATION_BADGE_VARIANTS}
            initial="hidden"
            animate="visible"
            className={`mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full border ${
              submittedResult.rewardEligible
                ? "border-[rgba(16,185,129,0.34)] bg-mint-soft text-emerald-brand"
                : "border-[rgba(234,88,12,0.24)] bg-apricot-soft text-terracotta"
            }`}
          >
            {submittedResult.rewardEligible ? (
              <Wallet className="h-8 w-8" strokeWidth={1.85} aria-hidden="true" />
            ) : (
              <CheckCircle2
                className="h-8 w-8"
                strokeWidth={1.85}
                aria-hidden="true"
              />
            )}
          </m.div>

          <div className="space-y-2">
            {submittedResult.rewardEligible ? (
              <>
                <p className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-bold text-emerald-deep">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                  <span>Verified Review Received</span>
                </p>

                <h3
                  data-testid="review-reward-headline"
                  className="tnum text-ojon-gradient font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl"
                >
                  +৳{submittedResult.creditAddedBdt} Added (Pending)
                </h3>

                <p className="mx-auto max-w-md bangla-safe text-sm text-ink-secondary">
                  {submittedResult.message}
                </p>

                <p className="mx-auto max-w-md bangla-safe text-xs text-ink-muted">
                  Admin apnar meal photo verify korlei pending{" "}
                  <span className="tnum font-semibold text-emerald-deep">
                    +৳{submittedResult.creditAddedBdt}
                  </span>{" "}
                  available balance-e jog hobe.
                </p>
              </>
            ) : (
              <>
                <p className="inline-flex items-center gap-1.5 rounded-full bg-apricot-soft px-3 py-1 text-xs font-bold text-[#9A3412]">
                  <BadgeCheck className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
                  <span>Community Review Received</span>
                </p>

                <h3
                  data-testid="review-reward-headline"
                  className="font-display text-2xl font-extrabold tracking-tight text-ink text-balance"
                >
                  Review Published · Weekly reward cap reached
                </h3>

                <p className="mx-auto max-w-md bangla-safe text-sm text-ink-secondary">
                  {submittedResult.message}
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            {/* Disable eager prefetch on /wallet so pre-T-13 builds never log speculative 404 console errors. */}
            <Link
              href="/wallet"
              prefetch={false}
              style={{ backgroundImage: "var(--grad-vitality)" }}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              <Wallet className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>View HealthyWallet</span>
            </Link>

            {mode === "modal" ? (
              <button
                type="button"
                onClick={handleCloseModal}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full border border-[rgba(17,24,21,0.14)] bg-surface px-5 py-3 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                Back to {kitchenName}
              </button>
            ) : (
              <Link
                href={`/kitchen/${kitchenSlug}`}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full border border-[rgba(17,24,21,0.14)] bg-surface px-5 py-3 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                Back to {kitchenName}
              </Link>
            )}
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );

  if (mode === "modal") {
    const modalTitle =
      effectiveStep === "celebration"
        ? "Thank You for Reviewing"
        : `Review ${kitchenName}`;
    const modalDescription =
      effectiveStep === "celebration"
        ? "Apnar honest meal photo Dhaka-r buyers-der help korbe."
        : "Upload your meal photo & honest review to earn +৳10 HealthyWallet credit.";

    return (
      <GlassSheet
        isOpen={isOpen}
        onClose={handleCloseModal}
        title={modalTitle}
        description={modalDescription}
        maxWidthClassName="max-w-xl"
      >
        {content}
      </GlassSheet>
    );
  }

  return <div>{content}</div>;
}
