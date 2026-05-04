# UX Spec

> Purpose: define the product UI in detail without a design tool. Source of truth for layout, states, and interaction.

## Layout Structure
A vertical stack:

```
┌──────────────────────────────────────────────────────────┐
│ Header (fixed, 64px)                                     │
├──────────────────────────────────────────────────────────┤
│ URL input bar                                            │
├──────────────────────────────────────────────────────────┤
│ Device toolbar                                           │
├──────────────────────────────────────────────────────────┤
│                                                          │
│              Preview grid (multi-column)                 │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

- Header is **fixed** to the viewport top, height **64px**
- URL input bar and device toolbar sit directly under the header and are sticky (they scroll into the fixed header on long pages and stay pinned otherwise)
- The preview grid fills the remaining vertical space and scrolls vertically with the page

## Header
- **Fixed** position, full width, **64px** tall
- Left: product name "Responsive Tool" (text logo)
- Right: minimal — placeholder slot for future actions (export, sign-in)
- Border-bottom: 1px subtle divider
- Background: solid surface color so content scrolls cleanly underneath

## URL Input Bar
- Full-width input, prominent (clearly the primary action)
- Placeholder: `Paste a public URL (https://…)`
- Submit on Enter or via "Preview" button to the right
- Inline validation: invalid scheme, localhost, empty, malformed → red helper text below
- Recent URLs: dropdown chevron on the right shows the current session's history (Phase 2)

## Device Toolbar
- Horizontal row of toggleable device chips, grouped by category (mobile / tablet / desktop)
- Each chip shows: device name + dimensions
- Selected chips are filled; deselected are outlined
- A `+ Custom` chip opens a dimension entry (Phase 2)
- Clicking a chip toggles that device's frame in the preview grid

## Preview Grid
The preview area is a **responsive multi-column preview layout**.

- Renders one `device-frame` per active device
- Each cell sizes to its device's natural width; smaller devices fit alongside others naturally
- Gap: 24px between cells, both axes
- Background: neutral light surface so frames stand out
- Padding: 24px around the grid
- Cells flow row-by-row

**Implementation note:** Implementation uses `flex-wrap` to preserve each device frame's natural width; visually this behaves as a responsive multi-column layout. (CSS grid was considered but would have forced uniform track widths, which conflicts with frames whose widths must equal exact device CSS pixels.)

### Scaled rendering
Devices wider than the available workspace width auto-fit visually:

- **Smaller devices** (e.g., iPhone SE at 375 on a 1280px screen) render at scale **1×** — no scaling applied
- **Larger devices** (e.g., Desktop 1280 on the same screen) render at a scale **<1** computed as `min(1, availableWidth / device.width)`, applied via uniform CSS `transform: scale()`
- The iframe itself stays at the device's true width and height (so the embedded site sees the correct viewport); only the painted output is shrunk
- The frame's title bar shows the scale factor when it's <1 (e.g., `Desktop 1280 · 1280 × 800 · 0.96×`); at scale 1 the scale label is omitted
- Scaling is uniform and aspect-ratio preserving; no distortion
- iframe internal scrolling and the workspace's outer scroll are independent — no double scrollbars
- Scale is auto-computed only; no user-configurable zoom in MVP (deferred to Phase 2)

## Device Frame Component

```
┌─ iPhone 14 Pro · 393 × 852 ──────────── ⟳ ┐
│                                           │
│            [iframe container]             │
│                                           │
└───────────────────────────────────────────┘
```

### Title bar
- Above the iframe
- Left: device name + dimensions (e.g., `iPhone 14 Pro · 393 × 852`)
- Right: reload icon (per-frame reload)
- Height: 32px; bottom-bordered

### iframe container
- The iframe is sized to the device's exact CSS-pixel `width` × `height`
- The container has a 1px subtle border, rounded corners, and a soft drop shadow
- Container background matches the iframe's intrinsic background until load

### Independent scrolling
- Each frame scrolls independently — there is no synchronized scrolling across frames
- The iframe handles its own internal scroll (vertical and horizontal as the embedded site requires)

### Overflow behavior
- If the device width exceeds the column it lands in (rare; e.g., narrow viewport with a wide desktop preset), the **container** scrolls horizontally inside its grid cell — the iframe does **not** shrink or scale
- The page itself never scrolls horizontally — overflow is always contained inside the frame's cell

## States

### Empty (no URL)
- Shown when no URL has been entered
- Centered in the preview area (replaces the grid)
- Icon/illustration placeholder + headline + supporting text:
  - Headline: `Preview any URL across devices`
  - Supporting: `Paste a public URL above to get started.`

### Loading (spinner / skeleton)
- Per-frame: skeleton placeholder inside the iframe container until the iframe `load` event fires
- Global: when a URL is first submitted, the grid briefly shows a top-progress indicator then resolves to per-frame loading states
- A frame remains in loading state until its `load` event or a timeout fires (after which it transitions to error)

### Error (blocked iframe or invalid URL)
Each error has a distinct, actionable message:
- **Invalid URL** — under the URL input bar, before any frame renders. Examples: malformed, non-`http(s)` scheme, localhost
- **Blocked / refused to embed** (X-Frame-Options / frame-ancestors) — replaces the frame's iframe with: headline `This site refuses to be embedded`, primary action `Open in new tab ↗`, secondary action `Retry`
- **Mixed content** — frame-level: `Cannot load HTTP content over HTTPS. Try the https:// version.`
- **Network error / timeout** — frame-level: `Couldn't load this URL.` with a `Retry` action

Errors stay scoped to the affected frame; other frames keep working.

## Responsive Behavior
Breakpoints are based on **viewport width of the tool itself**, not the embedded sites.

- **Desktop (≥1280px):** multi-column grid; as many columns as fit at the gap and padding budget (typically 2–4)
- **Tablet (768–1279px):** reduced columns — typically 1–2 columns; toolbar condensed; URL input full-width
- **Mobile (<768px):** stacked — single column, frames render in order; toolbar becomes a horizontally scrollable chip row; URL input full-width

The tool is desktop-first. Mobile is supported for spot-checking only.

## Spacing
- **8px grid system** — every margin, padding, gap, and component dimension is a multiple of 8px (4px reserved for hairline-level adjustments only)
- Section padding: 24px (3 units)
- Grid gap: 24px (3 units)
- Frame title bar height: 32px (4 units)
- Header height: 64px (8 units)
- Consistent horizontal/vertical rhythm across components

## Hierarchy
- URL input bar is the visual anchor (largest, highest contrast)
- Device toolbar is secondary
- Header is muted (chrome, not content)
- Frame title bars are tertiary text

## Type Scale
- Title: 20px / 28px line height
- Body: 14px / 20px line height
- Helper / dimensions: 12px / 16px line height

## Color
- Neutral palette (light theme in MVP)
- One accent color for primary actions and selected chip state
- Error: distinct foreground color, never used as decoration
- Frame title bar text muted relative to body content

## Interaction Notes
- Enter in URL input → preview
- Click a device chip → toggle that device in the grid (frame appears/disappears with a brief fade)
- Click reload on a frame → reload that frame only
- Global reload (in header / toolbar) → reload all frames
- All controls reachable on keyboard (Tab order: URL input → preview button → device chips → frame controls)
- No modal dialogs in MVP — all states are inline
