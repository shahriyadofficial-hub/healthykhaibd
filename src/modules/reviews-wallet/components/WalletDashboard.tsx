/**
 * Interactive HealthyWallet dashboard & inline WhatsApp sign-in gate (`/wallet`).
 * Displays derived Available vs Pending BDT balances, an animated GPU-composited
 * progress bar toward the ৳100 cashout threshold, two-tab Partner Kitchen Voucher
 * (৳20–৳50) & bKash/Nagad Cashout (>= ৳100) forms, and an itemized ledger history.
 *
 * Implements docs/01-BRANDING-DESIGN.md (§3–§6), docs/02-PRD.md (Story 4.3, §4),
 * docs/06-SECURITY-ANTIFRAUD.md (§3.2), and AGENTS.md (§3–§5).
 */
"use client";

import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tag,
  Ticket,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { identifyAnonymousUser, trackEvent } from "@/lib/analytics";
import { formatBdPhoneLocal, parseBdPhone } from "@/lib/bd-phone";
import { EASE_OUT_APPLE, SPRING_APPLE, SPRING_SNAPPY } from "@/lib/motion";
import type {
  PayoutMethod,
  PublicUserDTO,
  WalletEntryStatus,
  WalletEntryType,
} from "@/lib/supabase/types";
import type {
  UserWalletSummaryDTO,
  WalletLedgerItemDTO,
} from "@/modules/reviews-wallet/wallet-service";

/** Minimal strictly public kitchen option safe for the voucher dropdown (zero contact PII). */
export interface WalletKitchenOption {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly areaSlugs: readonly string[];
  readonly demoPrice: number | null;
}

export interface WalletDashboardProps {
  /** Signed-in user resolved server-side from `hk_session`, or `null` for guests. */
  readonly initialUser: PublicUserDTO | null;
  /** Server-fetched derived wallet summary for signed-in users, or `null` for guests. */
  readonly initialSummary: UserWalletSummaryDTO | null;
  /** Active Dhaka partner kitchens available for ৳20–৳50 discount voucher redemption. */
  readonly kitchens: readonly WalletKitchenOption[];
}

type RedeemTab = "voucher" | "cashout";

interface PendingInboundAuth {
  readonly verificationId: string;
  readonly nonce: string;
  readonly waVerifyUrl: string | null;
  readonly officialWhatsappNumber: string;
  readonly expired: boolean;
}

interface VoucherSuccessBanner {
  readonly kind: "voucher";
  readonly ledgerId: string;
  readonly amountBdt: number;
  readonly kitchenName: string;
  readonly voucherCode: string;
  readonly remainingBalanceBdt: number;
}

interface CashoutSuccessBanner {
  readonly kind: "cashout";
  readonly ledgerId: string;
  readonly amountBdt: number;
  readonly payoutMethod: PayoutMethod;
  readonly payoutNumberFormatted: string;
  readonly remainingBalanceBdt: number;
}

type RedemptionConfirmation = VoucherSuccessBanner | CashoutSuccessBanner;

interface ApiErrorPayload {
  readonly ok: false;
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly availableBdt?: number;
  };
}

const VOUCHER_PRESET_AMOUNTS = [20, 30, 50] as const;
const MIN_VOUCHER_BDT = 20;
const MAX_VOUCHER_BDT = 50;
const MIN_CASHOUT_BDT = 100;
const INBOUND_POLL_INTERVAL_MS = 2500;

const PANEL_VARIANTS = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE_OUT_APPLE },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: EASE_OUT_APPLE },
  },
};

/**
 * Deterministic Dhaka timezone timestamp formatter (`Asia/Dhaka`, `en-GB`) so SSR and
 * client hydration always render identical date strings without timezone drift.
 */
const DHAKA_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

function formatDhakaTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return DHAKA_DATE_FORMATTER.format(date);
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

function getStatusBadgeMeta(status: WalletEntryStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "available":
      return {
        label: "Available",
        className:
          "border-[rgba(15,118,110,0.22)] bg-mint-soft text-emerald-deep",
      };
    case "completed":
      return {
        label: "Completed",
        className:
          "border-[rgba(15,118,110,0.22)] bg-mint-soft text-emerald-deep",
      };
    case "processing":
      return {
        label: "Processing",
        className:
          "border-[rgba(234,88,12,0.28)] bg-apricot-soft text-[#9A3412]",
      };
    case "pending":
      return {
        label: "Pending",
        className:
          "border-[rgba(217,119,6,0.28)] bg-apricot-soft text-[#92400E]",
      };
    case "reversed":
      return {
        label: "Reversed",
        className:
          "border-[rgba(220,38,38,0.24)] bg-[#FEF2F2] text-danger",
      };
  }
}

function getLedgerEntryTitle(item: WalletLedgerItemDTO): string {
  switch (item.entryType) {
    case "review_reward":
      return "Verified Meal Review Reward";
    case "voucher_redeem":
      return item.kitchenName
        ? `Kitchen Voucher · ${item.kitchenName}`
        : "Partner Kitchen Discount Voucher";
    case "withdrawal_request":
      return item.payoutMethod === "nagad"
        ? "Nagad Cashout Request"
        : "bKash Cashout Request";
    case "withdrawal_paid":
      return item.payoutMethod === "nagad"
        ? "Nagad Cashout Paid"
        : "bKash Cashout Paid";
    case "reversal":
      return "Wallet Credit Reversal";
  }
}

function isDebitEntry(entryType: WalletEntryType, amountBdt: number): boolean {
  return (
    amountBdt < 0 ||
    entryType === "voucher_redeem" ||
    entryType === "withdrawal_request" ||
    entryType === "withdrawal_paid"
  );
}

/**
 * Interactive HealthyWallet view handling both guest WhatsApp verification and
 * authenticated balance tracking, instant vouchers, and bKash/Nagad cashouts.
 */
export function WalletDashboard({
  initialUser,
  initialSummary,
  kitchens,
}: WalletDashboardProps) {
  const authNameId = useId();
  const authPhoneId = useId();
  const honeypotId = useId();
  const voucherKitchenSelectId = useId();
  const voucherCustomAmountId = useId();
  const cashoutPhoneId = useId();
  const cashoutAmountId = useId();

  // Auth & wallet data state
  const [user, setUser] = useState<PublicUserDTO | null>(initialUser);
  const [summary, setSummary] = useState<UserWalletSummaryDTO | null>(initialSummary);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Guest WhatsApp sign-in state
  const [authFullName, setAuthFullName] = useState("");
  const [authPhone, setAuthPhone] = useState("");
  const [authHoneypot, setAuthHoneypot] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [inboundAuth, setInboundAuth] = useState<PendingInboundAuth | null>(null);
  const [checkingInbound, setCheckingInbound] = useState(false);

  // Redemption tab & form state (voucher-first default per docs/06 §3.2 #6)
  const [activeTab, setActiveTab] = useState<RedeemTab>("voucher");
  const [selectedKitchenId, setSelectedKitchenId] = useState<string>(
    kitchens[0]?.id ?? ""
  );
  const [voucherAmount, setVoucherAmount] = useState<number>(20);
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>("bkash");
  const [payoutPhone, setPayoutPhone] = useState<string>("");
  const [cashoutAmountInput, setCashoutAmountInput] = useState<string>("100");
  const [submittingRedeem, setSubmittingRedeem] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<RedemptionConfirmation | null>(
    null
  );

  // Clipboard feedback state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const pollSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const triggerCopyFeedback = useCallback(async (key: string, text: string) => {
    const copied = await copyTextSafe(text);
    if (!copied) return;
    setCopiedKey(key);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2200);
  }, []);

  const fetchWalletSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const response = await fetch("/api/wallet", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (response.status === 401) {
        setUser(null);
        setSummary(null);
        return;
      }

      const payload = (await response.json()) as
        | { ok: true; data: UserWalletSummaryDTO }
        | ApiErrorPayload;

      if (!response.ok || !payload.ok) {
        setSummaryError(
          !payload.ok && payload.error?.message
            ? payload.error.message
            : "HealthyWallet load kora jacche na. Ektu por abar try korun."
        );
        return;
      }

      setSummary(payload.data);
    } catch {
      setSummaryError(
        "Network ektu slow lagche. Internet check kore Refresh tap korun."
      );
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  // Poll `/api/auth/whatsapp/status` when operating in `whatsapp_inbound` verification mode.
  const pollInboundStatus = useCallback(
    async (verificationId: string, seq: number) => {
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

        if (pollSeqRef.current !== seq || !response.ok) return;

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
          setInboundAuth(null);
          await fetchWalletSummary();
          return;
        }

        if (json.data.status === "expired") {
          setInboundAuth((prev) => (prev ? { ...prev, expired: true } : prev));
        }
      } catch {
        // Silent retry on next polling interval for spotty Dhaka 4G connections.
      } finally {
        if (pollSeqRef.current === seq) {
          setCheckingInbound(false);
        }
      }
    },
    [fetchWalletSummary]
  );

  useEffect(() => {
    if (!inboundAuth || inboundAuth.expired || user) {
      return;
    }

    const seq = pollSeqRef.current;
    const verificationId = inboundAuth.verificationId;

    const timer = window.setInterval(() => {
      void pollInboundStatus(verificationId, seq);
    }, INBOUND_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [inboundAuth, pollInboundStatus, user]);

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

    const seq = pollSeqRef.current + 1;
    pollSeqRef.current = seq;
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
          company_website: authHoneypot,
        }),
      });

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
        setAuthError(
          !payload.ok && payload.error?.message
            ? payload.error.message
            : "WhatsApp verification start kora jacche na. Abar try korun."
        );
        return;
      }

      if (payload.data.ignored) {
        setAuthError("Unable to verify this request. Please refresh and try again.");
        return;
      }

      if (payload.data.verified && payload.data.user) {
        identifyAnonymousUser(payload.data.user.id);
        setUser(payload.data.user);
        setInboundAuth(null);
        await fetchWalletSummary();
        return;
      }

      if (payload.data.verificationId && payload.data.nonce) {
        setInboundAuth({
          verificationId: payload.data.verificationId,
          nonce: payload.data.nonce,
          waVerifyUrl: payload.data.waVerifyUrl,
          officialWhatsappNumber: payload.data.officialWhatsappNumber,
          expired: false,
        });
        return;
      }

      setAuthError("Verification response incomplete. Please try again.");
    } catch {
      setAuthError("Network ektu slow lagche. Internet check kore abar try korun.");
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleVoucherSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRedeemError(null);
    setConfirmation(null);

    if (!selectedKitchenId) {
      setRedeemError("Please select a partner kitchen first.");
      return;
    }

    if (
      !Number.isInteger(voucherAmount) ||
      voucherAmount < MIN_VOUCHER_BDT ||
      voucherAmount > MAX_VOUCHER_BDT
    ) {
      setRedeemError("Kitchen voucher amount must be between ৳20 and ৳50.");
      return;
    }

    setSubmittingRedeem(true);
    try {
      const response = await fetch("/api/wallet/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          type: "voucher_redeem",
          kitchenId: selectedKitchenId,
          amountBdt: voucherAmount,
        }),
      });

      const payload = (await response.json()) as
        | {
            ok: true;
            data: {
              ledgerId: string;
              remainingBalanceBdt: number;
              voucherCode?: string;
              status: "completed" | "processing";
            };
          }
        | ApiErrorPayload;

      if (!response.ok || !payload.ok) {
        setRedeemError(
          !payload.ok && payload.error?.message
            ? payload.error.message
            : "Voucher redeem kora jacche na. Abar try korun."
        );
        return;
      }

      const kitchenName =
        kitchens.find((k) => k.id === selectedKitchenId)?.name ??
        "Partner Kitchen";

      trackEvent("wallet_redeemed", {
        redemption_type: "voucher",
        amount_bdt: voucherAmount,
      });

      setConfirmation({
        kind: "voucher",
        ledgerId: payload.data.ledgerId,
        amountBdt: voucherAmount,
        kitchenName,
        voucherCode: payload.data.voucherCode ?? "HKV-ISSUED",
        remainingBalanceBdt: payload.data.remainingBalanceBdt,
      });

      await fetchWalletSummary();
    } catch {
      setRedeemError("Network ektu slow lagche. Internet check kore abar try korun.");
    } finally {
      setSubmittingRedeem(false);
    }
  };

  const handleCashoutSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRedeemError(null);
    setConfirmation(null);

    const parsedAmount = Number(cashoutAmountInput);
    if (!Number.isInteger(parsedAmount) || parsedAmount < MIN_CASHOUT_BDT) {
      setRedeemError("Minimum bKash / Nagad cashout is ৳100 (whole Taka).");
      return;
    }

    const parsedPhone = parseBdPhone(payoutPhone);
    if (!parsedPhone.ok) {
      setRedeemError(parsedPhone.message);
      return;
    }

    setSubmittingRedeem(true);
    try {
      const response = await fetch("/api/wallet/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          type: "withdrawal_request",
          amountBdt: parsedAmount,
          payoutMethod,
          payoutNumber: parsedPhone.phone,
        }),
      });

      const payload = (await response.json()) as
        | {
            ok: true;
            data: {
              ledgerId: string;
              remainingBalanceBdt: number;
              status: "completed" | "processing";
            };
          }
        | ApiErrorPayload;

      if (!response.ok || !payload.ok) {
        setRedeemError(
          !payload.ok && payload.error?.message
            ? payload.error.message
            : "Cashout request pathano jacche na. Abar try korun."
        );
        return;
      }

      trackEvent("wallet_redeemed", {
        redemption_type: payoutMethod,
        amount_bdt: parsedAmount,
      });

      setConfirmation({
        kind: "cashout",
        ledgerId: payload.data.ledgerId,
        amountBdt: parsedAmount,
        payoutMethod,
        payoutNumberFormatted:
          formatBdPhoneLocal(parsedPhone.phone) ?? parsedPhone.phone,
        remainingBalanceBdt: payload.data.remainingBalanceBdt,
      });

      await fetchWalletSummary();
    } catch {
      setRedeemError("Network ektu slow lagche. Internet check kore abar try korun.");
    } finally {
      setSubmittingRedeem(false);
    }
  };

  // =========================================================================
  // GUEST VIEW: Editorial HealthyWallet Explainer + Inline WhatsApp Sign-In
  // =========================================================================
  if (!user) {
    const authPhonePreview = authPhone.trim()
      ? parseBdPhone(authPhone)
      : null;

    return (
      <main id="main-content" className="min-h-dvh bg-canvas">
        <section
          aria-labelledby="wallet-guest-heading"
          style={{ backgroundImage: "var(--grad-hero-mesh)" }}
          className="border-b border-[rgba(17,24,21,0.08)]"
        >
          <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-6 sm:px-6 sm:pb-10 sm:pt-10">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-[rgba(15,118,110,0.2)] bg-mint-soft/85 px-3.5 py-1.5 text-xs font-bold text-emerald-deep">
                <Wallet className="h-3.5 w-3.5 text-emerald-brand" strokeWidth={2} aria-hidden="true" />
                <span className="tnum">HealthyWallet · +৳10 per Verified Review</span>
              </div>

              <h1
                id="wallet-guest-heading"
                className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink text-balance sm:text-4xl"
              >
                Honest meal reviews that{" "}
                <span className="text-ojon-gradient">pay back in Taka</span>
              </h1>

              <p className="mt-3 bangla-safe text-base text-ink-secondary">
                Order a demo meal from a Dhaka home kitchen, share a real meal
                photo review, and earn{" "}
                <strong className="tnum font-bold text-ink">+৳10</strong> per
                approved review. Redeem instantly from{" "}
                <strong className="tnum font-bold text-ink">৳20</strong> as a
                partner kitchen voucher or cash out at{" "}
                <strong className="tnum font-bold text-ink">৳100</strong> via
                bKash or Nagad.
              </p>
            </div>
          </div>
        </section>

        <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-12 lg:items-start">
          {/* Left: Inline WhatsApp Verification Gate (Zero Dead Ends) */}
          <section
            aria-label="Sign in with WhatsApp to open your HealthyWallet"
            className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-7 lg:col-span-7"
          >
            <AnimatePresence mode="wait">
              {inboundAuth ? (
                <m.div
                  key="inbound-verify"
                  variants={PANEL_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="space-y-4"
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mint-soft text-emerald-brand"
                    >
                      <MessageCircle className="h-5 w-5" strokeWidth={2} />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-display text-xl font-extrabold tracking-tight text-ink">
                        Send your 1-tap WhatsApp code
                      </h2>
                      <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                        Official HealthyKhai WhatsApp-e nicher message-ta pathalei
                        apnar wallet automatically open hoye jabe.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-[18px] border border-[rgba(15,118,110,0.2)] bg-mint-soft/70 p-4">
                    <p className="text-xs font-semibold text-emerald-deep">
                      Verification Message
                    </p>
                    <p
                      translate="no"
                      className="tnum mt-1 font-display text-lg font-extrabold tracking-wide text-ink"
                    >
                      VERIFY {inboundAuth.nonce}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary">
                      To: <span className="tnum font-semibold">{inboundAuth.officialWhatsappNumber}</span>
                    </p>
                  </div>

                  {inboundAuth.expired ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-[16px] border border-[rgba(220,38,38,0.22)] bg-[#FEF2F2] p-3.5 text-sm text-danger"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Ei verification code-er 5 minute shesh hoye geche. Notun code nite abar try korun.
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    {inboundAuth.waVerifyUrl ? (
                      <a
                        href={inboundAuth.waVerifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 text-sm font-bold text-surface transition-colors hover:bg-emerald-deep touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Open WhatsApp</span>
                      </a>
                    ) : null}

                    <button
                      type="button"
                      onClick={() =>
                        void triggerCopyFeedback(
                          "wa-nonce",
                          `VERIFY ${inboundAuth.nonce}`
                        )
                      }
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.12)] bg-canvas px-5 text-sm font-bold text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2"
                    >
                      {copiedKey === "wa-nonce" ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                          <span>Code Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" aria-hidden="true" />
                          <span>Copy Verify Code</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={checkingInbound}
                      onClick={() =>
                        void pollInboundStatus(
                          inboundAuth.verificationId,
                          pollSeqRef.current
                        )
                      }
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full px-3 text-xs font-bold text-emerald-brand hover:bg-mint-soft/70 disabled:opacity-60 touch-manipulation"
                    >
                      {checkingInbound ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>I&apos;ve sent it — check status</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setInboundAuth(null)}
                      className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-semibold text-ink-secondary hover:bg-subtle touch-manipulation"
                    >
                      Use another number
                    </button>
                  </div>
                </m.div>
              ) : (
                <m.form
                  key="auth-form"
                  variants={PANEL_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  onSubmit={handleAuthSubmit}
                  noValidate
                  className="space-y-4"
                >
                  <div>
                    <h2 className="font-display text-xl font-extrabold tracking-tight text-ink">
                      Open Your HealthyWallet
                    </h2>
                    <p className="mt-1 bangla-safe text-sm text-ink-secondary">
                      Password lagbe na — shudhu apnar naam ar WhatsApp number
                      diye 1-tap-e balance o ledger dekhun.
                    </p>
                  </div>

                  {/* Hidden anti-bot honeypot field (docs/06 §2.2) */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor={honeypotId}>Company Website</label>
                    <input
                      id={honeypotId}
                      name="company_website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={authHoneypot}
                      onChange={(e) => setAuthHoneypot(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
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
                      placeholder="e.g. Nadia Rahman"
                      value={authFullName}
                      onChange={(e) => {
                        setAuthFullName(e.target.value);
                        if (authError) setAuthError(null);
                      }}
                      className="w-full min-h-[48px] rounded-[14px] border border-[rgba(17,24,21,0.14)] bg-canvas px-4 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={authPhoneId}
                      className="block text-sm font-semibold text-ink"
                    >
                      WhatsApp Number (BD)
                    </label>
                    <input
                      id={authPhoneId}
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      placeholder="017XX-XXXXXX বা ০১৭XX-XXXXXX"
                      value={authPhone}
                      onChange={(e) => {
                        setAuthPhone(e.target.value);
                        if (authError) setAuthError(null);
                      }}
                      className="tnum bangla-safe w-full min-h-[48px] rounded-[14px] border border-[rgba(17,24,21,0.14)] bg-canvas px-4 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                    />
                    {authPhonePreview?.ok ? (
                      <p className="tnum flex items-center gap-1.5 text-xs font-semibold text-emerald-deep">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                        <span>Verified BD format: {authPhonePreview.phone}</span>
                      </p>
                    ) : (
                      <p className="bangla-safe text-xs text-ink-muted">
                        English (017...) বা বাংলা (০১৭...) যেকোনো digit accept করে।
                      </p>
                    )}
                  </div>

                  {authError ? (
                    <div
                      role="alert"
                      data-testid="wallet-auth-error"
                      className="flex items-start gap-2.5 rounded-[14px] border border-[rgba(220,38,38,0.22)] bg-[#FEF2F2] p-3.5 text-sm font-medium text-danger"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{authError}</span>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submittingAuth}
                    data-testid="wallet-signin-submit"
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-bold text-surface transition-colors duration-150 hover:bg-emerald-deep disabled:opacity-60 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    {submittingAuth ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Verifying WhatsApp...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4" aria-hidden="true" />
                        <span>Verify WhatsApp &amp; View Wallet</span>
                      </>
                    )}
                  </button>
                </m.form>
              )}
            </AnimatePresence>
          </section>

          {/* Right: Editorial Two-Tier Redemption Breakdown */}
          <aside
            aria-label="How HealthyWallet rewards work"
            className="space-y-4 lg:col-span-5"
          >
            <div className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5">
              <h2 className="font-display text-base font-extrabold tracking-tight text-ink">
                Two ways to use your credits
              </h2>

              <div className="mt-4 space-y-3">
                <div className="rounded-[18px] border border-[rgba(15,118,110,0.18)] bg-mint-soft/75 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-emerald-deep">
                      <Ticket className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                      <span>Partner Kitchen Voucher</span>
                    </span>
                    <span className="tnum rounded-full bg-surface px-2.5 py-0.5 text-xs font-extrabold text-emerald-deep">
                      ৳20–৳50
                    </span>
                  </div>
                  <p className="mt-1.5 bangla-safe text-xs leading-relaxed text-ink-secondary">
                    Just 2 approved meal reviews unlock an instant{" "}
                    <strong className="tnum text-ink">HKV-XXXXXX</strong>{" "}
                    discount code for your next Dhaka home kitchen order.
                  </p>
                </div>

                <div className="rounded-[18px] border border-[rgba(234,88,12,0.2)] bg-apricot-soft/75 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-[#9A3412]">
                      <Smartphone className="h-4 w-4 text-terracotta" aria-hidden="true" />
                      <span>bKash / Nagad Cashout</span>
                    </span>
                    <span className="tnum rounded-full bg-surface px-2.5 py-0.5 text-xs font-extrabold text-[#9A3412]">
                      ৳100+
                    </span>
                  </div>
                  <p className="mt-1.5 bangla-safe text-xs leading-relaxed text-ink-secondary">
                    Reach <strong className="tnum text-ink">৳100</strong>{" "}
                    available balance and withdraw straight to your personal
                    bKash or Nagad wallet within 24–48 hours.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2 border-t border-[rgba(17,24,21,0.08)] pt-4 text-xs text-ink-muted">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  Max 1 rewarded review/kitchen/7 days &amp; 3/week. All entries
                  tracked in an immutable ledger.
                </span>
              </div>
            </div>

            <Link
              href="/"
              className="flex min-h-[48px] w-full items-center justify-between rounded-[20px] border border-[rgba(17,24,21,0.08)] bg-surface px-5 py-3 text-sm font-bold text-ink transition-colors hover:bg-subtle touch-manipulation"
            >
              <span className="inline-flex items-center gap-2.5">
                <Compass className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                <span>New here? Explore Dhaka kitchens first</span>
              </span>
              <ArrowUpRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </main>
    );
  }

  // =========================================================================
  // SIGNED-IN VIEW: Hero Balance + ৳100 Progress + Two-Tab Redemption + Ledger
  // =========================================================================
  const availableBdt = summary?.availableBdt ?? 0;
  const pendingBdt = summary?.pendingBdt ?? 0;
  const totalEarnedBdt = summary?.totalEarnedBdt ?? 0;
  const ledger = summary?.ledger ?? [];

  const cashoutProgressRatio = Math.min(
    1,
    Math.max(0, availableBdt / MIN_CASHOUT_BDT)
  );
  const cashoutProgressPercent = Math.round(cashoutProgressRatio * 100);
  const remainingForCashout = Math.max(0, MIN_CASHOUT_BDT - availableBdt);
  const remainingForVoucher = Math.max(0, MIN_VOUCHER_BDT - availableBdt);

  const canRedeemVoucher =
    availableBdt >= voucherAmount &&
    voucherAmount >= MIN_VOUCHER_BDT &&
    voucherAmount <= MAX_VOUCHER_BDT &&
    Boolean(selectedKitchenId);

  const parsedCashoutAmount = Number(cashoutAmountInput);
  const cashoutPhoneParsed = payoutPhone.trim()
    ? parseBdPhone(payoutPhone)
    : null;
  const canRequestCashout =
    availableBdt >= MIN_CASHOUT_BDT &&
    Number.isInteger(parsedCashoutAmount) &&
    parsedCashoutAmount >= MIN_CASHOUT_BDT &&
    parsedCashoutAmount <= availableBdt;

  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      {/* Daylight Editorial Top Band */}
      <section
        aria-labelledby="wallet-dashboard-heading"
        style={{ backgroundImage: "var(--grad-hero-mesh)" }}
        className="border-b border-[rgba(17,24,21,0.08)]"
      >
        <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-5 sm:px-6 sm:pb-8 sm:pt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="bangla-safe text-xs font-semibold text-emerald-deep">
                {user.display_name}-er HealthyWallet
              </p>
              <h1
                id="wallet-dashboard-heading"
                className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl"
              >
                Your Meal Review Credits
              </h1>
            </div>

            <button
              type="button"
              onClick={() => void fetchWalletSummary()}
              disabled={loadingSummary}
              aria-label="Refresh HealthyWallet balance and ledger"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border border-[rgba(17,24,21,0.1)] bg-surface/90 px-4 text-xs font-bold text-ink transition-colors hover:bg-surface disabled:opacity-60 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2"
            >
              <RefreshCw
                className={`h-4 w-4 text-emerald-brand ${loadingSummary ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-12 lg:items-start">
        {/* Left Column (7 cols desktop): Hero Balance Card + Two-Tab Redemption Studio */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          {summaryError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[18px] border border-[rgba(220,38,38,0.22)] bg-[#FEF2F2] p-4 text-sm font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{summaryError}</span>
            </div>
          ) : null}

          {/* Hero Balance & ৳100 Threshold Progress Card */}
          <section
            aria-label="HealthyWallet balance overview"
            className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-ink-muted">
                  Available to Redeem
                </p>
                <p
                  data-testid="wallet-available-bdt"
                  className="text-ojon-gradient tnum mt-1 font-display text-5xl font-extrabold leading-none tracking-tight sm:text-6xl"
                >
                  ৳{availableBdt}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="rounded-[16px] border border-[rgba(217,119,6,0.22)] bg-apricot-soft/75 px-3.5 py-2">
                  <p className="text-[11px] font-semibold text-[#92400E]">
                    Pending Approval
                  </p>
                  <p
                    data-testid="wallet-pending-bdt"
                    className="tnum font-display text-lg font-extrabold text-ink"
                  >
                    ৳{pendingBdt}
                  </p>
                </div>

                <div className="rounded-[16px] border border-[rgba(17,24,21,0.08)] bg-canvas px-3.5 py-2">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    Lifetime Earned
                  </p>
                  <p
                    data-testid="wallet-total-earned-bdt"
                    className="tnum font-display text-lg font-extrabold text-ink"
                  >
                    ৳{totalEarnedBdt}
                  </p>
                </div>
              </div>
            </div>

            {/* GPU-Composited Animated Progress Bar to ৳100 Cashout */}
            <div className="mt-6 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-ink-secondary">
                  Progress to bKash / Nagad Cashout
                </span>
                <span className="tnum font-bold text-emerald-deep">
                  ৳{Math.min(availableBdt, MIN_CASHOUT_BDT)} / ৳{MIN_CASHOUT_BDT} ({cashoutProgressPercent}%)
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Progress toward ৳100 cashout threshold"
                aria-valuemin={0}
                aria-valuemax={MIN_CASHOUT_BDT}
                aria-valuenow={Math.min(availableBdt, MIN_CASHOUT_BDT)}
                className="relative h-3 w-full overflow-hidden rounded-full bg-subtle"
              >
                {/* ৳20 instant voucher milestone marker */}
                <span
                  aria-hidden="true"
                  title="৳20 Voucher Milestone"
                  className="absolute bottom-0 left-[20%] top-0 z-10 w-[2px] bg-surface/90"
                />
                <m.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: cashoutProgressRatio }}
                  transition={SPRING_APPLE}
                  style={{
                    transformOrigin: "left center",
                    backgroundImage: "var(--grad-vitality)",
                  }}
                  className="h-full w-full rounded-full"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                <span className="tnum">৳0</span>
                <span className="tnum text-emerald-brand">৳20 Voucher</span>
                <span className="tnum text-terracotta">৳100 Cashout</span>
              </div>

              <p className="bangla-safe pt-1 text-xs leading-relaxed text-ink-secondary">
                {availableBdt >= MIN_CASHOUT_BDT
                  ? "৳100 ready! Ekhoni bKash ba Nagad-e withdraw request pathate parben, othoba partner kitchen voucher nite parben."
                  : availableBdt >= MIN_VOUCHER_BDT
                    ? `Aro ৳${remainingForCashout} holei bKash/Nagad withdraw — ba ajkei ৳20–৳${Math.min(MAX_VOUCHER_BDT, availableBdt)} kitchen voucher redeem korun!`
                    : `Aro ৳${remainingForVoucher} available holei prothom ৳20 kitchen voucher unlock hobe. Approved meal review-e +৳10 paben.`}
              </p>
            </div>
          </section>

          {/* Redemption Confirmation Banner (Voucher Code OR Processing 24–48h) */}
          <AnimatePresence>
            {confirmation ? (
              <m.section
                key={confirmation.ledgerId}
                aria-live="polite"
                variants={PANEL_VARIANTS}
                initial="hidden"
                animate="visible"
                exit="exit"
                data-testid="wallet-redeem-confirmation"
                className="rounded-[24px] border border-[rgba(15,118,110,0.28)] bg-mint-soft/85 p-5"
              >
                {confirmation.kind === "voucher" ? (
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-emerald-brand"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display text-base font-extrabold text-emerald-deep">
                          ৳{confirmation.amountBdt} Kitchen Voucher Unlocked!
                        </h2>
                        <p className="mt-0.5 bangla-safe text-xs text-ink-secondary">
                          {confirmation.kitchenName}-e WhatsApp order korar shomoy
                          ei code pathiye din. Remaining balance:{" "}
                          <strong className="tnum text-ink">
                            ৳{confirmation.remainingBalanceBdt}
                          </strong>
                          .
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[16px] border border-[rgba(15,118,110,0.22)] bg-surface px-4 py-3">
                      <span
                        translate="no"
                        data-testid="wallet-voucher-code"
                        className="tnum font-display text-xl font-extrabold tracking-wider text-ink"
                      >
                        {confirmation.voucherCode}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          void triggerCopyFeedback(
                            "confirm-voucher",
                            confirmation.voucherCode
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-emerald-brand px-4 text-xs font-bold text-surface transition-colors hover:bg-emerald-deep touch-manipulation"
                      >
                        {copiedKey === "confirm-voucher" ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy Voucher Code</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <Clock
                      className="mt-0.5 h-5 w-5 shrink-0 text-terracotta"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base font-extrabold text-emerald-deep">
                          ৳{confirmation.amountBdt}{" "}
                          {confirmation.payoutMethod === "nagad" ? "Nagad" : "bKash"}{" "}
                          Request Submitted
                        </h2>
                        <span className="rounded-full border border-[rgba(234,88,12,0.28)] bg-apricot-soft px-2.5 py-0.5 text-[11px] font-bold text-[#9A3412]">
                          Processing (24–48h)
                        </span>
                      </div>
                      <p className="bangla-safe text-xs leading-relaxed text-ink-secondary">
                        Payout number:{" "}
                        <strong className="tnum text-ink">
                          {confirmation.payoutNumberFormatted}
                        </strong>
                        . Amader team verify kore 24–48 ghontar moddhe send kore
                        dibe. Remaining balance:{" "}
                        <strong className="tnum text-ink">
                          ৳{confirmation.remainingBalanceBdt}
                        </strong>
                        .
                      </p>
                    </div>
                  </div>
                )}
              </m.section>
            ) : null}
          </AnimatePresence>

          {/* Two-Tab Redemption Studio */}
          <section
            aria-label="Redeem HealthyWallet credits"
            className="rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6"
          >
            <div
              role="tablist"
              aria-label="Redemption method"
              className="grid grid-cols-2 gap-1.5 rounded-[18px] bg-subtle p-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "voucher"}
                data-testid="wallet-tab-voucher"
                onClick={() => {
                  setActiveTab("voucher");
                  setRedeemError(null);
                }}
                className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-[14px] px-2.5 py-1.5 text-center transition-colors touch-manipulation sm:flex-row sm:gap-1.5 sm:px-3 ${
                  activeTab === "voucher"
                    ? "bg-surface text-emerald-deep shadow-[0_1px_3px_rgba(17,24,21,0.08)]"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold sm:text-sm">
                  <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Voucher</span>
                </span>
                <span className="tnum text-[11px] font-semibold opacity-80 sm:text-xs">
                  ৳20–৳50
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cashout"}
                data-testid="wallet-tab-cashout"
                onClick={() => {
                  setActiveTab("cashout");
                  setRedeemError(null);
                }}
                className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-[14px] px-2.5 py-1.5 text-center transition-colors touch-manipulation sm:flex-row sm:gap-1.5 sm:px-3 ${
                  activeTab === "cashout"
                    ? "bg-surface text-emerald-deep shadow-[0_1px_3px_rgba(17,24,21,0.08)]"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold sm:text-sm">
                  <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>bKash / Nagad</span>
                </span>
                <span className="tnum text-[11px] font-semibold opacity-80 sm:text-xs">
                  ৳100+
                </span>
              </button>
            </div>

            {redeemError ? (
              <div
                role="alert"
                data-testid="wallet-redeem-error"
                className="mt-4 flex items-start gap-2.5 rounded-[14px] border border-[rgba(220,38,38,0.22)] bg-[#FEF2F2] p-3.5 text-sm font-medium text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{redeemError}</span>
              </div>
            ) : null}

            <AnimatePresence mode="wait">
              {activeTab === "voucher" ? (
                <m.form
                  key="voucher-panel"
                  role="tabpanel"
                  variants={PANEL_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  onSubmit={handleVoucherSubmit}
                  className="mt-5 space-y-4"
                >
                  <div>
                    <h2 className="font-display text-lg font-extrabold tracking-tight text-ink">
                      Partner Kitchen Discount Voucher
                    </h2>
                    <p className="mt-1 bangla-safe text-xs leading-relaxed text-ink-secondary">
                      Instant single-use <strong className="tnum text-ink">HKV-XXXXXX</strong>{" "}
                      voucher code paben — next meal order-e directly discount
                      hishebe use korun.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={voucherKitchenSelectId}
                      className="block text-sm font-semibold text-ink"
                    >
                      Choose Partner Kitchen
                    </label>
                    <select
                      id={voucherKitchenSelectId}
                      value={selectedKitchenId}
                      onChange={(e) => {
                        setSelectedKitchenId(e.target.value);
                        if (redeemError) setRedeemError(null);
                      }}
                      className="w-full min-h-[48px] rounded-[14px] border border-[rgba(17,24,21,0.14)] bg-canvas px-4 text-sm font-medium text-ink focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                    >
                      {kitchens.length === 0 ? (
                        <option value="">No active kitchens available</option>
                      ) : (
                        kitchens.map((kitchen) => (
                          <option key={kitchen.id} value={kitchen.id}>
                            {kitchen.name}
                            {kitchen.demoPrice
                              ? ` (Demo ৳${kitchen.demoPrice})`
                              : ""}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-sm font-semibold text-ink">
                      Select Voucher Value (৳20–৳50)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {VOUCHER_PRESET_AMOUNTS.map((preset) => {
                        const selected = voucherAmount === preset;
                        return (
                          <m.button
                            key={preset}
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_SNAPPY}
                            data-testid={`voucher-preset-${preset}`}
                            onClick={() => {
                              setVoucherAmount(preset);
                              if (redeemError) setRedeemError(null);
                            }}
                            className={`tnum min-h-[46px] rounded-[14px] border text-sm font-extrabold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 ${
                              selected
                                ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                                : "border-[rgba(17,24,21,0.12)] bg-canvas text-ink hover:bg-subtle"
                            }`}
                          >
                            ৳{preset}
                          </m.button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <label
                        htmlFor={voucherCustomAmountId}
                        className="shrink-0 text-xs font-semibold text-ink-secondary"
                      >
                        Custom (৳20–৳50):
                      </label>
                      <input
                        id={voucherCustomAmountId}
                        type="number"
                        inputMode="numeric"
                        min={MIN_VOUCHER_BDT}
                        max={MAX_VOUCHER_BDT}
                        step={1}
                        value={voucherAmount}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          setVoucherAmount(Number.isFinite(nextVal) ? nextVal : 20);
                          if (redeemError) setRedeemError(null);
                        }}
                        className="tnum w-28 min-h-[44px] rounded-[12px] border border-[rgba(17,24,21,0.14)] bg-canvas px-3 text-sm font-bold text-ink focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                      />
                    </div>
                  </div>

                  {availableBdt < MIN_VOUCHER_BDT ? (
                    <div className="rounded-[16px] border border-[rgba(17,24,21,0.08)] bg-canvas p-3.5 text-xs leading-relaxed text-ink-secondary">
                      <p className="bangla-safe">
                        Voucher unlock korte minimum{" "}
                        <strong className="tnum text-ink">৳20</strong> available
                        balance lagbe (ekhon{" "}
                        <strong className="tnum text-ink">৳{availableBdt}</strong>
                        ). Meal order kore chobi shoho review dilei{" "}
                        <strong className="tnum text-emerald-deep">+৳10</strong>{" "}
                        paben!
                      </p>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submittingRedeem || !canRedeemVoucher}
                    data-testid="wallet-voucher-submit"
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-6 text-sm font-bold text-surface transition-colors duration-150 hover:bg-emerald-deep disabled:cursor-not-allowed disabled:opacity-50 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2"
                  >
                    {submittingRedeem ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Issuing Voucher...</span>
                      </>
                    ) : (
                      <>
                        <Tag className="h-4 w-4" aria-hidden="true" />
                        <span className="tnum">
                          Redeem ৳{voucherAmount} Instant Voucher
                        </span>
                      </>
                    )}
                  </button>
                </m.form>
              ) : (
                <m.form
                  key="cashout-panel"
                  role="tabpanel"
                  variants={PANEL_VARIANTS}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  onSubmit={handleCashoutSubmit}
                  noValidate
                  className="mt-5 space-y-4"
                >
                  <div>
                    <h2 className="font-display text-lg font-extrabold tracking-tight text-ink">
                      bKash / Nagad Cashout
                    </h2>
                    <p className="mt-1 bangla-safe text-xs leading-relaxed text-ink-secondary">
                      Minimum <strong className="tnum text-ink">৳100</strong>{" "}
                      available balance holei personal bKash ba Nagad number-e
                      withdraw korun (verified &amp; sent within 24–48 hours).
                    </p>
                  </div>

                  {/* Provider Selector */}
                  <div className="space-y-1.5">
                    <span className="block text-sm font-semibold text-ink">
                      Payout Wallet
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(["bkash", "nagad"] as const).map((method) => {
                        const active = payoutMethod === method;
                        return (
                          <m.button
                            key={method}
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            transition={SPRING_SNAPPY}
                            data-testid={`payout-method-${method}`}
                            onClick={() => {
                              setPayoutMethod(method);
                              if (redeemError) setRedeemError(null);
                            }}
                            className={`flex min-h-[46px] items-center justify-center gap-2 rounded-[14px] border text-sm font-extrabold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 ${
                              active
                                ? "border-emerald-brand bg-mint-soft text-emerald-deep"
                                : "border-[rgba(17,24,21,0.12)] bg-canvas text-ink hover:bg-subtle"
                            }`}
                          >
                            <span>{method === "bkash" ? "bKash" : "Nagad"}</span>
                          </m.button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Payout BD Phone Input (Bengali + ASCII) */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor={cashoutPhoneId}
                      className="block text-sm font-semibold text-ink"
                    >
                      Personal {payoutMethod === "bkash" ? "bKash" : "Nagad"} Number
                    </label>
                    <input
                      id={cashoutPhoneId}
                      name="payoutNumber"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      placeholder="017XX-XXXXXX বা ০১৭XX-XXXXXX"
                      value={payoutPhone}
                      onChange={(e) => {
                        setPayoutPhone(e.target.value);
                        if (redeemError) setRedeemError(null);
                      }}
                      className="tnum bangla-safe w-full min-h-[48px] rounded-[14px] border border-[rgba(17,24,21,0.14)] bg-canvas px-4 text-base text-ink placeholder:text-ink-muted focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                    />
                    {cashoutPhoneParsed?.ok ? (
                      <p className="tnum flex items-center gap-1.5 text-xs font-semibold text-emerald-deep">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                        <span>Will send to: {cashoutPhoneParsed.phone}</span>
                      </p>
                    ) : (
                      <p className="bangla-safe text-xs text-ink-muted">
                        Personal active BD number din (Agent number avoid korun).
                      </p>
                    )}
                  </div>

                  {/* Amount Input */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={cashoutAmountId}
                        className="block text-sm font-semibold text-ink"
                      >
                        Withdrawal Amount (BDT)
                      </label>
                      {availableBdt >= MIN_CASHOUT_BDT ? (
                        <button
                          type="button"
                          onClick={() => setCashoutAmountInput(String(availableBdt))}
                          className="tnum inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-bold text-emerald-brand hover:bg-mint-soft/70 touch-manipulation"
                        >
                          Use full ৳{availableBdt}
                        </button>
                      ) : null}
                    </div>
                    <input
                      id={cashoutAmountId}
                      name="amountBdt"
                      type="number"
                      inputMode="numeric"
                      min={MIN_CASHOUT_BDT}
                      step={1}
                      value={cashoutAmountInput}
                      onChange={(e) => {
                        setCashoutAmountInput(e.target.value);
                        if (redeemError) setRedeemError(null);
                      }}
                      className="tnum w-full min-h-[48px] rounded-[14px] border border-[rgba(17,24,21,0.14)] bg-canvas px-4 text-base font-bold text-ink focus:border-emerald-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-emerald-brand/25"
                    />
                  </div>

                  {availableBdt < MIN_CASHOUT_BDT ? (
                    <div className="rounded-[16px] border border-[rgba(234,88,12,0.2)] bg-apricot-soft/75 p-3.5 text-xs leading-relaxed text-[#9A3412]">
                      <p className="bangla-safe">
                        Cashout-er jonno aro{" "}
                        <strong className="tnum">৳{remainingForCashout}</strong>{" "}
                        available balance dorkar. Ekhon{" "}
                        <strong className="tnum">৳{availableBdt}</strong>{" "}
                        available ache
                        {pendingBdt > 0
                          ? ` (+৳${pendingBdt} admin approval-er jonno pending)`
                          : ""}
                        .
                      </p>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submittingRedeem || !canRequestCashout}
                    data-testid="wallet-cashout-submit"
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-terracotta px-6 text-sm font-bold text-surface transition-opacity duration-150 hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:ring-offset-2"
                  >
                    {submittingRedeem ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Submitting Request...</span>
                      </>
                    ) : (
                      <>
                        <Smartphone className="h-4 w-4" aria-hidden="true" />
                        <span className="tnum">
                          Withdraw ৳
                          {Number.isFinite(parsedCashoutAmount) && parsedCashoutAmount > 0
                            ? parsedCashoutAmount
                            : MIN_CASHOUT_BDT}{" "}
                          via {payoutMethod === "bkash" ? "bKash" : "Nagad"}
                        </span>
                      </>
                    )}
                  </button>
                </m.form>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* Right Column (5 cols desktop): Itemized Immutable Ledger History */}
        <section
          aria-labelledby="wallet-ledger-heading"
          className="min-w-0 rounded-[24px] border border-[rgba(17,24,21,0.08)] bg-surface p-5 sm:p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="wallet-ledger-heading"
                className="font-display text-lg font-extrabold tracking-tight text-ink"
              >
                Ledger History
              </h2>
              <p className="text-xs text-ink-muted">
                Every credit &amp; redemption in chronological order
              </p>
            </div>
            <span className="tnum shrink-0 whitespace-nowrap rounded-full border border-[rgba(17,24,21,0.08)] bg-canvas px-3 py-1 text-xs font-bold text-ink-secondary">
              {ledger.length} {ledger.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          {ledger.length === 0 ? (
            <div className="mt-5 rounded-[18px] border border-dashed border-[rgba(17,24,21,0.14)] bg-canvas p-5 text-center">
              <p className="font-display text-sm font-bold text-ink">
                No wallet entries yet
              </p>
              <p className="mt-1 bangla-safe text-xs leading-relaxed text-ink-secondary">
                Dhaka-r kono home kitchen theke meal order kore chobi shoho
                honest review dilei apnar prothom{" "}
                <strong className="tnum text-emerald-deep">+৳10</strong> ekhane
                dekha jabe.
              </p>
              <Link
                href="/"
                className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 text-xs font-bold text-surface transition-colors hover:bg-emerald-deep touch-manipulation"
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>Explore Dhaka Kitchens</span>
              </Link>
            </div>
          ) : (
            <ul
              data-testid="wallet-ledger-list"
              className="mt-4 divide-y divide-[rgba(17,24,21,0.08)]"
            >
              {ledger.map((item) => {
                const debit = isDebitEntry(item.entryType, item.amountBdt);
                const badge = getStatusBadgeMeta(item.status);
                const signedAmount =
                  item.amountBdt >= 0
                    ? `+৳${item.amountBdt}`
                    : `-৳${Math.abs(item.amountBdt)}`;

                return (
                  <li key={item.id} className="py-3.5 first:pt-1 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                            debit
                              ? "bg-apricot-soft text-terracotta"
                              : "bg-mint-soft text-emerald-brand"
                          }`}
                        >
                          {debit ? (
                            <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                          ) : (
                            <ArrowDownLeft className="h-4 w-4" strokeWidth={2} />
                          )}
                        </span>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-ink">
                            {getLedgerEntryTitle(item)}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            <span className="tnum text-[11px] text-ink-muted">
                              {formatDhakaTimestamp(item.createdAt)}
                            </span>
                          </div>

                          {item.voucherCode ? (
                            <div className="mt-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void triggerCopyFeedback(
                                    `ledger-${item.id}`,
                                    item.voucherCode!
                                  )
                                }
                                className="tnum inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgba(15,118,110,0.22)] bg-mint-soft/75 px-3 text-xs font-extrabold text-emerald-deep transition-colors hover:bg-mint-soft touch-manipulation"
                              >
                                <span translate="no">{item.voucherCode}</span>
                                {copiedKey === `ledger-${item.id}` ? (
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          ) : null}

                          {item.payoutNumberMasked || item.providerTxnId ? (
                            <p className="tnum mt-1.5 text-xs text-ink-secondary">
                              {item.payoutMethod
                                ? `${item.payoutMethod === "nagad" ? "Nagad" : "bKash"} · `
                                : ""}
                              {item.payoutNumberMasked ?? ""}
                              {item.providerTxnId
                                ? ` · TxnID: ${item.providerTxnId}`
                                : ""}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <span
                        className={`tnum shrink-0 font-display text-sm font-extrabold ${
                          debit ? "text-terracotta" : "text-emerald-brand"
                        }`}
                      >
                        {signedAmount}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-5 flex items-start gap-2 rounded-[16px] bg-canvas p-3 text-[11px] leading-relaxed text-ink-muted">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-brand" aria-hidden="true" />
            <span>
              Pending +৳10 meal review credits move to Available right after
              admin photo verification. Daily limit: 3 redemptions/day.
            </span>
          </div>
        </section>
      </div>
    </main>
  );
}
