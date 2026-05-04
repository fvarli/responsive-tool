const FAQ = [
  {
    q: "Do I need an account?",
    a: "No. Responsive Tool runs entirely in the browser. There's no sign-up, no login, and no saved state.",
  },
  {
    q: "Which URLs can I preview?",
    a: "Any publicly reachable http:// or https:// URL. Localhost, private network addresses, and .local domains are not supported because they can't be embedded from a public web app.",
  },
  {
    q: "Why does some site show as blank?",
    a: "Sites can opt out of being embedded by setting X-Frame-Options or a Content-Security-Policy frame-ancestors directive. Browsers honour those, and there's no way to bypass them client-side. Use the “Open in new tab” affordance on each frame as a fallback.",
  },
  {
    q: "What sizes are previewed?",
    a: "A small curated set: iPhone SE, iPhone 14 Pro, iPad portrait, and a 1280-pixel desktop viewport. You can toggle each one on or off.",
  },
  {
    q: "Can I preview localhost or behind-auth URLs?",
    a: "Not yet. The MVP only supports public URLs. Deploy to a preview URL or staging environment and paste that.",
  },
  {
    q: "Is this free?",
    a: "Yes — the MVP is free and runs in your browser with no backend cost on our side.",
  },
] as const;

export function FaqSection() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="border-t border-neutral-200 bg-white"
    >
      <div className="mx-auto max-w-3xl px-6 py-24">
        <div>
          <p className="text-sm font-medium uppercase tracking-wide text-neutral-500">
            FAQ
          </p>
          <h2
            id="faq-heading"
            className="mt-3 text-3xl font-semibold tracking-tight text-neutral-900"
          >
            Frequently asked questions
          </h2>
        </div>

        <dl className="mt-10 divide-y divide-neutral-200 border-y border-neutral-200">
          {FAQ.map((item) => (
            <div key={item.q} className="py-6">
              <dt className="text-base font-semibold text-neutral-900">
                {item.q}
              </dt>
              <dd className="mt-2 text-sm leading-6 text-neutral-600">
                {item.a}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
