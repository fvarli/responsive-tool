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

## Phase 2 — QA Companion
**Goals:** make the tool useful for repeated, real QA work without crossing into backend territory. Sub-phased by ascending risk.

### Phase 2A — Recent URLs + localhost dev-mode bypass ✅
**Goals:** persistent recent-URL memory and a scoped localhost relaxation when the tool itself is running locally. Proves the localStorage pattern that 2B will reuse.
**Deliverables:**
- `src/lib/recentUrls.ts` — versioned localStorage wrapper (`responsive-tool:recent-urls:v1`)
- `src/components/tool/UrlHistoryDropdown.tsx` — combobox-pattern dropdown anchored to the URL input
- Refactored `src/lib/urlValidation.ts` — options-aware (`allowPrivate`, `privateRejectionSuffix`); new `validateUrlForCurrentEnvironment` wrapper + `isToolRunningLocally` detector
- `src/components/tool/UrlInput.tsx` — chevron + dropdown wiring + keyboard nav + local-dev info line
- `src/components/tool/ToolShell.tsx` — env-aware validator + record-recent on submit
- `docs/LOCAL_DEV.md` — short self-host guide
- `docs/ARCHITECTURE.md §10` — Browser Storage Layer conventions

**Acceptance criteria:**
- `npm run lint` + `npm run build` pass clean
- Recent URLs persist across reload, dedupe by exact URL, capped at 20
- Localhost / private / `.local` URLs accepted in local-dev mode, rejected in hosted mode (with a one-line addendum pointing at `docs/LOCAL_DEV.md`)
- No new dependencies, no architectural change to the device pipeline

### Phase 2B — Custom device sizes ✅
**Goals:** let users add their own device presets alongside the four built-ins, with a state-integrity contract for delete.
**Deliverables:**
- `src/lib/devices.ts` — `Device.source: "builtin" \| "custom"` discriminator; `BUILTIN_DEVICES` rename; built-ins immutable
- `src/lib/customDevices.ts` — versioned localStorage store (`responsive-tool:custom-devices:v1`), cap 20, `useSyncExternalStore`-backed external store with subscribe/notify, validation helper, ID prefix `custom:` via `crypto.randomUUID()`
- `src/components/tool/CustomDevicePopover.tsx` — inline form with name / width / height / category, per-field validation, click-outside / Esc to close
- `DeviceToolbar` — split-chip rendering for customs (toggle + `×` delete + `Custom` badge), `+ Custom` chip at the end (disabled at cap)
- `ToolShell` — atomic delete handler: localStorage purge, snapshot notify, `activeDeviceIds` removal, fallback to built-in defaults if the active set empties
- Auto-activate on add: a freshly saved custom is toggled on so the frame appears immediately
- Reload behaviour: customs persist; `activeDeviceIds` is **not** persisted — each session starts with the four built-ins active

**Acceptance criteria:**
- `npm run lint` + `npm run build` pass clean
- The five-step atomic delete contract is verified for every case in `docs/QA_CHECKLIST.md` "Custom devices > Delete"
- Built-ins remain immutable
- No new dependencies in `package.json`

### Phase 2C — Manual zoom controls ✅
**Goals:** let users override the auto-fit scale per-frame, with the auto-fit remaining the default.
**Deliverables:**
- `src/components/tool/ZoomControls.tsx` — `−` / scale-pill (popover trigger) / `+` group with preset menu (50%, 75%, 100%, 150%, 200%, `Fit`)
- `src/components/tool/DeviceFrame.tsx` — `userZoom: number | null` state; `effectiveScale = userZoom ?? autoScale` derivation; `tabIndex={0}` + article-scoped `onKeyDown` for `Ctrl/Cmd =/-/0`
- `src/lib/constants.ts` — `ZOOM_MIN = 0.25`, `ZOOM_MAX = 2.0`, `ZOOM_STEP = 0.1`, `ZOOM_PRESETS`
- `src/components/ui/Icon.tsx` — `minus` icon
- Visual distinction matrix: dark accent + percent label for manual, neutral + decimal for auto-scaled-down, dimmed transparent for auto at 1×
- `clampZoom(n)` rounds to two decimals to prevent floating-point drift over many +/− presses
- ARCHITECTURE §5.5 extended; UX_SPEC scaled-rendering / manual-zoom subsection; QA_CHECKLIST `Manual zoom` block

**Acceptance criteria:**
- `npm run lint` + `npm run build` pass clean
- Keyboard shortcuts only fire when the frame article has focus (verified by handler scope)
- `userZoom` is per-frame React state, **not** persisted in Phase 2C
- The two-layer scaling structure works for `scale > 1` (zoom in) without clipping or double scrollbars
- No new dependencies in `package.json`

### Phase 2D — Share links ✅
**Goals:** capture preview state in a copyable URL so users can share a session without a screenshot.
**Deliverables:**
- `src/lib/shareState.ts` — versioned schema (`v: 1`), single `?s=` param with base64url-encoded compact JSON, no compression. Encode/decode/validate/build helpers; integer-percent zoom storage to eliminate float round-trip drift; 2 KB hard size cap.
- `src/components/tool/CopyShareLinkButton.tsx` — primary button + privacy info tooltip + transient "Copied!" feedback + size-error toast on overflow.
- `ToolShell.tsx` — client-only one-shot hydration via `useEffect` + `hasHydratedShareState` flag (per Phase 2D plan correction; `useSyncExternalStore` was rejected as overkill for this route). Atomic seed of `currentUrl`, `draftUrl`, `activeDeviceIds`, `guestCustomDevices`, and the initial zoom map. Live `zoomScalesByDeviceId` aggregator (per-frame `onZoomChange` reports up).
- `DeviceFrame.tsx` — `initialUserZoom` prop and `onZoomChange` callback. State semantics unchanged.
- `DeviceToolbar.tsx` — guest custom chips render with `Custom` + amber `Guest` badge and **no** `×` (read-only); Copy share link button slot to the right of Reset.
- `UrlInput.tsx` — dismissible `shareNotice` line for stale-ID feedback.
- ARCHITECTURE §11 documents the state-boundary contract, encoding format, hydration flow, validation pass-through, conflict rules, and round-trip determinism.

**Acceptance criteria:**
- `npm run lint` + `npm run build` pass clean
- A round-trip share link recreates the sender's state byte-for-byte (deterministic encoding)
- Recipient localStorage is **never** written to during share-link consumption
- Localhost / private URLs from a sender are validated against the recipient's environment with the existing rejection pipeline (no special-casing)
- 2 KB encoded URL hard cap enforced; over-cap copies refuse with a clear error
- No new dependencies in `package.json`

## Phase 2 — QA Companion ✅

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
