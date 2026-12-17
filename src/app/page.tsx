/**
 * HealthyKhai (by Ojon) public home discovery entry page (`/`).
 * Renders the zero-login "Apnar Ojon Koto?" interactive weight dial hero (T-06)
 * alongside the Phase 1 Direct Kitchen Order disclaimer; T-07 attaches the ISR kitchen grid below.
 */
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { OjonHeroDial } from "@/modules/ojon-profile/components/OjonHeroDial";

export default function HomePage() {
  return (
    <main id="main-content" className="min-h-dvh bg-canvas">
      <OjonHeroDial />

      <section
        aria-label="Direct Kitchen Order Policy"
        className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6"
      >
        <DisclaimerBanner />
      </section>
    </main>
  );
}
