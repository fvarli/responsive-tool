# Architecture

> Purpose: high-level technical shape of Responsive Tool.

## Stack
- **Framework:** Next.js (App Router, `src/` directory)
- **Language:** TypeScript
- **Styling:** Tailwind CSS (v4 — config via `@theme` in `globals.css`)
- **UI primitives:** shadcn/ui-compatible structure; no UI library installed yet
- **Runtime model:** Server Components by default; client islands only where interactivity requires them
- **No backend in MVP** (see §1)

## 1. High-Level Architecture
A single-page web app. All MVP functionality runs client-side in the browser. No backend in MVP; Phase 3 introduces a separate worker service for screenshot capture and report generation. The worker is documented in detail in `docs/PHASE_3_ARCHITECTURE.md` and remains out of scope for the iframe-based preview pipeline.

```
[Browser SPA]
   ├── URL input + validation
   ├── Device preset registry
   ├── Preview workspace (N iframes, multi-column grid)
   └── State (in-memory + localStorage + URL params)

[Phase 3 — backend pivot, see docs/PHASE_3_ARCHITECTURE.md]
   ├── API gateway routes (Next.js, no Playwright)
   ├── Worker service (separate container, Playwright, R2 uploads)
   └── Object storage (Cloudflare R2, signed URLs, 1 h TTL)
```

## 2. Frontend Modules

### Source layout
```
src/
  app/
    layout.tsx           # root layout, SEO metadata, metadataBase, font
    page.tsx             # marketing landing (/) — composes marketing sections + WebApplication JSON-LD
    app/page.tsx         # tool route wrapper (/app) — server component
    globals.css          # Tailwind import + @theme tokens
  components/
    layout/SiteHeader.tsx       # fixed 64px header (marketing + tool variants; Tool pill on /app)
    marketing/
      HeroSection.tsx           # landing hero (H1, subhead, primary CTA)
      HowItWorksSection.tsx     # 3-step "Paste / Preview / Iterate"
      UseCasesSection.tsx       # 4 persona cards
      FaqSection.tsx            # 6-Q FAQ in <dl>
    tool/
      ToolShell.tsx             # client island: state + composition + elevated control band
      UrlInput.tsx              # URL input, clear button, example chip
      DeviceToolbar.tsx         # chips with dimensions, counter, reset, dividers
      PreviewWorkspace.tsx      # measures availableWidth; flex-wrap; dotted-canvas bg
      DeviceFrame.tsx           # title bar, scale pill, scaled iframe, skeleton/error states
    ui/Icon.tsx                 # inline-SVG icon registry (reload/external/x/info/alert/check/arrow)
  lib/
    constants.ts                # SITE, ROUTES, HEADER_HEIGHT_PX, WORKSPACE_PADDING_PX,
                                # LOAD_TIMEOUT_MS, EXAMPLE_URL, SITE_URL
    devices.ts                  # Device type, DEVICES registry, category helpers
    urlValidation.ts            # validateUrl() — pre-normalize, auto-prepend https://, reject private/loopback
```

### Logical modules
- **`url-input`** (`UrlInput.tsx` + `urlValidation.ts`) — accepts and validates URLs; emits a normalized URL to the workspace
- **`device-presets`** (`devices.ts`) — static registry of `Device` objects (see §3)
- **`preview-workspace`** (`PreviewWorkspace.tsx`) — lays out one `device-frame` per active device in a responsive multi-column layout; measures its own width and propagates `availableWidth` to each frame for scaling (see §5)
- **`device-frame`** (`DeviceFrame.tsx`) — renders an iframe at the device's dimensions with a title bar, reload control, and viewport scaling
- **`app-shell`** (`SiteHeader` + `ToolShell`) — fixed 64px header, layout, empty/loading/error states; `ToolShell` is the client island that owns state
- **`telemetry-stub`** — placeholder for future error logging / analytics (no-op in MVP)

## 3. Device Preset System

### Device object structure
Every preset is an object with the following shape:

```ts
type Device = {
  id: string;            // builtins use stable kebab-case ("iphone-14-pro");
                         // customs use "custom:<uuid>" prefix
  name: string;          // display name (immutable for builtins)
  width: number;         // CSS pixels
  height: number;        // CSS pixels
  category: "mobile" | "tablet" | "desktop";
  orientation: "portrait" | "landscape";
  source: "builtin" | "custom";
};
```

### Built-in devices
- Defined in `src/lib/devices.ts` as the immutable `BUILTIN_DEVICES` array
- Cannot be edited or deleted from the UI
- `DEFAULT_ACTIVE_DEVICE_IDS` references built-in IDs only — opening `/app` always activates the four built-ins regardless of how many customs are saved

### Custom devices (Phase 2B)
- Defined by the user via the `+ Custom` chip in the toolbar; stored in `src/lib/customDevices.ts` (versioned localStorage key `responsive-tool:custom-devices:v1`, cap **20**)
- Each custom carries `source: "custom"` and an ID prefixed `custom:` (UUID via `crypto.randomUUID()` with a `Date.now()+random` fallback)
- Customs are merged with built-ins at read time (`[...BUILTIN_DEVICES, ...customDevices]`); the toolbar groups them by category alongside built-ins
- Customs are visible in the toolbar but **inactive by default** — `activeDeviceIds` is not persisted in 2B; each session starts with the four built-ins active
- Validation on save: name 1–40 chars and unique (case-insensitive, trimmed) across built-ins + customs; width/height integers in `[100, 4000]`; category in the enum; orientation auto-derived (`height > width ? "portrait" : "landscape"`); cap 20

### Atomic delete contract
When a custom device is deleted from the UI, all of the following must resolve in a single React render so the UI is never inconsistent:

1. Remove from localStorage and the module store (`deleteCustomDevice` mutates the snapshot and `notify()`s listeners)
2. Remove from the in-memory merged list (automatic — `useSyncExternalStore` re-snapshot)
3. Remove from `activeDeviceIds`
4. Counter is derived from `activeDeviceIds.size` and `allDevices.length`; updates on the same render
5. If removing the deleted ID emptied `activeDeviceIds`, restore `DEFAULT_ACTIVE_DEVICE_IDS` so the workspace never shows zero frames

The five steps live in a single `handleDeleteCustomDevice` in `ToolShell.tsx`; deleting a non-existent ID is idempotent at every step.

### Notes
- `id` is the unique stable identifier used in app state and (later) URLs
- `width` / `height` are CSS pixels at scale 1 — the iframe is sized to these dimensions
- `category` drives grouping in the toolbar and responsive layout decisions
- `orientation` is explicit; rotated variants are separate `Device` entries (e.g., `ipad-portrait`, `ipad-landscape`)
- Display label is derived (`"iPhone 14 Pro · 393 × 852"`) — not stored on the object

## 4. Preview Workspace Model
- Holds an ordered list of active `Device` ids
- Each active device maps 1:1 to a `device-frame` instance
- A single URL is shared across all frames
- Frames reload independently or together (global reload)
- Frames scroll independently — there is no synchronized scrolling
- Layout: multi-column grid on desktop, fewer columns on tablet, stacked on mobile (see UX spec)

## 5. Viewport Rendering Strategy

### iframe vs. scaling
- Each frame is a real iframe whose `width`/`height` attributes are the device's exact CSS pixels (e.g., 1280×800)
- We do **not** resize the iframe content; the iframe always lays out at the device's true dimensions so hit-testing, fonts, and media queries behave as the site sees them
- For visual fit only, we apply a uniform CSS `transform: scale(N)` on a container around the iframe (see §5.5). The iframe's own dimensions are unaffected; only the painted output is shrunk.

### Width handling
- Frames render at their preset's true width regardless of the host viewport
- When the workspace is narrower than a device's natural width, that frame's visual rendering shrinks via the scale transform; the iframe itself still operates at the true device width
- Smaller devices stay at scale 1 and lay out side-by-side via `flex-wrap` (see §5.6)

### Scroll behavior
- The iframe itself scrolls vertically and horizontally as the embedded site requires (this scroll is internal to the iframe and is unaffected by our scale transform)
- The frame's outer container (the visible scaled box) uses `overflow: hidden` and does **not** add a second scrollbar
- The page itself scrolls vertically when the workspace is taller than the viewport
- The page does not scroll horizontally; if a single frame's scaled width still exceeds the workspace, the workspace container scrolls horizontally — never the page

## 5.5 Viewport Scaling Strategy

**Why:** A 1280-pixel desktop preset cannot fit on a typical 1280–1366px laptop window once browser chrome and workspace padding are subtracted. Without scaling, every session forces horizontal scrolling. We auto-fit visually while keeping the iframe semantically at true device size. Phase 2C adds an optional manual override on top of the auto-fit default.

**Formula:**
```
autoScale       = Math.min(1, availableWidth / device.width)
effectiveScale  = userZoom ?? autoScale
```

`userZoom` is per-frame React state (`number | null`):
- `null` (default) — auto-fit; `effectiveScale === autoScale`
- `number` ∈ `[ZOOM_MIN, ZOOM_MAX]` (currently `[0.25, 2.0]`) — manual lock; `effectiveScale === userZoom` regardless of `availableWidth`

`userZoom` is **not persisted** in Phase 2C (no localStorage, no URL params). It survives URL submission, per-frame reload, global reload, and workspace resize, but resets to `null` when the device is toggled off then on (component unmount → fresh state). Share-link encoding is deferred to Phase 2D.

- `availableWidth` = the workspace's inner content width (its `clientWidth` minus 48px horizontal padding), measured in `PreviewWorkspace` via `ResizeObserver` and propagated to each `DeviceFrame` as a prop
- `availableWidth` is the maximum width any single frame may visually occupy. Smaller frames render at scale 1 and lay out alongside others via `flex-wrap`; only frames wider than `availableWidth` shrink.

**Implementation: CSS transform only.**
- The iframe's `width` / `height` attributes stay at the device's true CSS pixels — no resizing, no DPR tricks
- A two-layer container wraps each iframe:
  - Outer: visible scaled box with width `device.width * scale`, height `device.height * scale`, and `overflow: hidden`
  - Inner: true device box with `width: device.width`, `height: device.height`, `transform: scale(N)`, `transform-origin: top left`
- Only uniform scale is applied — never anisotropic — so aspect ratio and layout fidelity are preserved

**Title bar label:** `Device Name · W × H` always; `· N.NN×` is appended only when scale < 1 (e.g., `Desktop 1280 · 1280 × 800 · 0.96×`).

**Reactivity:** ResizeObserver re-emits `availableWidth` on workspace size changes (window resize, layout shifts). Each frame recomputes its scale on every render.

**Constraints (verified in implementation):**
- iframe scrollbars (rendered by the embedded site itself) are unaffected
- No double scrollbars on the frame: outer box is `overflow: hidden`; only the iframe's own internal scroll exists
- Aspect ratio preserved; no distortion (uniform scale only)
- The two-layer math generalises to `effectiveScale > 1`: outer reserves the larger `device.* * effectiveScale` size; inner's transformed visual content fills it exactly; `overflow: hidden` clips nothing because layout box and visible box align after transform
- When a frame's scaled size exceeds the workspace content width, the workspace's `overflow-auto` produces a horizontal scrollbar **inside the workspace** — the page itself never scrolls horizontally

**SSR / first paint:** `availableWidth` initializes to 0; while 0, `autoScale` is treated as 1 so first paint shows true-size frames; the observer fires immediately after mount and updates the scale on the next render.

### Manual zoom (Phase 2C)
Per-frame zoom controls live in the title bar (`−` / scale-pill / `+`). Clicking the pill opens a small popover with presets `50% / 75% / 100% / 150% / 200%` and a `Fit` option. Keyboard shortcuts intercepted **only when the frame article has focus**:

| Key | Action |
|---|---|
| `Ctrl/Cmd =` (or `+`) | Zoom in by `ZOOM_STEP` |
| `Ctrl/Cmd -` | Zoom out by `ZOOM_STEP` |
| `Ctrl/Cmd 0` | Reset to auto-fit (`userZoom = null`) |

The handler is attached to the article element (`tabIndex={0}`) so the browser's native page-zoom shortcut still works when no frame is focused. `clampZoom(n)` rounds to two decimal places to prevent floating-point drift across many `+`/`−` presses.

**Visual distinction (auto vs. manual):**

| State | Pill colour | Pill format | Outer border |
|---|---|---|---|
| Auto, fits at 1× | dimmed, transparent | `100%` (muted) | solid neutral-200 |
| Auto, scaled down (`autoScale < 1`) | bg-neutral-200, neutral-700 | `0.NN×` (decimal) | dashed neutral-300 |
| Manual at any value | bg-neutral-900, white | `N%` (percent) | dashed if `< 1`, solid otherwise |

The decimal-vs-percent format is intentional: it reinforces the auto-vs-manual distinction beyond colour alone.

## 6. iframe Security

### Sandbox
- Apply a `sandbox` attribute restricting to the minimum needed; default to most-restrictive and add tokens (e.g., `allow-scripts`, `allow-same-origin`) only when required for the embedded site to render meaningfully
- Document the trade-off: dropping `allow-same-origin` breaks many real sites, but keeping it grants full access to its own origin

### URL validation
- Accept only `http://` and `https://`
- Reject `javascript:`, `data:`, `file:`, and other schemes
- Reject `localhost`, `127.0.0.1`, RFC1918 private ranges, `*.local`, and link-local addresses
- **Phase 3:** the worker re-applies `validateUrlForCurrentEnvironment` server-side before launching Playwright. Client-side validation is a UX hint; the server boundary is the real defence (SSRF mitigation). See `docs/PHASE_3_ARCHITECTURE.md` §8 and §14.

### CSP / X-Frame-Options limitations
- Many sites set `X-Frame-Options: DENY|SAMEORIGIN` or `Content-Security-Policy: frame-ancestors`
- These are enforced by the embedding browser and **cannot be bypassed client-side**
- We detect refusal heuristically (load timeout + empty contentDocument access denial) and surface the fallback (see §7)

### Mixed content
- An `https://` host of our app cannot embed `http://` URLs; the browser blocks this silently — we warn the user explicitly

### Cross-origin opacity
- We cannot read the embedded document's DOM, scroll position, or styles via JS
- All interaction is visual only

### Clickjacking on us
- We set our own `frame-ancestors` policy so the tool itself cannot be embedded maliciously

## 7. Non-Embeddable Site Fallback Strategy

When a site refuses to embed via `X-Frame-Options` or CSP `frame-ancestors`, we cannot render it. We do **not** attempt to detect this client-side, and we cannot reliably do so — this is a permanent limitation.

### Why we don't (and can't) detect blocks reliably
- The browser navigates blocked iframes to its own refusal page and **fires the iframe `load` event** — from JavaScript's perspective, the frame "loaded successfully"
- Cross-origin DOM probing (`contentDocument`, `contentWindow.location`) is forbidden by the same-origin policy and we explicitly do not attempt it (see §6 "Cross-origin opacity")
- Heuristics like measuring `contentWindow.length` or comparing intrinsic sizes are unreliable across browsers and target sites; they would produce false positives and a worse UX than honest framing

### What actually happens
- The iframe state machine reports `loaded` for blocked sites; the user sees the browser's refusal UI rendered inside the frame
- Our 10-second load timeout catches genuine network failures (DNS, connection reset, slow servers) — **not** header-blocked sites
- The frame's error overlay (with **Retry** and **Open in new tab ↗**) only appears for the timeout/`onError` paths

### Error block content
When the error overlay does appear (network timeout / `onError`), it shows:
- Headline: `Couldn't load this preview`
- Body: explains the two likely causes (refused embedding *or* timeout)
- Primary action: `Retry`
- Secondary action: `Open in new tab ↗`

### User guidance for blocked sites
- The headline is intentionally generic ("Couldn't load") rather than implying we know the cause
- The "Open in new tab" affordance is the user's actual escape hatch when a frame paints the browser's refusal page
- Errors are always per-frame; other frames continue working independently

## 8. Data Flow (MVP)
1. User enters URL → `url-input` validates and normalizes
2. App state stores the current URL
3. `preview-workspace` reads the URL and active preset list
4. Each `device-frame` mounts an iframe pointing at the URL
5. Per-frame `load` / `error` events update each frame's local state
6. No data leaves the browser

## 9. Known Limitations
- **Cannot detect** sites that refuse iframe embedding (X-Frame-Options / CSP frame-ancestors); they appear as the browser's refusal page inside an otherwise "loaded" frame. The user mitigates via "Open in new tab" — see §7. **Phase 3 capture works for these sites** because Playwright loads pages directly (not in an iframe), so XFO and CSP frame-ancestors don't apply; see `docs/PHASE_3_ARCHITECTURE.md` §9.
- Cannot preview behind-auth content
- Cannot preview localhost / dev URLs from a hosted instance — those are only previewable when the tool is running locally (see §6 URL validation, `docs/LOCAL_DEV.md`)
- Cannot run real device engines — frames are real-sized iframes inside the desktop browser, not actual mobile rendering
- Cannot measure performance or capture network logs
- Cannot bypass CORS, X-Frame-Options, or CSP frame-ancestors
- Cannot synchronize scrolling across frames in MVP
- No user-configurable zoom in MVP — scale is auto-computed only (deferred to Phase 2C)

## 10. Browser Storage Layer
All persistent state (recent URLs in 2A, custom devices in 2B, etc.) lives in `localStorage`. There is no backend, no cookies, no IndexedDB. Each piece of state is owned by a small pure module under `src/lib/` whose API is the only sanctioned read/write path.

### Conventions
- **Versioned keys.** Each storage key embeds a version: `responsive-tool:<feature>:v<n>` (e.g., `responsive-tool:recent-urls:v1`). When the schema changes, bump `n` and treat older versions as missing rather than attempting in-place migration.
- **Schema shape.** Every value is a JSON object with at least `{ version: <n>, ... }`. The version field is checked on read; mismatches → fall back to defaults.
- **Graceful fallback.** Every read is wrapped in `try/catch`; parse failures, quota errors, and disabled storage all silently fall back to defaults. No telemetry — this is local UX state, not a metric.
- **No SSR access.** Modules guard with `typeof window === "undefined"` before touching `localStorage`. Initial server render assumes empty defaults; values populate after hydration.
- **No cross-tab sync in MVP.** Changes in one tab are not propagated to others until reload. Documented in QA_CHECKLIST as a known limitation; revisit in a later phase if it becomes a real pain point.

### Current keys
| Key | Owner | Shape |
|---|---|---|
| `responsive-tool:recent-urls:v1` | `src/lib/recentUrls.ts` | `{ version: 1, entries: { url: string, lastUsedAt: number }[] }` (cap 20) |
| `responsive-tool:custom-devices:v1` | `src/lib/customDevices.ts` | `{ version: 1, devices: Device[] }` where each `Device` has `source: "custom"` and an ID prefixed `custom:` (cap 20) |

Share-link state (Phase 2D) does **not** add a localStorage key — it lives entirely in URL params. See §11.

### External store pattern (custom devices)
Unlike `recentUrls.ts` which is read-on-demand from each consumer, `customDevices.ts` is a true external store: a module-level snapshot, a `Set<Listener>`, and a `notify()` call after every mutation. Consumers subscribe via `useSyncExternalStore(subscribeCustomDevices, getCustomDevicesSnapshot, getCustomDevicesServerSnapshot)`. This is necessary because customs are mutated from one place (the popover) and consumed in several (`ToolShell`, `DeviceToolbar`, `PreviewWorkspace`); the store guarantees all consumers re-render in lockstep when the snapshot changes.

## 11. Share-link state (Phase 2D)
A single query parameter on `/app` encodes a snapshot of the preview state so a colleague can paste a link and see the same workspace.

### State boundary contract
| Channel | Lifetime | Read | Written |
|---|---|---|---|
| URL params (`?s=...`) | the link | once on `/app` mount | only by user clicking Copy |
| `responsive-tool:custom-devices:v1` (localStorage) | persistent | `customDevices.ts` snapshot | only by the user's own `+ Custom` flow |
| `guestCustomDevices` (memory) | this page session | `ToolShell` on hydration | never written by user actions |

**Critical invariant: consuming a share link never writes to the recipient's localStorage.** Guest customs live in `ToolShell.guestCustomDevices` only and disappear if the recipient navigates to plain `/app` without `?s=...`.

### Encoding format
- Single param: `s`
- Payload: `JSON.stringify(state)` → `btoa(...)` → URL-safe (replace `+`→`-`, `/`→`_`, strip `=`)
- No compression dependency
- Hard size cap: **2 KB encoded URL**; Copy refuses with an actionable error above that
- Soft target: under 1.5 KB for typical sessions

### Schema (current version: 1)
```ts
type ShareState = {
  v: 1;
  u?: string;                     // preview URL
  d?: string[];                   // active device IDs (toolbar order)
  c?: GuestDeviceTuple[];         // guest customs referenced in d
  z?: Record<string, number>;     // deviceId -> integer percent in [25, 200]
};
type GuestDeviceTuple = [
  /* id */       string,
  /* name */     string,
  /* width */    number,
  /* height */   number,
  /* category */ "mobile" | "tablet" | "desktop",
];
```

Notes:
- **Zoom is integer percent**, not decimal scale, to eliminate float round-trip drift. Encode: `Math.round(scale * 100)`. Decode: `percent / 100`.
- **Orientation is auto-derived** from the tuple (`height > width ? "portrait" : "landscape"`); not stored to save bytes.
- `c` only carries customs whose ID is in `d` — devices the recipient actually needs to render the active workspace.

### Hydration flow (client-only, after mount)
1. `/app` mounts. ToolShell's one-shot `useEffect` (gated by `hasHydratedShareState`) reads `window.location.search` once.
2. If no `s` param or decode/validation fails: set the flag and continue with default state. The user sees plain `/app`.
3. If a valid `ShareState` is parsed:
   - **Guest customs** (`state.c`) are reconstructed and placed in `guestCustomDevices` state, *filtered to those whose ID is not already in the persistent custom set* (persistent wins on collision).
   - **Active device IDs** (`state.d`) are filtered against the merged known set (built-ins + persisted + guests). Unknown IDs are dropped silently. If the filter empties the set, fall back to `DEFAULT_ACTIVE_DEVICE_IDS` and surface a one-line `shareNotice`. If only some IDs were dropped, the same notice appears.
   - **Initial zoom map** is populated from `state.z` (percent → scale conversion) and propagated to `DeviceFrame` instances via the `initialUserZoom` prop. The aggregator map is mirrored at the same time so a Copy immediately after hydration round-trips faithfully.
   - **URL** (`state.u`) is pre-filled into `draftUrl`, then runs through `validateUrlForCurrentEnvironment` exactly as a user-pasted URL would. On success it becomes `currentUrl`. On failure (e.g., a localhost URL arriving at a hosted recipient) the rejection message is shown with the existing `LOCAL_DEV.md` pointer; the URL bar still shows what was attempted.
4. The `?s=...` param is **not** stripped after hydration, so a reload re-applies the same starting state. Subsequent user actions do **not** rewrite the URL — the param is a "starting state" capsule, not a live sync.

### Why client-only `useEffect` (not `useSyncExternalStore`)
`/app` does not need SSR-perfect share state. A one-shot `useEffect` with a `hasHydratedShareState` flag is simpler, easier to reason about, and tolerates the `react-hooks/set-state-in-effect` lint rule via a scoped `eslint-disable` block with a rationale comment. The brief render-1 state (defaults) before render-2 (hydrated) is barely visible in practice and is documented as expected behaviour.

### Validation pass-through
`state.u` reuses `validateUrlForCurrentEnvironment` — there is no special path for share-link URLs. A localhost URL from a sender's local-dev session arriving at a hosted recipient is rejected with the same copy and the same `LOCAL_DEV.md` link. The URL bar remains pre-filled so the recipient sees what was attempted and can either run the tool locally or paste a different URL.

### Conflict rules
- **Custom ID collision** (sender's guest custom has the same ID as the recipient's persisted custom): persistent wins; the guest is dropped silently. Custom IDs use `crypto.randomUUID()` so collisions are vanishingly unlikely, but the behaviour is explicit.
- **Stale device IDs** (sender's `d` references an ID the recipient cannot resolve): silently filtered. If the filter leaves the active set non-empty, no notice. If it would empty the set, fall back to defaults and surface `shareNotice`. Any partial drop also surfaces the notice.
- **Out-of-range zoom** (`state.z` value below 25 or above 200, or non-integer): rejected at decode time; entry omitted from the state.

### Round-trip determinism
- JSON object key order is insertion-ordered; `buildShareState` always inserts in the same canonical order
- `d` array order is preserved (toolbar order)
- `c` tuple format is positional and stable
- `z` percentages are integers — no float drift
- `v` field allows future schema changes without breaking old links (mismatch → decode returns `null`, recipient sees plain `/app`)

### Privacy
- The Copy button carries an `info` icon with a hover tooltip: *"Share links include the URL you're previewing — don't post publicly if it has tokens."*
- No automatic redaction
- Recent URLs and persisted customs are never serialised into the share state — only what's currently active and visible to the sender

### Known limitations
- **Cross-tab share-link consumption** is not synchronised across tabs (consistent with §10's general rule)
- **Browser history navigation** in the same session does not re-hydrate state (subscribe is no-op); reload to re-apply
- A future polish (post-2D) could add an "Add this to my devices" action that promotes a guest custom into `customDevices` localStorage
