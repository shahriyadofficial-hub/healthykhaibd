/**
 * HealthyKhai (by Ojon) picture-first `Khao` discovery home page (`/`).
 * Runs with 5-minute ISR (`revalidate = 300`), loading active public dishes, kitchens,
 * and Dhaka neighborhoods in parallel via `src/modules/kitchens/service.ts` (strictly
 * explicit public projections, zero phone/contact exposure) alongside first-visit
 * `IntroExperience` and the Phase 1 Direct Kitchen Order disclaimer.
 */
import Link from "next/link";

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
    <main id="main-content" className="min-h-dvh">
      <IntroExperience />

      <KhaoHome
        initialDishes={dishes}
        initialKitchens={kitchens}
        areas={areas}
        askBarSlot={<AskOjonBar />}
      />

      <footer className="mx-auto mt-10 flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-hairline px-4 py-6 text-xs font-medium text-ink-muted sm:px-6">
        <span className="font-phunky font-semibold text-ink-secondary">
          Healthy Khai
        </span>
        <a
          href="https://www.facebook.com/healthykhaibd"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-ink"
        >
          Facebook
        </a>
        <Link href="/privacy" className="hover:text-ink">
          Privacy Policy
        </Link>
      </footer>
    </main>
  );
}
