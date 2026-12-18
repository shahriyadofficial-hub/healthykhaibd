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
import { MobileAppBar } from "@/components/MobileAppBar";
import { NotificationSheet } from "@/components/NotificationSheet";
import { TopNav } from "@/components/TopNav";
import type { PublicUserDTO } from "@/lib/supabase/types";
import { RegisterSheet } from "@/modules/auth/components/RegisterSheet";

export interface AppShellChromeProps {
  readonly children: ReactNode;
}

export function AppShellChrome({ children }: AppShellChromeProps) {
  const pathname = usePathname() ?? "/";
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");

  const [authUser, setAuthUser] = useState<PublicUserDTO | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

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
    window.addEventListener("hk-auth-changed", handleAuthChanged);
    return () => {
      active = false;
      window.removeEventListener("hk-auth-changed", handleAuthChanged);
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
      />

      {!isAdminRoute ? (
        <MobileAppBar onOpenNotifications={() => setNotificationsOpen(true)} />
      ) : null}

      <div
        className={
          isAdminRoute
            ? "pb-8"
            : "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10"
        }
      >
        {children}
      </div>

      {!isAdminRoute ? (
        <BottomNav
          isSignedIn={isSignedIn}
          isRegisterOpen={registerOpen}
          onOpenRegister={() => setRegisterOpen(true)}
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
