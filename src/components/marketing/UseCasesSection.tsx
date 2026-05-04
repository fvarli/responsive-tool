const USE_CASES = [
  {
    role: "Frontend developers",
    body: "Verify your responsive layouts at real device widths during development without resizing the browser dozens of times.",
  },
  {
    role: "Designers",
    body: "Sanity-check breakpoints in a real browser environment, not just the design canvas.",
  },
  {
    role: "QA engineers",
    body: "Run quick visual sweeps across mobile, tablet, and desktop sizes when you spot a regression.",
  },
  {
    role: "Agencies & freelancers",
    body: "Show clients responsive work in real time without a screen-share or a deployed staging URL.",
  },
] as const;

export function UseCasesSection() {
  return (
    <section
      id="use-cases"
      aria-labelledby="use-cases-heading"
      className="border-t border-neutral-200 bg-neutral-50"
    >
      <div className="mx-auto max-w-6xl px-6 py-24">
        <div className="max-w-2xl">
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-500">
            Built for
          </p>
          <h2
            id="use-cases-heading"
            className="mt-3 text-3xl font-semibold tracking-tight text-neutral-900"
          >
            Anyone who ships responsive web pages
          </h2>
        </div>

        <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {USE_CASES.map((u) => (
            <article
              key={u.role}
              className="rounded-lg border border-neutral-200 bg-white p-6"
            >
              <h3 className="text-base font-semibold text-neutral-900">
                {u.role}
              </h3>
              <p className="mt-3 text-sm leading-6 text-neutral-600">
                {u.body}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
