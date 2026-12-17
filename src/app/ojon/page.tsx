/**
 * Zero-wall public `/ojon` Server Component (`revalidate = 300`).
 * Renders the Gen-Z Dhaka Banglish Ojon Habit Quiz, Apple Health `<MacroRing />`,
 * dynamically loaded `9:16` Story Card PNG exporter, and optional WhatsApp cloud sync
 * without any forced login wall.
 *
 * Implements docs/02-PRD.md (Story 1.2), docs/01-BRANDING-DESIGN.md (§5.2), and AGENTS.md (§1.2).
 */
import type { Metadata } from "next";

import { OjonProfilePageClient } from "@/modules/ojon-profile/components/OjonProfilePageClient";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Ojon Habit Check & Shareable Dhaka Health Score",
  description:
    "Take the 5-tap Banglish habit check (screen time, push-ups, cha cups, sleep, water), see your 0-100 Ojon Score & Dhaka archetype, and download a zero-PII 9:16 Story PNG.",
};

export default function OjonPage() {
  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      <OjonProfilePageClient />
    </main>
  );
}
