# Roadmap

> Purpose: phased plan from foundation to SaaS.

## Stack
**Next.js (App Router) + TypeScript + Tailwind CSS** — chosen at the start of Phase 1A. See `docs/ARCHITECTURE.md` for module breakdown.

## Phase 0 — Foundation ✅
**Goals:** lock product positioning, scope, and technical approach before code.
**Deliverables:**
- This documentation set (`README.md`, `docs/*`)
- Initial git repository

**Acceptance criteria:**
- All planning docs committed
- No app code present
- A new contributor can onboard from docs alone

## Phase 1 — Frontend MVP

### Phase 1A — Frontend shell ✅
**Goals:** stand up the app skeleton, marketing landing, and tool shell with no preview logic.
**Deliverables:**
- Next.js + TypeScript + Tailwind scaffold (App Router, `src/` layout)
- SEO-ready root layout and metadata
- Marketing landing page at `/` (hero, features, CTA)
- Tool shell page at `/app` (fixed 64px header, URL input placeholder, device toolbar placeholder, preview workspace empty state)
- Shared `SiteHeader`, `HeroSection`, `ToolShell` components
- `lib/constants.ts` with site + route constants
- Light theme only

**Acceptance criteria:**
- `npm run lint` and `npm run build` both succeed cleanly
- `/` renders the SEO landing page
- `/app` renders the tool shell with all placeholders, no functional iframe yet
- No backend, auth, or database

### Phase 1B — Preview engine ✅

### Phase 1C — Polish ✅
**Goals:** turn the working MVP into a more professional product experience without adding new features.
**Deliverables:**
- Visual hierarchy on `/app`: elevated control band wrapping URL input + toolbar; dotted-canvas workspace; `Tool` pill in the header
- URL input affordance: clear (×) button, example chip, action-oriented validation copy, pre-normalization (trim, strip control chars, auto-prepend `https://` for bare hostnames)
- Device toolbar: chips show dimensions inline, `N of M active` counter, category dividers, Reset button
- Device frame: redesigned title bar with SVG icons (reload, external), always-visible "Open in new tab", scale shown as a pill, dashed border on scaled frames, three-bar skeleton loader, alert-icon error block
- Landing SEO + structure: How it works, Use cases, FAQ sections; JSON-LD WebApplication; `metadataBase`; expanded keywords
- New `docs/QA_CHECKLIST.md` for manual smoke testing
- New `src/components/ui/Icon.tsx` inline-SVG registry (no new dependencies)
- Auto-prepend `https://` is a small behavior change from 1B; documented and verified

**Acceptance criteria:**
- `npm run lint` and `npm run build` both pass clean
- Every item in `docs/QA_CHECKLIST.md` is tickable (or has a documented deferral)
- No new dependencies in `package.json`
- Phase 1B behavior is preserved: device list, validation rules (plus new auto-prepend), iframe sandbox, scale formula, state machine, sync-scroll-not-implemented all unchanged
**Goals:** ship the core multi-device preview experience.
**Deliverables:**
- URL input with validation (public `http(s)`, reject localhost / private ranges)
- Device preset registry (small curated set; see ARCHITECTURE §3)
- Preview workspace rendering all active devices in iframes (responsive multi-column preview layout, flex-wrap)
- Per-frame viewport scaling so wide devices fit narrow viewports (CSS transform; see ARCHITECTURE §5.5)
- Empty / loading / error states with 10s timeout
- Per-frame reload

**Acceptance criteria:**
- A user can paste a public URL and see it across all presets within 5 seconds
- Sites that refuse embedding show a clear, actionable error state
- Works in the latest two stable Chromium versions
- No backend dependency

## Phase 2 — QA Features
**Goals:** make the tool useful for repeated, real QA work.
**Deliverables:**
- User-defined custom presets
- Per-frame and global reload
- URL history (session-scoped, no persistence yet)
- Keyboard shortcuts for common actions
- Polished error messaging (mixed content, X-Frame-Options, invalid URL, network)

**Acceptance criteria:**
- A QA user can run a multi-URL sweep without page reloads
- Custom presets persist for the session
- All known failure modes have distinct, actionable error states

## Phase 3 — Screenshots / Reports
**Goals:** turn the preview into an exportable artifact.
**Deliverables:**
- Backend service for headless screenshot capture
- Per-device screenshot export (PNG)
- Combined report export (PDF or single composite image)
- Rate limiting on the capture endpoint

**Acceptance criteria:**
- A user can export all active frames as a single report
- The capture endpoint is rate-limited and survives basic abuse
- Exports match the in-app preview within reasonable tolerance

## Phase 4 — SaaS Features
**Goals:** turn the tool into a product with accounts and persistence.
**Deliverables:**
- User accounts (sign-in)
- Saved projects / URL sets
- Share links for previews and reports
- Tiered plans (free / paid)
- Basic billing integration

**Acceptance criteria:**
- A signed-in user can save and revisit projects
- Share links render the same preview state for any visitor
- Billing flow is reliable end-to-end on a sandbox account
