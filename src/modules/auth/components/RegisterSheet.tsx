/**
 * Global Eater & Home Kitchen registration / sign-in bottom sheet (`RegisterSheet`).
 * Offers strictly two roles in public UI (Eater via zero-cost WhatsApp verify, and
 * Home Kitchen linking to `/list-your-kitchen`) with zero public admin entry points.
 */
"use client";

import {
  CheckCircle2,
  ChefHat,
  ExternalLink,
  Loader2,
  LogOut,
  MessageCircle,
  Sparkles,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { identifyAnonymousUser } from "@/lib/analytics";
import type { PublicUserDTO } from "@/lib/supabase/types";
import { useOjonProfile } from "@/modules/ojon-profile/store";

export interface RegisterSheetProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly authUser: PublicUserDTO | null;
  readonly onAuthChange: (user: PublicUserDTO | null) => void;
}

interface PendingWhatsappState {
  readonly verificationId: string;
  readonly nonce: string;
  readonly waVerifyUrl: string | null;
}

export function RegisterSheet({
  isOpen,
  onClose,
  authUser,
  onAuthChange,
}: RegisterSheetProps) {
  const { profile } = useOjonProfile();

  const [selectedRole, setSelectedRole] = useState<"eater" | null>("eater");
  const [phoneInput, setPhoneInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [honeypotInput, setHoneypotInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingState, setPendingState] = useState<PendingWhatsappState | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen && pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, [isOpen]);

  const handleClose = useCallback(() => {
    setErrorMessage(null);
    onClose();
  }, [onClose]);

  const handleEaterSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (submitting) return;

      setSubmitting(true);
      setErrorMessage(null);

      try {
        const res = await fetch("/api/auth/whatsapp/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: phoneInput,
            fullName: nameInput.trim() || undefined,
            areaSlug: profile.areaSlug !== "all" ? profile.areaSlug : undefined,
            company_website: honeypotInput,
          }),
        });

        const payload = (await res.json()) as {
          ok?: boolean;
          data?: {
            verified?: boolean;
            verificationId?: string | null;
            nonce?: string | null;
            waVerifyUrl?: string | null;
            user?: PublicUserDTO | null;
          };
          error?: { message?: string };
        };

        if (!res.ok || !payload.ok || !payload.data) {
          setErrorMessage(
            payload.error?.message ??
              "Valid Bangladeshi WhatsApp number din (01XXXXXXXXX)."
          );
          return;
        }

        if (payload.data.verified && payload.data.user) {
          const verifiedUser = payload.data.user;
          identifyAnonymousUser(verifiedUser.id);
          onAuthChange(verifiedUser);
          setPendingState(null);
          return;
        }

        if (payload.data.verificationId && payload.data.nonce) {
          const verificationId = payload.data.verificationId;
          setPendingState({
            verificationId,
            nonce: payload.data.nonce,
            waVerifyUrl: payload.data.waVerifyUrl ?? null,
          });

          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
          }

          pollTimerRef.current = setInterval(async () => {
            try {
              const statusRes = await fetch(
                `/api/auth/whatsapp/status?verificationId=${encodeURIComponent(
                  verificationId
                )}`,
                { cache: "no-store" }
              );
              if (!statusRes.ok) return;
              const statusJson = (await statusRes.json()) as {
                ok?: boolean;
                data?: { status?: string; user?: PublicUserDTO | null };
              };
              if (statusJson.data?.status === "verified" && statusJson.data.user) {
                if (pollTimerRef.current) {
                  clearInterval(pollTimerRef.current);
                }
                identifyAnonymousUser(statusJson.data.user.id);
                onAuthChange(statusJson.data.user);
                setPendingState(null);
              }
            } catch {
              // Ignore transient network hiccups during polling.
            }
          }, 2200);
        }
      } catch {
        setErrorMessage("Network slow lagche, abar try korun.");
      } finally {
        setSubmitting(false);
      }
    },
    [honeypotInput, nameInput, onAuthChange, phoneInput, profile.areaSlug, submitting]
  );

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/me", { method: "DELETE" });
      onAuthChange(null);
      onClose();
    } catch {
      setErrorMessage("Could not log out right now. Try again.");
    } finally {
      setLoggingOut(false);
    }
  }, [loggingOut, onAuthChange, onClose]);

  return (
    <GlassSheet
      isOpen={isOpen}
      onClose={handleClose}
      title={authUser ? "You're in" : "Join HealthyKhai"}
      description={
        authUser
          ? "Apnar WhatsApp-verified account active ache, kitchen contacts ar reviews ready."
          : "Choose how you want to join HealthyKhai in Dhaka."
      }
    >
      {authUser ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-[20px] border border-[rgba(15,118,110,0.2)] bg-mint-soft/75 p-4">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-brand text-white">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base font-bold text-ink">
                {authUser.display_name || "Dhaka Foodie"}
              </p>
              <p className="text-xs font-medium text-emerald-badge">
                WhatsApp verified · Ready to unlock kitchens &amp; streaks
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href="/ojon"
              onClick={handleClose}
              className="flex min-h-[52px] items-center justify-between rounded-2xl border border-hairline bg-canvas px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle touch-manipulation"
            >
              <span>Open Ojon Profile</span>
              <Sparkles className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
            </Link>

            <Link
              href="/list-your-kitchen"
              onClick={handleClose}
              className="flex min-h-[52px] items-center justify-between rounded-2xl border border-hairline bg-canvas px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle touch-manipulation"
            >
              <span>Open a home kitchen</span>
              <ChefHat className="h-4 w-4 text-terracotta-ink" aria-hidden="true" />
            </Link>
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-hairline bg-surface px-4 py-2.5 text-sm font-semibold text-ink-secondary transition-colors hover:bg-subtle hover:text-ink disabled:opacity-60 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
          >
            {loggingOut ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Log out</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Two clear role cards: Eater & Home Kitchen (zero admin option) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setSelectedRole("eater")}
              aria-pressed={selectedRole === "eater"}
              data-testid="register-role-eater"
              className={`flex min-h-[88px] flex-col items-start justify-between rounded-[22px] border p-4 text-left transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${
                selectedRole === "eater"
                  ? "border-emerald-brand bg-mint-soft/75"
                  : "border-hairline bg-canvas hover:bg-subtle"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-ink">
                  Eater
                </span>
                <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold text-emerald-badge">
                  1-Tap WhatsApp
                </span>
              </div>
              <p className="mt-1.5 bangla-safe text-xs text-ink-secondary">
                Kitchen WhatsApp khulun, ar photo review diye onno buyers-der help korun.
              </p>
            </button>

            <Link
              href="/list-your-kitchen"
              onClick={onClose}
              data-testid="register-role-kitchen"
              className="flex min-h-[88px] flex-col items-start justify-between rounded-[22px] border border-[rgba(234,88,12,0.22)] bg-apricot-soft/70 p-4 text-left transition-colors hover:bg-apricot-soft touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-ink">
                  Home Kitchen
                </span>
                <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold text-terracotta-ink">
                  ৳0 Commission
                </span>
              </div>
              <p className="mt-1.5 bangla-safe text-xs text-ink-secondary">
                Bashay healthy meal banan? Direct buyers paben bKash/Nagad/COD-te, apply korun 2 minute-e.
              </p>
            </Link>
          </div>

          {selectedRole === "eater" ? (
            <form
              onSubmit={handleEaterSubmit}
              className="space-y-3 rounded-[22px] border border-hairline bg-canvas p-4"
            >
              <div>
                <label
                  htmlFor="register-whatsapp-phone"
                  className="block text-xs font-bold text-ink-secondary"
                >
                  WhatsApp Number (BD)
                </label>
                <input
                  id="register-whatsapp-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  placeholder="017XXXXXXXX…"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-2xl border border-hairline bg-surface px-3.5 text-base font-medium text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                />
              </div>

              <div>
                <label
                  htmlFor="register-display-name"
                  className="block text-xs font-bold text-ink-secondary"
                >
                  Nickname (Optional)
                </label>
                <input
                  id="register-display-name"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  placeholder="e.g. Rafi, Tanisha…"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-2xl border border-hairline bg-surface px-3.5 text-base font-medium text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                />
              </div>

              {/* Honeypot field for bot filtering */}
              <div hidden aria-hidden="true">
                <input
                  name="company_website"
                  type="text"
                  tabIndex={-1}
                  aria-hidden="true"
                  autoComplete="off"
                  value={honeypotInput}
                  onChange={(e) => setHoneypotInput(e.target.value)}
                />
              </div>

              {errorMessage ? (
                <p
                  role="alert"
                  className="bangla-safe rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger"
                >
                  {errorMessage}
                </p>
              ) : null}

              {pendingState ? (
                <div className="space-y-2.5 rounded-2xl border border-[rgba(15,118,110,0.2)] bg-mint-soft/60 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-badge">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {pendingState.waVerifyUrl
                        ? `Send verification code on WhatsApp: ${pendingState.nonce}`
                        : `Your verification code: ${pendingState.nonce}`}
                    </span>
                  </p>
                  {pendingState.waVerifyUrl ? (
                    <a
                      href={pendingState.waVerifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-deep"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Open WhatsApp to Verify</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <div className="space-y-2">
                      <p className="bangla-safe text-xs leading-relaxed text-ink-secondary">
                        Our official WhatsApp verification number is being connected right now. Save this code — you can browse kitchens, track calories, and check your Ojon target freely without signing up.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== "undefined" && navigator.clipboard) {
                            void navigator.clipboard.writeText(pendingState.nonce);
                          }
                        }}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-emerald-brand/30 bg-surface px-4 py-2 text-xs font-semibold text-emerald-badge hover:bg-subtle"
                      >
                        Copy Code ({pendingState.nonce})
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-deep disabled:opacity-60 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Verifying…</span>
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Continue with WhatsApp</span>
                  </>
                )}
              </button>
            </form>
          ) : null}
        </div>
      )}
    </GlassSheet>
  );
}
