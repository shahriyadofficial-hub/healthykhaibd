/**
 * Accessible 44x44px Light/Dark mode toggle button (`ThemeToggle`) for `TopNav` and `MobileAppBar`.
 */
"use client";

import { Moon, Sun } from "lucide-react";

import { useTheme } from "@/components/ThemeProvider";

export interface ThemeToggleProps {
  readonly className?: string;
}

export function ThemeToggle({ className = "" }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      data-testid="theme-toggle-btn"
      className={`inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-hairline bg-surface text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-turmeric" strokeWidth={1.85} aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
      )}
    </button>
  );
}
