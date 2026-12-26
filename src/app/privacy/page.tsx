/**
 * Product-specific Privacy Policy page for HealthyKhai (by Ojon).
 * Covers actual Phase 1 data handling: WhatsApp verification, contact reveal logs,
 * ephemeral Adda rooms, receipt uploads with EXIF stripping, and zero payment escrow.
 */
import type { Metadata } from "next";
import Link from "next/link";

import { ArrowLeftIcon, ShieldIcon } from "@/components/icons";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How HealthyKhai (by Ojon) handles your WhatsApp verification, kitchen contact reveals, meal reviews, receipt uploads, and ephemeral Adda sessions.",
};

interface PolicySection {
  readonly id: string;
  readonly heading: string;
  readonly body: readonly string[];
}

function resolvePrivacyContact(): { number: string | null; label: string } {
  const raw = (
    process.env.OFFICIAL_WHATSAPP_NUMBER ??
    process.env.NEXT_PUBLIC_OFFICIAL_WHATSAPP_NUMBER ??
    ""
  ).trim();
  if (raw && !raw.includes("TBD") && !raw.startsWith("[")) {
    return { number: raw, label: raw };
  }
  return {
    number: null,
    label: "our official WhatsApp support channel (publishing ahead of launch)",
  };
}

function buildSections(contactLabel: string): readonly PolicySection[] {
  return [
    {
      id: "overview",
      heading: "1. What HealthyKhai collects",
      body: [
        "You can browse Dhaka neighborhoods, kitchens, menus, calorie references, and diet previews without creating an account.",
        "We only ask for your WhatsApp phone number when you unlock a kitchen contact, submit a verified meal review, save a cloud diet plan, or request a HealthyWallet redemption. Numbers are normalized to the Bangladeshi format (+8801XXXXXXXXX) so duplicate accounts and spam stays out.",
      ],
    },
    {
      id: "contact-reveals",
      heading: "2. Kitchen contacts and direct orders",
      body: [
        "Kitchen and coach phone numbers are never exposed publicly in page HTML before you tap Reveal. Each reveal logs a timestamped lead event tied to your verified session so kitchens know which inquiries came from HealthyKhai.",
        "Phase 1 has zero cart checkout, zero delivery tracking, and zero payment escrow. Payments happen directly between you and the kitchen via bKash, Nagad, or cash on delivery. HealthyKhai never stores your bKash PIN, card details, or bank account credentials.",
      ],
    },
    {
      id: "reviews-and-receipts",
      heading: "3. Meal photos, receipts, and EXIF stripping",
      body: [
        "When you upload a meal photo or payment receipt for a review, EXIF metadata (such as GPS location and camera details) is stripped on your device before upload and re-checked on the server.",
        "Receipts and private user diet plan files live in a private storage bucket and are accessed only through short-lived (60-second) signed links for you and our moderation team.",
      ],
    },
    {
      id: "adda",
      heading: "4. Anonymous Adda and local preferences",
      body: [
        "Adda sessions are ephemeral and intended for adults (18+). Leaving a room clears the conversation rather than building a permanent public chat history.",
        "Your selected Dhaka neighborhood, theme preference (light or dark), and guest Ojon profile values (weight, goal, and daily calorie logs before sign-in) are stored locally in your browser via localStorage.",
      ],
    },
    {
      id: "retention",
      heading: "5. Wallet ledger and data retention",
      body: [
        "HealthyWallet reward credits and redemptions are recorded in an append-only ledger to prevent fraud and keep balances auditable.",
        `To request deletion of your account data or withdraw a kitchen listing, message ${contactLabel}.`,
      ],
    },
  ];
}

export default function PrivacyPage() {
  const contact = resolvePrivacyContact();
  const SECTIONS = buildSections(contact.label);
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12"
    >
      <Link
        href="/"
        className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-1 text-sm font-medium text-ink-secondary transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
      >
        <ArrowLeftIcon size={16} />
        <span>Back to Khawa</span>
      </Link>

      <header className="card-organic mt-4 rounded-3xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-mint-soft px-3.5 py-1 text-xs font-semibold text-emerald-badge">
          <ShieldIcon size={14} />
          <span>Data handling notice</span>
        </div>

        <h1 className="font-phunky mt-4 text-3xl font-semibold text-ink sm:text-4xl">
          Privacy Policy
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-ink-secondary sm:text-base">
          HealthyKhai (by Ojon) keeps data collection narrow and practical. Here
          is exactly what we store, why we store it, and what stays strictly on
          your phone.
        </p>

        <p className="tnum mt-4 text-xs font-medium text-ink-muted">
          Effective date: December 24, 2026
          {contact.number ? ` · Support: ${contact.number}` : ""}
        </p>
      </header>

      <div className="mt-6 flex flex-col gap-4">
        {SECTIONS.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`privacy-${section.id}`}
            className="card-organic rounded-3xl p-5 sm:p-6"
          >
            <h2
              id={`privacy-${section.id}`}
              className="font-display text-lg font-semibold text-ink sm:text-xl"
            >
              {section.heading}
            </h2>
            <div className="mt-2.5 flex flex-col gap-2.5 text-sm leading-relaxed text-ink-secondary sm:text-[15px]">
              {section.body.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
