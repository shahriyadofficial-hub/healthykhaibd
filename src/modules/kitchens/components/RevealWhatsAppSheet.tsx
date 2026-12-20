/**
 * Reusable glassmorphic WhatsApp-Gated Contact Reveal bottom sheet for both kitchens (T-10)
 * and fitness coaches (T-18). Handles session check, dual-mode WhatsApp verification
 * (`instant_soft_verify` & `whatsapp_inbound`), contact unlock via `POST /api/kitchens/[id]/reveal`,
 * and Facebook/Instagram Android WebView clipboard fallbacks.
 * Implements docs/01-BRANDING-DESIGN.md (§5.2, §6), docs/02-PRD.md (Story 3.1, §3–§4), and AGENTS.md (§3, §4.1).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { GlassSheet } from "@/components/GlassSheet";
import { identifyAnonymousUser, trackEvent } from "@/lib/analytics";
import { parseBdPhone } from "@/lib/bd-phone";
import { EASE_OUT_APPLE, SPRING_SNAPPY } from "@/lib/motion";
import type { PublicUserDTO } from "@/lib/supabase/types";
import type { RevealTargetType } from "@/modules/kitchens/schemas";

/**
 * Client-side shape matching the JSON `data` object returned by `POST /api/kitchens/[id]/reveal`.
 */
export interface RevealedContactPayload {
  readonly leadRevealId: string;
  readonly targetType: RevealTargetType;
  readonly targetId: string;
  readonly targetName: string;
  readonly demoCode: string;
  readonly whatsappNumber: string;
  readonly displayPhone: string;
  readonly waUrl: string | null;
  readonly prefillMessage: string;
  readonly fbPageUrl: string | null;
  readonly instagramUrl: string | null;
  readonly orderInstructions: string;
  readonly revealedAt: string;
}

export interface RevealWhatsAppSheetProps {
  /** Controls whether the reveal sheet is open. */
  isOpen: boolean;
  /** Called when the user dismisses the sheet. */
  onClose: () => void;
  /** Target kitchen or coach UUID (`POST /api/kitchens/[id]/reveal`). */
  targetId: string;
  /** Polymorphic target type (`"kitchen"` for T-10, `"coach"` for T-18). */
  targetType?: RevealTargetType;
  /** Public kitchen or coach name displayed in sheet header & cards. */
  targetName: string;
  /** Dhaka neighborhood slug for lead attribution & analytics. */
  areaSlug?: string;
  /** Optional selected meal package or coaching plan interest. */
  packageInterest?: string | null;
  /** Optional demo offer badge copy (e.g. `First Demo: ৳135 · Save ৳20`). */
  demoOfferText?: string | null;
  /** Optional highlighted BDT price anchor shown on the locked preview card. */
  highlightPriceBdt?: number | null;
  /** Optional callback fired once the contact unlocks cleanly. */
  onRevealed?: (data: RevealedContactPayload) => void;
}

type SheetStep =
  | "checking_session"
  | "auth_form"
  | "pending_inbound"
  | "unlocking"
  | "unlocked"
  | "error";

interface PendingInboundState {
  readonly verificationId: string;
  readonly nonce: string;
  readonly waVerifyUrl: string | null;
  readonly officialWhatsappNumber: string;
  readonly expiresAt: string | null;
  readonly expired: boolean;
}

interface ApiErrorPayload {
  readonly ok: false;
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
  };
}

// Strictly masked placeholder using letters (`XX`) so no real or seeded phone digits ever appear before reveal.
const MASKED_PHONE_PREVIEW = "+880 17XX-XXXXXX";
const INBOUND_POLL_INTERVAL_MS = 2500;

const STEP_TRANSITION_VARIANTS = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.14, ease: EASE_OUT_APPLE },
  },
};

/**
 * Copies text reliably on Dhaka mobile devices, falling back from `navigator.clipboard`
 * to a hidden `<textarea>` + `document.execCommand("copy")` for restricted Facebook/Instagram
 * Android in-app WebViews where the async Clipboard API is unavailable.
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

function isSafeExternalHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return url.startsWith("https://") || url.startsWith("http://");
}

function readUtmSourceFromLocation(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = new URLSearchParams(window.location.search).get("utm_source");
  const trimmed = raw?.trim();
  return trimmed ? trimmed.slice(0, 80) : undefined;
}

/**
 * WhatsApp-gated reveal sheet managing guest verification (`instant_soft_verify` or
 * `whatsapp_inbound` polling) and morphing into the Unlocked Contact + Demo Code state.
 */
export function RevealWhatsAppSheet({
  isOpen,
  onClose,
  targetId,
  targetType = "kitchen",
  targetName,
  areaSlug = "dhaka",
  packageInterest = null,
  demoOfferText = null,
  highlightPriceBdt = null,
  onRevealed,
}: RevealWhatsAppSheetProps) {
  const nameInputId = useId();
  const phoneInputId = useId();
  const honeypotInputId = useId();

  const [step, setStep] = useState<SheetStep>("checking_session");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [inboundState, setInboundState] = useState<PendingInboundState | null>(null);
  const [checkingInbound, setCheckingInbound] = useState(false);

  const [revealed, setRevealed] = useState<RevealedContactPayload | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<"phone" | "message" | "code" | "nonce" | null>(
    null
  );

  const copyTimerRef = useRef<number | null>(null);
  const activeRequestIdRef = useRef(0);
  const onRevealedRef = useRef(onRevealed);

  useEffect(() => {
    onRevealedRef.current = onRevealed;
  }, [onRevealed]);

  // Clear copy feedback timers cleanly on unmount.
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const flashCopied = useCallback(
    (key: "phone" | "message" | "code" | "nonce") => {
      setCopiedKey(key);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2200);
    },
    []
  );

  const performReveal = useCallback(
    async (requestId: number, authenticatedUser?: PublicUserDTO | null) => {
      setStep("unlocking");
      setRevealError(null);

      if (authenticatedUser?.id) {
        identifyAnonymousUser(authenticatedUser.id);
      }

      const utmSource = readUtmSourceFromLocation();

      try {
        const response = await fetch(`/api/kitchens/${encodeURIComponent(targetId)}/reveal`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({
            targetType,
            areaSlug,
            packageInterest: packageInterest ?? undefined,
            utmSource,
          }),
        });

        if (activeRequestIdRef.current !== requestId) {
          return;
        }

        const payload = (await response.json()) as
          | { ok: true; data: RevealedContactPayload }
          | ApiErrorPayload;

        if (response.status === 401) {
          // Session expired or cleared — gracefully return to Step 1 verification form.
          setStep("auth_form");
          setFormError("Please verify your WhatsApp number to unlock this contact.");
          return;
        }

        if (!response.ok || !payload.ok) {
          const message =
            !payload.ok && payload.error?.message
              ? payload.error.message
              : "Could not unlock this contact right now. Please try again.";
          setRevealError(message);
          setStep("error");
          return;
        }

        setRevealed(payload.data);
        setStep("unlocked");
        onRevealedRef.current?.(payload.data);

        trackEvent("whatsapp_reveal_completed", {
          kitchen_id: targetId,
          target_type: targetType,
          area_slug: areaSlug,
          demo_code: payload.data.demoCode,
          utm_source: utmSource ?? null,
          kitchen_name: payload.data.targetName,
        });
      } catch {
        if (activeRequestIdRef.current !== requestId) {
          return;
        }
        setRevealError("Network issue on your connection. Please tap Try Again.");
        setStep("error");
      }
    },
    [areaSlug, packageInterest, targetId, targetType]
  );

  const handleClose = useCallback(() => {
    setFormError(null);
    setRevealError(null);
    setInboundState(null);
    setCopiedKey(null);
    setStep("checking_session");
    onClose();
  }, [onClose]);

  const isAlreadyUnlockedForTarget =
    revealed !== null &&
    revealed.targetId === targetId &&
    revealed.targetType === targetType;

  // When the sheet opens, inspect `/api/auth/me`: returning verified users unlock in 1 tap.
  useEffect(() => {
    if (!isOpen || isAlreadyUnlockedForTarget) return;

    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;

    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (cancelled || activeRequestIdRef.current !== requestId) {
          return;
        }

        if (res.ok) {
          const json = (await res.json()) as {
            ok?: boolean;
            data?: { user: PublicUserDTO | null };
          };
          const existingUser = json.data?.user ?? null;

          if (existingUser) {
            await performReveal(requestId, existingUser);
            return;
          }
        }

        setFormError(null);
        setRevealError(null);
        setStep("auth_form");
      } catch {
        if (!cancelled && activeRequestIdRef.current === requestId) {
          setFormError(null);
          setRevealError(null);
          setStep("auth_form");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAlreadyUnlockedForTarget, isOpen, performReveal]);

  // Poll `/api/auth/whatsapp/status` when operating in `whatsapp_inbound` mode.
  const pollInboundStatus = useCallback(
    async (verificationId: string, requestId: number) => {
      setCheckingInbound(true);
      try {
        const res = await fetch(
          `/api/auth/whatsapp/status?verificationId=${encodeURIComponent(verificationId)}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          }
        );

        if (activeRequestIdRef.current !== requestId || !res.ok) {
          return;
        }

        const json = (await res.json()) as {
          ok: boolean;
          data?: {
            status: "pending" | "verified" | "expired";
            verified: boolean;
            user: PublicUserDTO | null;
          };
        };

        if (!json.ok || !json.data) return;

        if (json.data.verified) {
          await performReveal(requestId, json.data.user);
          return;
        }

        if (json.data.status === "expired") {
          setInboundState((prev) => (prev ? { ...prev, expired: true } : prev));
        }
      } catch {
        // Silent retry on next poll tick for flaky Dhaka 4G connections.
      } finally {
        if (activeRequestIdRef.current === requestId) {
          setCheckingInbound(false);
        }
      }
    },
    [performReveal]
  );

  useEffect(() => {
    if (!isOpen || step !== "pending_inbound" || !inboundState || inboundState.expired) {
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
  }, [inboundState, isOpen, pollInboundStatus, step]);

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setFormError("Apnar naam likhun (minimum 2 characters).");
      return;
    }

    const parsedPhone = parseBdPhone(phone);
    if (!parsedPhone.ok) {
      setFormError(parsedPhone.message);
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
          company_website: honeypot,
        }),
      });

      if (activeRequestIdRef.current !== requestId) {
        return;
      }

      const payload = (await response.json()) as
        | {
            ok: true;
            data: {
              mode: "whatsapp_inbound" | "instant_soft_verify";
              verified: boolean;
              verificationId: string | null;
              nonce: string | null;
              expiresAt: string | null;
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
        setFormError(message);
        return;
      }

      if (payload.data.ignored) {
        setFormError("Unable to verify this request. Please refresh and try again.");
        return;
      }

      if (payload.data.verified) {
        await performReveal(requestId, payload.data.user);
        return;
      }

      if (payload.data.verificationId && payload.data.nonce) {
        setInboundState({
          verificationId: payload.data.verificationId,
          nonce: payload.data.nonce,
          waVerifyUrl: payload.data.waVerifyUrl,
          officialWhatsappNumber: payload.data.officialWhatsappNumber,
          expiresAt: payload.data.expiresAt,
          expired: false,
        });
        setStep("pending_inbound");
        return;
      }

      setFormError("Verification response incomplete. Please try again.");
    } catch {
      if (activeRequestIdRef.current === requestId) {
        setFormError("Connection issue detected. Please check internet and retry.");
      }
    } finally {
      if (activeRequestIdRef.current === requestId) {
        setSubmittingAuth(false);
      }
    }
  };

  const handleCopyPhone = async () => {
    if (!revealed) return;
    const copied = await copyTextSafe(revealed.whatsappNumber);
    if (copied) {
      flashCopied("phone");
      trackEvent("whatsapp_deeplink_clicked", {
        kitchen_id: targetId,
        action_type: "copy_num",
      });
    }
  };

  const handleCopyDemoMessage = async () => {
    if (!revealed) return;
    const copied = await copyTextSafe(revealed.prefillMessage);
    if (copied) {
      flashCopied("message");
      trackEvent("whatsapp_deeplink_clicked", {
        kitchen_id: targetId,
        action_type: "copy_num",
      });
    }
  };

  const handleCopyDemoCode = async () => {
    if (!revealed) return;
    const copied = await copyTextSafe(revealed.demoCode);
    if (copied) {
      flashCopied("code");
    }
  };

  const handleOpenWhatsAppClick = () => {
    trackEvent("whatsapp_deeplink_clicked", {
      kitchen_id: targetId,
      action_type: "wa_link",
    });
  };

  const effectiveStep: SheetStep = isAlreadyUnlockedForTarget ? "unlocked" : step;
  const isCoach = targetType === "coach";
  const sheetTitle =
    effectiveStep === "unlocked"
      ? `${targetName} Unlocked`
      : isCoach
        ? `Connect with ${targetName}`
        : `Order from ${targetName}`;

  const sheetDescription =
    effectiveStep === "unlocked"
      ? isCoach
        ? "Direct WhatsApp connect ready. Referral code-ta message-e add kore pathan."
        : "Direct kitchen WhatsApp ready! Demo Code diye order korun, zero commission."
      : "WhatsApp number verify kore 1-tap e direct contact unlock korun.";

  return (
    <GlassSheet
      isOpen={isOpen}
      onClose={handleClose}
      title={sheetTitle}
      description={sheetDescription}
    >
      <AnimatePresence mode="wait">
        {effectiveStep === "checking_session" || effectiveStep === "unlocking" ? (
          <m.div
            key="loading-step"
            variants={STEP_TRANSITION_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="space-y-4 py-4"
          >
            <div
              role="status"
              aria-live="polite"
              aria-label={
                effectiveStep === "unlocking"
                  ? "Unlocking WhatsApp contact"
                  : "Checking session"
              }
              className="space-y-3.5 rounded-[20px] border border-hairline bg-canvas p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="h-3.5 w-28 animate-pulse rounded-full bg-subtle" />
                <div className="h-5 w-16 animate-pulse rounded-full bg-mint-soft/80" />
              </div>
              <div className="h-7 w-48 animate-pulse rounded-xl bg-subtle" />
              <div className="space-y-2 pt-1">
                <div className="h-11 w-full animate-pulse rounded-full bg-subtle" />
                <div className="h-10 w-full animate-pulse rounded-full bg-subtle/70" />
              </div>
              <p className="text-center text-xs font-medium text-ink-secondary">
                {effectiveStep === "unlocking"
                  ? "Preparing direct contact & Demo Code…"
                  : "Checking your session…"}
              </p>
            </div>
          </m.div>
        ) : null}

        {effectiveStep === "auth_form" ? (
          <m.div
            key="auth-form-step"
            variants={STEP_TRANSITION_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="space-y-4"
          >
            {/* Locked Target Preview (ZERO real phone numbers present) */}
            <div className="rounded-[20px] border border-hairline bg-canvas p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <Lock
                    className="h-3.5 w-3.5 text-emerald-brand"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>{isCoach ? "Coach WhatsApp" : "Kitchen WhatsApp"}</span>
                </span>

                {highlightPriceBdt !== null ? (
                  <span className="tnum rounded-full border border-[rgba(234,88,12,0.2)] bg-apricot-soft px-2.5 py-0.5 text-xs font-bold text-terracotta-ink">
                    ৳{highlightPriceBdt}
                  </span>
                ) : null}
              </div>

              <p
                aria-label="Masked WhatsApp number until verified"
                className="tnum mt-1.5 font-display text-lg font-bold tracking-wide text-ink"
              >
                {MASKED_PHONE_PREVIEW}
              </p>

              {packageInterest ? (
                <p className="mt-1 text-xs font-medium text-emerald-deep">
                  Selected: {packageInterest}
                </p>
              ) : demoOfferText ? (
                <p className="mt-1 text-xs font-medium text-terracotta-ink">
                  {demoOfferText}
                </p>
              ) : null}
            </div>

            {/* Step 1 Verification Form (supports ASCII & Bengali digits ০-৯ + hidden honeypot) */}
            <form onSubmit={handleAuthSubmit} noValidate className="space-y-3.5">
              <div>
                <label
                  htmlFor={nameInputId}
                  className="block text-sm font-semibold text-ink"
                >
                  Your Name
                </label>
                <input
                  id={nameInputId}
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g., Tanvir Ahmed"
                  className="mt-1.5 min-h-[44px] w-full rounded-[16px] border border-hairline bg-surface px-4 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                />
              </div>

              <div>
                <label
                  htmlFor={phoneInputId}
                  className="block text-sm font-semibold text-ink"
                >
                  Bangladeshi WhatsApp Number
                </label>
                <input
                  id={phoneInputId}
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="01712-345678 বা ০১৭১২৩৪৫৬৭৮"
                  className="tnum mt-1.5 min-h-[44px] w-full rounded-[16px] border border-hairline bg-surface px-4 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                />
                <p className="mt-1 bangla-safe text-xs text-ink-muted">
                  01X, +8801X, ba Bangla digits (০১...) shob format-e kaj korbe.
                </p>
              </div>

              {/* Hidden anti-bot honeypot field — never visible or focusable to real visitors */}
              <div className="hidden" aria-hidden="true">
                <input
                  id={honeypotInputId}
                  name="company_website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(event) => setHoneypot(event.target.value)}
                />
              </div>

              {formError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[16px] border border-[rgba(220,38,38,0.24)] bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="bangla-safe">{formError}</span>
                </div>
              ) : null}

              <DisclaimerBanner variant="compact" />

              <m.button
                type="submit"
                disabled={submittingAuth}
                whileTap={{ scale: 0.985 }}
                transition={SPRING_SNAPPY}
                data-testid="reveal-auth-submit"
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
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <MessageCircle
                      className="h-4 w-4 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>Verify &amp; Unlock WhatsApp</span>
                  </>
                )}
              </m.button>
            </form>
          </m.div>
        ) : null}

        {effectiveStep === "pending_inbound" && inboundState ? (
          <m.div
            key="pending-inbound-step"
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
                Nicher code-ta HealthyKhai WhatsApp-e pathan, 5 second-er moddhe
                auto-unlock hoye jabe.
              </p>

              <div className="mt-3 flex items-center justify-between gap-2 rounded-[14px] border border-[rgba(15,118,110,0.2)] bg-surface px-3.5 py-2.5">
                <span className="tnum font-display text-lg font-extrabold tracking-wider text-emerald-deep">
                  VERIFY {inboundState.nonce}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextSafe(`VERIFY ${inboundState.nonce}`);
                    if (ok) flashCopied("nonce");
                  }}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full border border-hairline bg-canvas px-3 text-xs font-semibold text-ink hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  {copiedKey === "nonce" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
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
                className="rounded-[16px] border border-[rgba(220,38,38,0.24)] bg-danger-soft p-3.5 text-xs font-medium text-danger"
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
                  <p className="bangla-safe rounded-[14px] border border-hairline bg-canvas px-3.5 py-2.5 text-xs text-ink-secondary">
                    Send <strong className="tnum text-ink">VERIFY {inboundState.nonce}</strong> to{" "}
                    <span className="tnum font-semibold text-ink">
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
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[rgba(15,118,110,0.24)] bg-surface px-4 py-2 text-xs font-semibold text-emerald-deep hover:bg-mint-soft touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  {checkingInbound ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>I&apos;ve Sent It, Check Verification</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setInboundState(null);
                setStep("auth_form");
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-hairline bg-canvas px-4 py-2 text-xs font-semibold text-ink-secondary hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              Change WhatsApp Number
            </button>
          </m.div>
        ) : null}

        {effectiveStep === "unlocked" && revealed ? (
          <m.div
            key="unlocked-step"
            variants={STEP_TRANSITION_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            data-testid="reveal-unlocked-state"
            className="space-y-3"
          >
            {/* Subtle Emerald Confirmation Pill */}
            <div className="flex items-center gap-2.5 rounded-[16px] border border-[rgba(16,185,129,0.28)] bg-mint-soft px-3.5 py-2.5">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-brand"
                strokeWidth={2}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="font-display text-xs font-bold text-emerald-deep">
                  Direct WhatsApp Unlocked
                </p>
                <p className="bangla-safe text-xs text-ink-secondary">
                  {revealed.orderInstructions}
                </p>
              </div>
            </div>

            {/* Unlocked WhatsApp Number + Copyable Demo Code Card */}
            <div className="rounded-[20px] border border-hairline bg-canvas p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold text-ink-muted">
                    {isCoach ? "Coach WhatsApp" : "Kitchen WhatsApp"}
                  </span>
                  <p
                    data-testid="revealed-phone-number"
                    className="tnum font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl"
                  >
                    {revealed.displayPhone}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyDemoCode}
                  data-testid="reveal-demo-code"
                  className="tnum inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-full border border-[rgba(234,88,12,0.24)] bg-apricot-soft px-3 py-1.5 text-xs font-extrabold text-terracotta-ink transition-colors duration-150 hover:bg-apricot-soft touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
                >
                  <span>
                    {isCoach ? "Code" : "Demo Code"}: {revealed.demoCode}
                  </span>
                  {copiedKey === "code" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Quiet Preview of the Prefilled Demo Message */}
              <div className="mt-2.5 rounded-[14px] border border-hairline bg-surface px-3 py-2">
                <p className="text-[11px] font-semibold text-ink-muted">
                  Pre-filled Demo Message
                </p>
                <p className="mt-0.5 bangla-safe text-xs leading-relaxed text-ink-secondary">
                  {revealed.prefillMessage}
                </p>
              </div>
            </div>

            {/* Primary CTA: Open WhatsApp Deep-Link */}
            {revealed.waUrl ? (
              <a
                href={revealed.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleOpenWhatsAppClick}
                data-testid="reveal-open-whatsapp"
                style={{ backgroundImage: "var(--grad-vitality)" }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Open WhatsApp</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              </a>
            ) : null}

            {/*
              Why mandatory 1-tap Copy Phone + Copy Demo Message fallbacks:
              Android Facebook & Instagram in-app WebViews frequently block `wa.me` intent
              redirects or strip query parameters (`?text=`), which would otherwise strand
              Dhaka Co-Op Meta Ad visitors before they can message the kitchen (PRD §3, AGENTS.md §3).
            */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyPhone}
                data-testid="reveal-copy-phone"
                className="inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.26)] bg-surface px-3 py-2 text-xs font-bold text-emerald-deep transition-colors duration-150 hover:bg-mint-soft touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {copiedKey === "phone" ? (
                  <>
                    <Check className="h-4 w-4 shrink-0 text-emerald-brand" strokeWidth={2.2} aria-hidden="true" />
                    <span>Phone Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>Copy Phone</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyDemoMessage}
                data-testid="reveal-copy-message"
                className="inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas px-3 py-2 text-xs font-bold text-ink transition-colors duration-150 hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {copiedKey === "message" ? (
                  <>
                    <Check className="h-4 w-4 shrink-0 text-emerald-brand" strokeWidth={2.2} aria-hidden="true" />
                    <span>Message Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                    <span>Copy Demo Message</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-center bangla-safe text-[11px] text-ink-muted">
              Facebook / Instagram browser theke WhatsApp open na hole number ar
              message copy kore WhatsApp-e paste korun.
            </p>

            {isSafeExternalHttpUrl(revealed.fbPageUrl) ? (
              <a
                href={revealed.fbPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <span>View Kitchen Facebook Page</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : null}

            <DisclaimerBanner variant="compact" />
          </m.div>
        ) : null}

        {effectiveStep === "error" ? (
          <m.div
            key="error-step"
            variants={STEP_TRANSITION_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="space-y-4"
          >
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[18px] border border-[rgba(220,38,38,0.24)] bg-danger-soft p-4 text-sm font-medium text-danger"
            >
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="bangla-safe">
                {revealError ?? "Unable to unlock contact right now."}
              </span>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  const nextId = activeRequestIdRef.current + 1;
                  activeRequestIdRef.current = nextId;
                  void performReveal(nextId);
                }}
                style={{ backgroundImage: "var(--grad-vitality)" }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold text-surface touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Try Again</span>
              </button>

              <button
                type="button"
                onClick={handleClose}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-hairline bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                Close
              </button>
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </GlassSheet>
  );
}
