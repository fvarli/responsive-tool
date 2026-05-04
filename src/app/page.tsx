import Link from "next/link";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { HeroSection } from "@/components/marketing/HeroSection";
import { ROUTES } from "@/lib/constants";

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

export default function HomePage() {
  return (
    <>
      <SiteHeader variant="marketing" />
      <main className="flex-1">
        <HeroSection />

        <section id="features" className="bg-white">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <h2 className="sr-only">Features</h2>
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

        <section className="border-t border-neutral-200 bg-neutral-50">
          <div className="mx-auto max-w-6xl px-6 py-16 text-center">
            <h2 className="text-2xl font-semibold tracking-tight text-neutral-900">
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
    </>
  );
}
