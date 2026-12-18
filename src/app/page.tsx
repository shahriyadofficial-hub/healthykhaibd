/**
 * HealthyKhai (by Ojon) picture-first `Khao` discovery home page (`/`).
 * Runs with 5-minute ISR (`revalidate = 300`), loading active public dishes, kitchens,
 * and Dhaka neighborhoods in parallel via `src/modules/kitchens/service.ts` (strictly
 * explicit public projections, zero phone/contact exposure) alongside first-visit
 * `IntroExperience` and the Phase 1 Direct Kitchen Order disclaimer.
 */
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { KhaoHome } from "@/modules/kitchens/components/KhaoHome";
import {
  listActiveAreas,
  listPublicDishFeed,
  listPublicKitchens,
} from "@/modules/kitchens/service";
import { AskOjonBar } from "@/modules/ojon-profile/components/AskOjonBar";
import { IntroExperience } from "@/modules/ojon-profile/components/IntroExperience";

export const revalidate = 300;

export default async function HomePage() {
  const [dishes, kitchens, areas] = await Promise.all([
    listPublicDishFeed(),
    listPublicKitchens(),
    listActiveAreas(),
  ]);

  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      <IntroExperience />

      <KhaoHome
        initialDishes={dishes}
        initialKitchens={kitchens}
        areas={areas}
        askBarSlot={<AskOjonBar />}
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
