/**
 * Zero-wall public `/adda` Server Component.
 * Ephemeral Dhaka health/food/fitness stranger chat inspired by `twostrangers.bd`
 * with no login required, no saved chat history, gradual profile questions,
 * percentage match scoring, and mutual Buddy + Goal Share controls.
 */
import type { Metadata } from "next";

import { AddaClient } from "@/modules/adda/components/AddaClient";

export const metadata: Metadata = {
  title: "Adda: Anonymous Bangladesh Health & Food Chat | HealthyKhai",
  description:
    "Chat anonymously with health, food, and fitness-minded strangers across Bangladesh. No login, no chat history: answer a couple questions to get a HealthBuddy match percentage.",
};

export default function AddaPage() {
  return (
    <main id="main-content" className="min-h-dvh">
      <AddaClient />
    </main>
  );
}
