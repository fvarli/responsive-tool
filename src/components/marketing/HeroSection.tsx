import Link from "next/link";
import { ROUTES } from "@/lib/constants";

export function HeroSection() {
  return (
    <section className="border-b border-neutral-200 bg-gradient-to-b from-white to-neutral-50">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="max-w-3xl">
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-500">
            Responsive Tool
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-neutral-900 sm:text-5xl">
            Responsive testing for modern websites
          </h1>
          <p className="mt-6 text-lg leading-8 text-neutral-600">
            Paste any public URL and preview it side-by-side across desktop,
            tablet, and mobile viewport sizes. No install, no account — just
            fast cross-device review.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href={ROUTES.app}
              className="inline-flex h-11 items-center rounded-md bg-neutral-900 px-6 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
            >
              Open the tool
            </Link>
            <a
              href="#features"
              className="text-sm font-medium text-neutral-700 transition-colors hover:text-neutral-900"
            >
              See features →
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
