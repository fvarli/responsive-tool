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
A single-page web app. All MVP functionality runs client-side in the browser. No backend in MVP; a thin API layer is reserved for post-MVP features (screenshots, share links, accounts).

```
[Browser SPA]
   ├── URL input + validation
   ├── Device preset registry
   ├── Preview workspace (N iframes, multi-column grid)
   └── State (in-memory)
```

## 2. Frontend Modules

### Source layout
```
src/
  app/
    layout.tsx           # root layout, SEO metadata, font, html/body chrome
    page.tsx             # marketing landing (/)
    app/page.tsx         # tool shell (/app)
    globals.css          # Tailwind import + @theme tokens
  components/
    layout/SiteHeader.tsx       # fixed 64px header (marketing + tool variants)
    marketing/HeroSection.tsx   # landing hero
    tool/ToolShell.tsx          # tool page shell (placeholders today)
  lib/
    constants.ts                # SITE, ROUTES, HEADER_HEIGHT_PX
```

### Logical modules
- **`url-input`** — accepts and validates URLs; emits a normalized URL to the workspace *(Phase 1B)*
- **`device-presets`** — static registry of device objects (see §3) *(Phase 1B)*
- **`preview-workspace`** — lays out one `device-frame` per active preset in a responsive grid *(Phase 1B)*
- **`device-frame`** — renders an iframe at the preset's dimensions with a title bar and reload control *(Phase 1B)*
- **`app-shell`** (`SiteHeader` + `ToolShell`) — fixed 64px header, layout, empty/loading/error states *(Phase 1A — shell only)*
- **`telemetry-stub`** — placeholder for future error logging / analytics (no-op in MVP)

## 3. Device Preset System

### Device object structure
Every preset is an object with the following shape:

```ts
type Device = {
  id: string;            // stable kebab-case key, e.g. "iphone-14-pro"
  width: number;         // CSS pixels
  height: number;        // CSS pixels
  category: "mobile" | "tablet" | "desktop";
  orientation: "portrait" | "landscape";
};
```

### Notes
- `id` is the unique stable identifier used in app state and (later) URLs
- `width` / `height` are CSS pixels at scale 1 — the iframe is sized to these dimensions
- `category` drives grouping in the toolbar and responsive layout decisions
- `orientation` is explicit; rotated variants are separate `Device` entries (e.g., `ipad-portrait`, `ipad-landscape`)
- Display label is derived (`"iPhone 14 Pro · 393 × 852"`) — not stored on the object
- MVP ships a small curated list; user-defined presets are post-MVP (Phase 2)

## 4. Preview Workspace Model
- Holds an ordered list of active `Device` ids
- Each active device maps 1:1 to a `device-frame` instance
- A single URL is shared across all frames
- Frames reload independently or together (global reload)
- Frames scroll independently — there is no synchronized scrolling
- Layout: multi-column grid on desktop, fewer columns on tablet, stacked on mobile (see UX spec)

## 5. Viewport Rendering Strategy

### iframe vs. scaling
- Each frame is a real iframe sized to the device's exact `width` × `height` in CSS pixels
- We do **not** scale (transform) iframe content in MVP — scaling distorts hit-testing, fonts, and DPR-sensitive layouts
- If a frame's natural width exceeds the available column width, the frame scrolls horizontally inside its container (see overflow rules below)

### Width handling
- Frames render at their preset's true width regardless of the host viewport
- The grid column accommodates the widest frame in that row up to a max; beyond that, the frame's container overflows internally

### Scroll behavior
- The iframe itself scrolls vertically and horizontally as the embedded site requires
- The frame's container does **not** add a second scroll layer except in the overflow case above
- The page itself scrolls vertically when the grid is taller than the viewport
- Global page does not horizontally scroll; long content stays inside frame containers

## 6. iframe Security

### Sandbox
- Apply a `sandbox` attribute restricting to the minimum needed; default to most-restrictive and add tokens (e.g., `allow-scripts`, `allow-same-origin`) only when required for the embedded site to render meaningfully
- Document the trade-off: dropping `allow-same-origin` breaks many real sites, but keeping it grants full access to its own origin

### URL validation
- Accept only `http://` and `https://`
- Reject `javascript:`, `data:`, `file:`, and other schemes
- Reject `localhost`, `127.0.0.1`, RFC1918 private ranges, `*.local`, and link-local addresses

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

When a site refuses to embed, we cannot render it. We must fail gracefully.

### Error state
The frame's iframe area is replaced by a frame-level error block containing:
- Icon + headline: `This site refuses to be embedded`
- Reason summary: `The site sets X-Frame-Options or a frame-ancestors policy that blocks preview.`
- Primary action: `Open in new tab ↗` (opens the URL in `_blank`)
- Secondary action: `Retry` (re-attempts the load — useful after a transient failure)

### Detection heuristic (MVP)
- Wait up to N seconds for the iframe `load` event
- After load, attempt a benign cross-origin probe (e.g., access `contentDocument`); a same-origin success means the embed worked, an error means cross-origin (normal — keep the frame), no `load` event at all means likely blocked
- If neither path produces a frame, switch to the error state

### User guidance
- Surface the error per-frame so other frames continue to work
- Explain that this is a property of the target site, not the tool
- Provide the open-in-tab escape hatch so the user can still inspect the site at that width manually

## 8. Data Flow (MVP)
1. User enters URL → `url-input` validates and normalizes
2. App state stores the current URL
3. `preview-workspace` reads the URL and active preset list
4. Each `device-frame` mounts an iframe pointing at the URL
5. Per-frame `load` / `error` events update each frame's local state
6. No data leaves the browser

## 9. Known Limitations
- Cannot preview sites that refuse iframe embedding (see §7 fallback)
- Cannot preview behind-auth content
- Cannot preview localhost / dev URLs (out of scope)
- Cannot run real device engines — frames are resized desktop browsers, not actual mobile rendering
- Cannot measure performance or capture network logs
- Cannot bypass CORS, X-Frame-Options, or CSP frame-ancestors
- Cannot synchronize scrolling across frames in MVP
