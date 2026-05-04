import Link from "next/link";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { HeroSection } from "@/components/marketing/HeroSection";
import { HowItWorksSection } from "@/components/marketing/HowItWorksSection";
import { UseCasesSection } from "@/components/marketing/UseCasesSection";
import { FaqSection } from "@/components/marketing/FaqSection";
import { ROUTES, SITE, SITE_URL } from "@/lib/constants";

const FEATURES = [
  {
    title: "Preview across devices",
    body: "Render any public URL inside multiple device-sized viewports at once — mobile, tablet, and desktop side-by-side.",
  },
  {
    title: "Test public URLs",
    body: "Paste a public https:// URL. No deployment integrations, no setup, no account.",
  },
  {
    title: "Built for developers, designers, agencies",
    body: "A fast checkpoint for QA, design review, and client presentations — without leaving the browser.",
  },
] as const;

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE.name,
  description: SITE.description,
  url: SITE_URL,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires a modern Chromium- or Firefox-based browser.",
  offers: {
    "@type": "Offer",
    price: 0,
    priceCurrency: "USD",
  },
};

export default function HomePage() {
  return (
    <>
      <SiteHeader variant="marketing" />
      <main className="flex-1">
        <HeroSection />

        <HowItWorksSection />

        <section
          id="features"
          aria-labelledby="features-heading"
          className="border-t border-neutral-200 bg-neutral-50"
        >
          <div className="mx-auto max-w-6xl px-6 py-24">
            <h2 id="features-heading" className="sr-only">
              Features
            </h2>
            <div className="grid gap-8 sm:grid-cols-3">
              {FEATURES.map((f) => (
                <article
                  key={f.title}
                  className="rounded-lg border border-neutral-200 bg-white p-8 transition-colors hover:border-neutral-300"
                >
                  <h3 className="text-lg font-semibold text-neutral-900">
                    {f.title}
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-neutral-600">
                    {f.body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <UseCasesSection />

        <FaqSection />

        <section
          aria-labelledby="cta-heading"
          className="border-t border-neutral-200 bg-neutral-50"
        >
          <div className="mx-auto max-w-6xl px-6 py-16 text-center">
            <h2
              id="cta-heading"
              className="text-2xl font-semibold tracking-tight text-neutral-900"
            >
              Ready to check your site at every size?
            </h2>
            <p className="mt-3 text-neutral-600">
              Open the tool and paste a public URL — that&apos;s it.
            </p>
            <div className="mt-8">
              <Link
                href={ROUTES.app}
                className="inline-flex h-11 items-center rounded-md bg-neutral-900 px-6 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
              >
                Open the tool
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-neutral-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-8 text-sm text-neutral-500">
          © Responsive Tool. Documentation lives in{" "}
          <code className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-700">
            /docs
          </code>
          .
        </div>
      </footer>

      <script
        type="application/ld+json"
        // JSON.stringify produces ASCII-safe output for our content.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />
    </>
  );
}
