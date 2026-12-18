/**
 * Zero-wall public `/ojon` Server Component (`revalidate = 300`).
 * Renders the personal `Ojon Profile` lifestyle hub: progressive single-question
 * biometric & dietary sheets, 5-streak check-ins, Weight Journey SVG sparkline,
 * 5-tap Banglish Habit Quiz, 9:16 Story PNG exporter, and optional WhatsApp cloud sync.
 */
import type { Metadata } from "next";

import { OjonProfilePageClient } from "@/modules/ojon-profile/components/OjonProfilePageClient";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Ojon Profile — Personal Targets, Streaks & Dhaka Health Score",
  description:
    "Manage your Ojon Profile, answer optional lifestyle questions, track daily meal and protein streaks, view your weight journey, and export your zero-PII 9:16 Dhaka Story PNG.",
};

export default function OjonPage() {
  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      <OjonProfilePageClient />
    </main>
  );
}
