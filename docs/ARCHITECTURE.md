# Architecture

> Purpose: high-level technical shape of Responsive Tool.

## High-Level Architecture
A single-page web app. All MVP functionality runs client-side in the browser. No backend in MVP; a thin API layer is reserved for post-MVP features (screenshots, share links, accounts).

```
[Browser SPA]
   ├── URL input + validation
   ├── Device preset registry
   ├── Preview workspace (N iframes)
   └── State (in-memory)
```

## Frontend Modules
- **`url-input`** — accepts and validates URLs; emits a normalized URL to the workspace
- **`device-presets`** — static registry of `{ id, label, width, height, devicePixelRatio }` entries
- **`preview-workspace`** — lays out one `device-frame` per active preset
- **`device-frame`** — renders an iframe at the preset's dimensions with a label + reload control
- **`app-shell`** — header, layout, empty/loading/error states, theming hooks
- **`telemetry-stub`** — placeholder for future error logging / analytics (no-op in MVP)

## Device Preset System
- Presets are defined in code as a typed list (e.g., `iphone-se`, `ipad`, `desktop-1280`)
- Each preset has: id, display label, width (px), height (px), device pixel ratio
- MVP ships a small curated set; user-defined presets are post-MVP (Phase 2)
- The workspace renders one frame per active preset

## Preview Workspace Model
- The workspace holds an ordered list of active presets
- Each preset maps 1:1 to a `device-frame` instance
- A single URL is shared across all frames
- Frames reload independently or together (global reload)
- Layout: horizontal row on desktop, vertical stack on narrow viewports

## Future Backend / API Layer (Post-MVP)
Reserved responsibilities, **not built in MVP**:
- Screenshot capture (server-side headless browser)
- Share links / saved sessions (persistence)
- User accounts (auth)
- Rate limiting and abuse protection for any URL-fetching endpoints

## Data Flow (MVP)
1. User enters URL → `url-input` validates and normalizes
2. App state stores the current URL
3. `preview-workspace` reads the URL and active preset list
4. Each `device-frame` mounts an iframe pointing at the URL
5. Per-frame `load` / `error` events update each frame's local state
6. No data leaves the browser

## Security Considerations for iframe URL Previews
- **Sandbox the iframe** — apply a `sandbox` attribute restricting to the minimum needed (e.g., `allow-scripts` only when required); document the trade-offs
- **Validate URLs** — accept only `http://` and `https://`; reject `javascript:`, `data:`, `file:`, and other schemes
- **Refused embeds** — many sites set `X-Frame-Options: DENY` or `Content-Security-Policy: frame-ancestors`; we cannot bypass these and must surface a clear error state
- **Mixed content** — an `https://` host of our app cannot embed `http://` URLs; warn the user explicitly
- **Cross-origin opacity** — we cannot read the embedded document's DOM, scroll, or styles from JS; all interaction is visual only
- **No credential leakage** — never forward the user's app cookies or tokens; the iframe uses its own browsing context
- **Clickjacking on us** — set our own `frame-ancestors` policy to prevent the tool itself from being embedded maliciously

## Known Limitations
- Cannot preview sites that refuse iframe embedding
- Cannot preview behind-auth content
- Cannot run real device engines — frames are resized desktop browsers, not actual mobile rendering
- Cannot measure performance or capture network logs
- Cannot bypass CORS or X-Frame-Options
