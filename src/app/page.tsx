/**
 * HealthyKhai (by Ojon) public home discovery entry page (`/`).
 * Runs with 5-minute ISR (`revalidate = 300`), loading active public kitchens and Dhaka
 * neighborhoods in parallel via `src/modules/kitchens/service.ts` (strictly `PublicKitchenDTO`
 * with zero phone/contact exposure) before rendering the Ojon hero dial, live kitchen explorer,
 * and Phase 1 Direct Kitchen Order disclaimer (`docs/02-PRD.md` Story 2.1, `docs/03-TRD.md` §5).
 */
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { KitchenExplorer } from "@/modules/kitchens/components/KitchenExplorer";
import { listActiveAreas, listPublicKitchens } from "@/modules/kitchens/service";
import { OjonHeroDial } from "@/modules/ojon-profile/components/OjonHeroDial";

export const revalidate = 300;

export default async function HomePage() {
  const [kitchens, areas] = await Promise.all([
    listPublicKitchens(),
    listActiveAreas(),
  ]);

  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      <OjonHeroDial />

      <KitchenExplorer initialKitchens={kitchens} areas={areas} />

      <section
        aria-label="Direct Kitchen Order Policy"
        className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6"
      >
        <DisclaimerBanner />
      </section>
    </main>
  );
}
