/**
 * App Router route-transition template (`src/app/template.tsx`).
 * Remounts on every page navigation so switching between Khaoa, Adda, My Ojon,
 * kitchens, calories, diet, and privacy glides smoothly without layout shift.
 */
import type { ReactNode } from "react";

export default function AppTemplate({ children }: { children: ReactNode }) {
  return <div className="animate-page-enter">{children}</div>;
}
