/**
 * Reusable PWA install prompt card (`InstallAppCard`).
 * Captures Chromium `beforeinstallprompt`, offers guided Add-to-Home-Screen steps
 * on Safari mobile browsers, and hides automatically inside standalone PWAs or FB/IG in-app WebViews.
 */
"use client";

import { Download, Share, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: readonly string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

const emptySubscribe = () => () => {};

function useIsMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

type InstallEnvironment = {
  isStandalone: boolean;
  isInAppBrowser: boolean;
  isIosSafari: boolean;
};

function detectInstallEnvironment(): InstallEnvironment {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { isStandalone: false, isInAppBrowser: false, isIosSafari: false };
  }
  const ua = navigator.userAgent || "";
  const isInAppBrowser = /FBAN|FBAV|Instagram/i.test(ua);
  const standaloneMedia =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const navigatorStandalone =
    "standalone" in navigator &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const isStandalone = standaloneMedia || navigatorStandalone;
  const isIosDevice = /iPad|iPhone|iPod/i.test(ua);
  const isSafariEngine = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);

  return {
    isStandalone,
    isInAppBrowser,
    isIosSafari: isIosDevice && isSafariEngine,
  };
}

export interface InstallAppCardProps {
  className?: string;
}

/**
 * Displays a clean 1-tap PWA install card or mobile Share -> Add to Home Screen instructions.
 */
export function InstallAppCard({ className = "" }: InstallAppCardProps) {
  const isMounted = useIsMounted();
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installState, setInstallState] = useState<
    "idle" | "prompting" | "installed" | "dismissed"
  >("idle");

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setInstallState("installed");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallClick = useCallback(async () => {
    if (!deferredPrompt) return;
    setInstallState("prompting");
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setInstallState(choice.outcome === "accepted" ? "installed" : "dismissed");
      setDeferredPrompt(null);
    } catch {
      setInstallState("idle");
    }
  }, [deferredPrompt]);

  if (!isMounted) {
    return null;
  }

  const env = detectInstallEnvironment();
  if (env.isStandalone || env.isInAppBrowser || installState === "installed") {
    return null;
  }

  // Only render on Chromium when prompt is captured, or on mobile Safari where manual Add to Home Screen applies.
  if (!deferredPrompt && !env.isIosSafari) {
    return (
      <div
        className={`rounded-[22px] border border-[rgba(17,24,21,0.08)] bg-surface p-4 ${className}`}
      >
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-mint-soft text-emerald-brand">
            <Smartphone className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-sm font-bold text-ink">
              Install HealthyKhai App
            </h3>
            <p className="mt-1 bangla-safe text-xs text-ink-secondary">
              Browser menu theke &ldquo;Add to Home screen&rdquo; ba &ldquo;Install app&rdquo;
              tap korlei 1-tap Dhaka kitchen access paben — zero Play Store storage.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-[22px] border border-[rgba(15,118,110,0.18)] bg-mint-soft/55 p-4 ${className}`}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-surface text-emerald-brand shadow-xs">
          <Download className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-sm font-bold text-ink">
            Install HealthyKhai
          </h3>
          {deferredPrompt ? (
            <>
              <p className="mt-1 bangla-safe text-xs text-ink-secondary">
                Home screen-e pin kore rakho — 1 tap-e Khujo, streaks, ar Calorie
                tracker khulbe.
              </p>
              <button
                type="button"
                disabled={installState === "prompting"}
                onClick={handleInstallClick}
                className="mt-3 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-semibold text-surface transition-colors duration-150 hover:bg-emerald-deep disabled:opacity-60 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Install HealthyKhai</span>
              </button>
            </>
          ) : (
            <div className="mt-1.5 space-y-1 bangla-safe text-xs text-ink-secondary">
              <p className="flex items-center gap-1.5">
                <Share className="h-3.5 w-3.5 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>
                  1. Tap the <strong>Share</strong> icon in your browser bar.
                </span>
              </p>
              <p>
                2. Choose <strong>Add to Home Screen</strong> to lock in instant launch.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
