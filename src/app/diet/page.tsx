/**
 * Zero-wall public `/diet` Server Component (`revalidate = 300`).
 * Loads active public Dhaka kitchens (`PublicKitchenDTO` — strictly zero phone/contact leakage)
 * and Dhaka neighborhoods in parallel, then renders the 3-tab `<DietPageClient />` shell
 * with Option 1 (`UploadDietTab`) and Option 2 (`SmartDietBuilder` in `builderSlot`)
 * plus the Phase 1 Direct Kitchen Order disclaimer.
 * Implements docs/02-PRD.md (Stories 5.1–5.2), docs/03-TRD.md (§2, §5), and AGENTS.md (§1.1–§1.2, §4.1).
 */
import type { Metadata } from "next";

import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { DietPageClient } from "@/modules/diet-engine/components/DietPageClient";
import { SmartDietBuilder } from "@/modules/diet-engine/components/SmartDietBuilder";
import { listActiveAreas, listPublicKitchens } from "@/modules/kitchens/service";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Diet Plan & Dhaka Kitchen Matcher",
  description:
    "Upload your doctor or coach diet chart privately, match meal tags to nearby Dhaka healthy home kitchens instantly, or explore free Deshi blueprints and vetted coaches.",
};

export default async function DietPage() {
  const [kitchens, areas] = await Promise.all([
    listPublicKitchens(),
    listActiveAreas(),
  ]);

  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      <DietPageClient
        initialKitchens={kitchens}
        areas={areas}
        builderSlot={<SmartDietBuilder kitchens={kitchens} areas={areas} />}
      />

      <section
        aria-label="Direct Kitchen Order Policy"
        className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6"
      >
        <DisclaimerBanner />
      </section>
    </main>
  );
}
