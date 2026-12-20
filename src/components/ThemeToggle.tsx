/**
 * Accessible 44x44px Light/Dark mode toggle button (`ThemeToggle`) for `TopNav` and `MobileAppBar`.
 */
"use client";

import { useTheme } from "@/components/ThemeProvider";
import { MoonIcon, SunIcon } from "@/components/icons";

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
      className={`inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-hairline bg-canvas text-ink transition-colors hover:bg-subtle touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand ${className}`}
    >
      {isDark ? (
        <SunIcon size={18} className="text-turmeric" />
      ) : (
        <MoonIcon size={18} />
      )}
    </button>
  );
}
