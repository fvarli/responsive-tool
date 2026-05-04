const STEPS = [
  {
    n: "01",
    title: "Paste a public URL",
    body: "Drop any https:// URL into the input on the tool page. No account, no install.",
  },
  {
    n: "02",
    title: "Preview across devices",
    body: "Mobile, tablet, and desktop frames render side-by-side at exact device pixel sizes.",
  },
  {
    n: "03",
    title: "Iterate quickly",
    body: "Tweak your site, click reload on a frame, and re-check. Toggle devices on or off any time.",
  },
] as const;

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="border-t border-neutral-200 bg-white"
    >
      <div className="mx-auto max-w-6xl px-6 py-24">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-500">
            How it works
          </p>
          <h2
            id="how-it-works-heading"
            className="mt-3 text-3xl font-semibold tracking-tight text-neutral-900"
          >
            From URL to multi-device preview in seconds
          </h2>
          <p className="mt-4 text-base leading-7 text-neutral-600">
            Responsive Tool runs entirely in your browser. There&apos;s no
            backend, no upload, and no setup — paste a public URL and you&apos;re
            previewing on three device classes at once.
          </p>
        </div>

        <ol className="mt-12 grid gap-8 sm:grid-cols-3">
          {STEPS.map((step) => (
            <li
              key={step.n}
              className="rounded-lg border border-neutral-200 bg-white p-8"
            >
              <span className="inline-flex h-8 items-center rounded-full bg-neutral-900 px-3 font-mono text-xs font-medium text-white">
                {step.n}
              </span>
              <h3 className="mt-5 text-lg font-semibold text-neutral-900">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-neutral-600">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
