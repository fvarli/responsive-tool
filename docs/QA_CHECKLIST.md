# QA Checklist

> Purpose: manual verification list run before any phase is marked ✅. Pair this with `npm run lint` and `npm run build` — those catch code-level issues; this catches behavior.

Use it like a smoke test: tick each item against `npm run dev` (default `http://localhost:3000`) in the latest stable Chromium. Note any divergence.

## URL validation (`/app`)
- [ ] Empty submit → "Enter a URL to preview."
- [ ] `not a url` → "That URL doesn't look right…"
- [ ] `ftp://example.com` → "Only http:// and https:// URLs can be previewed."
- [ ] `javascript:alert(1)` → same scheme rejection
- [ ] `localhost`, `localhost:3000`, `http://localhost` → localhost rejection
- [ ] `127.0.0.1`, `0.0.0.0`, `::1` → loopback rejection
- [ ] `192.168.1.1`, `10.0.0.1`, `172.20.0.1` → private-range rejection
- [ ] `169.254.1.1`, `https://[fe80::1]` → link-local rejection
- [ ] `mysite.local` → `.local` rejection
- [ ] `example.com` (no scheme) → auto-prepended to `https://example.com` and previewed
- [ ] Pasted URL with leading/trailing whitespace or stray tabs → trimmed and previewed
- [ ] Clear button (×) appears when input has text; clicking it empties + dismisses any error
- [ ] Example chip ("Try https://example.com") appears only when input is empty and no error; clicking it submits

## Happy path
- [ ] `https://example.com` renders 4 frames: iPhone SE, iPhone 14 Pro, iPad, Desktop 1280
- [ ] Each frame's title bar shows `Name`, `W×H`, and (for Desktop 1280 on a typical laptop) a `0.NN×` pill
- [ ] Always-visible "Open in new tab" link in each frame's title bar opens the URL in a new tab

## Reload
- [ ] Per-frame reload button on a single frame remounts only that frame (skeleton appears, then loads)
- [ ] Submitting the same URL again reloads all frames

## Device toolbar
- [ ] Counter reads `4 of 4 active` initially
- [ ] Each chip shows `Name W×H`
- [ ] Toggling a chip off removes its frame from the workspace; counter decrements
- [ ] When only one chip is active, that chip is disabled with a tooltip; counter shows the lock reason on hover
- [ ] **Reset** button is disabled when all 4 are active; otherwise it restores all 4 with one click

## Auto-scaling
- [ ] On a wide window (≥1700px) Desktop 1280 renders at 1× (no pill)
- [ ] On a typical laptop (~1280–1366px window) Desktop 1280 renders at <1× (pill visible)
- [ ] Resizing the browser narrower live-updates each frame's scale; pill appears/disappears as needed
- [ ] Scaled frames have a **dashed** outer border; unscaled frames have a **solid** border
- [ ] Scrolling inside the iframe still works; no double scrollbars
- [ ] Page itself does not gain a horizontal scrollbar at any common viewport size

## Error paths
- [ ] Unreachable host (e.g., `https://this-host-definitely-does-not-exist.example`) → after 10s the frame shows the error block (alert icon, "Couldn't load this preview", Retry + Open in new tab)
- [ ] Header-blocked site (e.g., `https://www.google.com`) → frame shows the browser's refusal page **inside** the iframe; the error block does **not** appear (this is a known limitation; documented in ARCHITECTURE §7). The "Open in new tab" link in the title bar is the escape hatch.
- [ ] Retry on the error block re-attempts the load

## Marketing landing (`/`)
- [ ] H1 reads "Responsive testing for modern websites"; appears exactly once on the page
- [ ] Subhead mentions desktop, tablet, mobile naturally
- [ ] "How it works" section visible with three numbered steps
- [ ] "Built for" section visible with four persona cards
- [ ] FAQ section uses `<dl>`/`<dt>`/`<dd>` (visible "Frequently asked questions" heading)
- [ ] CTA buttons in hero, header, and footer all link to `/app`
- [ ] View source: a single `<script type="application/ld+json">` is present with `WebApplication` schema

## Accessibility
- [ ] Tab order on `/app`: URL input → Clear button (when present) → Preview → device chips → Reset → frame controls (Open / Reload)
- [ ] Visible focus rings on all interactive elements
- [ ] Validation errors announce via `role="alert"`
- [ ] Loading skeletons announce via `aria-live="polite"`
- [ ] Scaled-frame pill is described to assistive tech via `aria-describedby`

## Responsive (the tool itself)
- [ ] At 1280px viewport: input + toolbar fit on one row each; workspace usable
- [ ] At 1024px: toolbar wraps gracefully; URL input remains primary
- [ ] At 768px: toolbar wraps further; chips become a horizontally scrollable group
- [ ] At 375px: layout stacks; tool is functional for spot-checks (mobile is not the primary target)

## Cross-browser
- [ ] Chromium (latest) — all of the above
- [ ] Firefox (latest) — all of the above; note any visual divergence (especially `backdrop-blur` and `radial-gradient` rendering)

---
**Sign-off:** before marking a phase ✅ in `docs/ROADMAP.md`, the engineer running QA pastes the date and a note of any items that failed (and a tracking issue / follow-up). Items requiring real-device testing or external hosts may be deferred with a note.
