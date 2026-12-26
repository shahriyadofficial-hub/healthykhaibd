/**
 * Client navigation & sheet coordinator wrapping the App Router tree.
 * Manages `/api/auth/me` session status (updating `Join` -> `Account`), `RegisterSheet`,
 * `NotificationSheet`, `MobileAppBar`, `TopNav`, and `BottomNav`, while hiding mobile
 * consumer chrome on `/admin`.
 */
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { BottomNav } from "@/components/BottomNav";
import { FitGuide, isFitGuideRoute } from "@/components/FitGuide";
import { MobileAppBar } from "@/components/MobileAppBar";
import { NotificationSheet } from "@/components/NotificationSheet";
import { TopNav } from "@/components/TopNav";
import type { PublicUserDTO } from "@/lib/supabase/types";
import { RegisterSheet } from "@/modules/auth/components/RegisterSheet";
import { useTodayCalorieProgress } from "@/modules/calories/local-log-store";
import { useOjonProfile } from "@/modules/ojon-profile/store";
import { checkInStreak, useOjonStreaks } from "@/modules/ojon-profile/streak-store";

export interface AppShellChromeProps {
  readonly children: ReactNode;
}

export function AppShellChrome({ children }: AppShellChromeProps) {
  const pathname = usePathname() ?? "/";
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isKitchenDetailRoute = pathname.startsWith("/kitchen/");
  const showFitGuide = isFitGuideRoute(pathname);

  const [authUser, setAuthUser] = useState<PublicUserDTO | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { targets } = useOjonProfile();
  const { kcalLogged, proteinG } = useTodayCalorieProgress(targets.kcalTarget);
  const { topStreak, auraPoints, hasUnreadNudges } = useOjonStreaks();

  useEffect(() => {
    if (kcalLogged > 0) {
      checkInStreak("log_lock_in");
    }
    if (targets.proteinTargetG > 0 && proteinG >= targets.proteinTargetG * 0.85) {
      checkInStreak("protein_era");
    }
  }, [kcalLogged, proteinG, targets.proteinTargetG]);

  useEffect(() => {
    let active = true;

    const loadAuth = async () => {
      try {
        const res = await fetch("/api/auth/me", {
          credentials: "include",
          cache: "no-store",
        });
        if (!active) return;
        if (!res.ok) {
          setAuthUser(null);
          return;
        }
        const payload = (await res.json()) as {
          ok?: boolean;
          data?: { authenticated?: boolean; user?: PublicUserDTO | null };
        };
        if (!active) return;
        if (payload.ok && payload.data?.authenticated && payload.data.user) {
          setAuthUser(payload.data.user);
        } else {
          setAuthUser(null);
        }
      } catch {
        // Guest fallback; never block shell rendering.
      }
    };

    void loadAuth();
    const handleAuthChanged = () => {
      void loadAuth();
    };
    const handleOpenRegister = () => {
      setRegisterOpen(true);
    };
    window.addEventListener("hk-auth-changed", handleAuthChanged);
    window.addEventListener("hk-open-register", handleOpenRegister);
    return () => {
      active = false;
      window.removeEventListener("hk-auth-changed", handleAuthChanged);
      window.removeEventListener("hk-open-register", handleOpenRegister);
    };
  }, []);

  const isSignedIn = Boolean(authUser);

  return (
    <>
      <TopNav
        isSignedIn={isSignedIn}
        isRegisterOpen={registerOpen}
        onOpenRegister={() => setRegisterOpen(true)}
        onOpenNotifications={() => setNotificationsOpen(true)}
        streakCount={topStreak}
        hasUnreadNudges={hasUnreadNudges}
      />

      {!isAdminRoute ? (
        <MobileAppBar
          onOpenNotifications={() => setNotificationsOpen(true)}
          streakCount={topStreak}
          auraPoints={auraPoints}
          hasUnreadNudges={hasUnreadNudges}
        />
      ) : null}

      <div
        className={
          isAdminRoute
            ? "pb-8"
            : "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10"
        }
      >
        {children}
        {showFitGuide ? <FitGuide /> : null}
      </div>

      {!isAdminRoute && !isKitchenDetailRoute ? (
        <BottomNav
          isSignedIn={isSignedIn}
          isRegisterOpen={registerOpen}
          onOpenRegister={() => setRegisterOpen(true)}
          streakCount={topStreak}
        />
      ) : null}

      <RegisterSheet
        isOpen={registerOpen}
        onClose={() => setRegisterOpen(false)}
        authUser={authUser}
        onAuthChange={(nextUser) => {
          setAuthUser(nextUser);
        }}
      />

      <NotificationSheet
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
    </>
  );
}
