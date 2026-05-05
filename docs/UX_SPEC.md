# UX Spec

> Purpose: define the product UI in detail without a design tool. Source of truth for layout, states, and interaction.

## Layout Structure
A vertical stack:

```
┌──────────────────────────────────────────────────────────┐
│ Header (fixed, 64px)                                     │
├──────────────────────────────────────────────────────────┤
│ URL input bar          ┐                                 │
│                        │  elevated control band          │
│ Device toolbar         ┘  (single white surface,         │
│                           subtle drop shadow)            │
├──────────────────────────────────────────────────────────┤
│                                                          │
│              Preview grid (multi-column)                 │
│                  on a faint dotted canvas                │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

- Header is **fixed** to the viewport top, height **64px**
- URL input + device toolbar are wrapped in a single elevated band (one white surface, one bottom border, one subtle shadow) so they read as one control surface rather than three stacked panels
- The preview grid fills the remaining vertical space; its background uses a faint radial-dot pattern to suggest a "canvas"

## Header
- **Fixed** position, full width, **64px** tall
- Left: product name "Responsive Tool" (text logo); on `/app` a small `Tool` pill sits next to the name to signal context
- Right: marketing pages show a primary "Open the tool" CTA; the tool page shows a quiet "← Back to home" link
- Border-bottom: 1px subtle divider
- Background: solid surface color (`bg-white/95 backdrop-blur`) so content scrolls cleanly underneath

## URL Input Bar
- Full-width input, prominent (clearly the primary action)
- Placeholder: `Paste a public URL (https://example.com)`
- Submit on Enter or via "Preview" button to the right
- **Clear button** (×) appears inside the input on the right when there is any text
- **Recent-URLs chevron** (▾) sits at the far right of the input, always visible; clicking it toggles the recent-URLs dropdown (see below)
- **Auto-prepend `https://`**: if the user types a bare hostname like `example.com`, validation prepends `https://` before parsing — so most reasonable inputs just work
- **Pre-normalization**: leading/trailing whitespace, control characters, and stray internal whitespace are stripped before validation
- Inline validation: invalid scheme, localhost, private ranges, `.local`, empty, malformed → action-oriented red helper text below the input (one line each)
- **Example chip** (`Try https://example.com`) appears below the input only when it is empty and no error is showing; clicking it fills the input and submits
- **Local-dev info line** appears under the input (or under the example chip / error) when Responsive Tool is running locally — single short line, neutral colour: "Localhost previews are enabled because Responsive Tool is running locally."

### Recent URLs dropdown
- Floating list anchored to the input's left/right edges, opens below the input
- Each row shows the URL (truncated, full URL in `title`) and a relative timestamp ("3 min ago")
- Footer has a privacy note ("Recent URLs are saved locally in your browser.") and a `Clear history` button (disabled when empty)
- Empty state: "No recent URLs yet."
- ARIA: input has `role="combobox"` with `aria-expanded`, `aria-controls`, `aria-activedescendant`; list is `role="listbox"`; rows are `role="option"` with `aria-selected`
- Keyboard map (focus stays on input; rows highlight via `aria-activedescendant`):
  - `↓` from focused input → opens dropdown, first row highlighted
  - `↑`/`↓` while open → move highlight
  - `Enter` while open → fills input + submits with the highlighted URL
  - `Esc` while open → closes dropdown, focus stays on input
  - `Tab` → closes dropdown and follows normal tab order
  - Click outside → closes dropdown
  - Typing in the input → closes dropdown (no in-list filter in MVP)
- Persistence: localStorage, capped at 20 entries, deduped by exact URL, most recent first

### Validation copy (canonical)
| Case | Copy |
|---|---|
| empty | Enter a URL to preview. |
| malformed | That URL doesn't look right. Try something like https://example.com. |
| bad scheme | Only http:// and https:// URLs can be previewed. |
| localhost / loopback | Localhost and loopback addresses can't be embedded. Deploy to a public URL first. |
| `.local` | .local domains can't be embedded. Deploy to a public URL first. |
| link-local (IPv4 169.254/16, IPv6 fe80::/10) | Link-local addresses can't be embedded. Deploy to a public URL first. |
| RFC1918 | Private network addresses can't be embedded. Deploy to a public URL first. |

When Responsive Tool is running locally (hostname `localhost` / `127.0.0.1` / `*.local`), the localhost / `.local` / link-local / RFC1918 rejections are skipped — those URLs are accepted and previewed. The four other rows still apply.

When the tool is running hosted (any other hostname), each of the four private-class rejections is followed by a single appended sentence: "To preview localhost, run Responsive Tool locally — see `docs/LOCAL_DEV.md`."

## Device Toolbar
- Horizontal row of toggleable device chips, grouped by category (mobile / tablet / desktop)
- Each chip shows the device name *and* dimensions inline (e.g., `iPhone SE 375×667`) — no need to hover a tooltip to read sizes
- Selected chips are filled; deselected are outlined
- A **counter** on the left reads `N of M active` and surfaces the "at least one device" rule on hover
- Categories are visually separated by thin vertical dividers
- A **Reset** button on the right restores all default built-in devices in one click; disabled while the active set is exactly the built-in defaults

### Built-in vs custom chips
- **Built-in chips** are simple toggle buttons (current behaviour). They have no `Custom` badge and no `×` delete affordance; they cannot be edited or deleted.
- **Custom chips** are split into two regions inside one chip-shaped pill:
  - Left region: toggle button (name + small `Custom` badge + dimensions)
  - 1px vertical divider
  - Right region: `×` button — `aria-label="Delete <name>"`, `title="Delete custom device"`, instant delete (no confirm)
- Both built-in and custom chips obey the "at least one device must stay active" rule

### `+ Custom` chip and popover
- A dashed-border `+ Custom` chip sits at the end of the toolbar (after all category groups, before Reset)
- Disabled with a tooltip when the user has 20 customs ("Maximum 20 custom devices reached")
- Clicking it opens an inline popover (not a modal) anchored below the chip
- Popover fields: name (required, 1–40 chars, unique among all devices), width (integer 100–4000), height (integer 100–4000), category (mobile / tablet / desktop)
- Orientation is auto-derived from `height > width`
- Inline per-field error messages; cap-reached error shown at the top of the panel
- ARIA: panel is `role="dialog"` with `aria-labelledby`; first field auto-focused on open; `Esc` / Cancel / click-outside closes without saving
- On successful save: popover closes; the new device appears in its category group **and is automatically toggled on** so the user sees an immediate frame

### Guest custom chips (Phase 2D — from share links)
When a recipient opens a share link, sender's custom devices appear in the toolbar as **guest** custom chips. They look the same as a persistent custom but are **read-only**:
- Two badges: `Custom` (white-on-neutral) and `Guest` (amber, distinct from Custom)
- **No `×` delete button** — the recipient cannot delete the sender's devices
- **Not** written to the recipient's `responsive-tool:custom-devices:v1` localStorage
- Toggle-on/off behaves identically to other chips
- Disappear if the recipient reloads `/app` without the `?s=...` param

If the recipient already has a persistent custom with the same ID, the persistent version is used; the guest is dropped silently.

### Copy share link button
- Lives at the far right of the device toolbar (after `Reset`, in the same `ml-auto` group), styled as a primary dark button with a chain icon
- Disabled with the tooltip "Submit a URL first" when no URL has been previewed
- Click action:
  - Builds a share URL from the current state (URL, active devices, customs needed for those active devices, manual zooms)
  - Refuses to copy if the encoded URL exceeds 2 KB ("This session is too large to share as a link.")
  - On success, the button label transiently flips to "Copied!" for ~1.5 s
- A small `info` icon next to the button carries the privacy tooltip "Share links include the URL you're previewing — don't post publicly if it has tokens."

### Share-link recipient hints
- A small amber notice line appears under the URL input when the share link references device IDs the recipient cannot resolve: "Some devices from the shared link are no longer available." Dismissible via an `×` on the line. Auto-clears the moment the user types into the URL input.
- If the share link's URL is rejected by the recipient's environment (e.g., a hosted instance receiving a localhost URL), the existing rejection copy with the `docs/LOCAL_DEV.md` pointer is shown — same as a manual paste — with the URL bar pre-filled so the recipient can see what was attempted.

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
- Scaling is uniform and aspect-ratio preserving; no distortion
- iframe internal scrolling and the workspace's outer scroll are independent — no double scrollbars

### Manual zoom (Phase 2C)
Each frame's title bar has a compact zoom-controls group on the right of the existing Open / Reload buttons:

```
[−]  [N% / N.NN×  pill]  [+]
```

- `−` and `+` step the zoom by 10% (clamped to `[25%, 200%]`); disabled at the bound with an explanatory tooltip
- The pill is the canonical scale display **and** the popover trigger; clicking opens a small menu anchored below it
- Popover content: presets `50% / 75% / 100% / 150% / 200%` plus a `Fit` option that returns the frame to auto-fit (`userZoom = null`)
- The popover's currently active row (matching preset, or `Fit` for auto) is highlighted

**Pill state matrix** — distinct visual treatment for each scale source:

| State | Pill |
|---|---|
| Auto-fit, exactly 1× | transparent / muted, label `100%` |
| Auto-fit, scaled down | neutral fill, decimal label (e.g., `0.96×`) — same as Phase 1C |
| Manual zoom (any value) | dark fill (neutral-900) + white text, percentage label (e.g., `75%`, `200%`) |

Different label *format* (decimal vs. percentage) reinforces the auto-vs-manual distinction beyond colour. Frame outer border is **dashed** whenever `effectiveScale < 1` (auto or manual zoomed-out) and **solid** otherwise.

**Keyboard shortcuts** — intercepted **only when the frame article has focus**:

| Key | Action |
|---|---|
| `Ctrl/Cmd =` (or `+`) | Zoom in by 10% |
| `Ctrl/Cmd -` | Zoom out by 10% |
| `Ctrl/Cmd 0` | Reset to auto-fit |
| `Esc` (with popover open) | Closes popover, focus returns to pill button |

Click anywhere on the article (outside the iframe) brings the article into focus; a visible focus ring appears. Without article focus, the same Ctrl/Cmd shortcuts trigger the browser's native page zoom unchanged.

**Persistence:** `userZoom` is per-frame React state and is **not** persisted in Phase 2C — no localStorage, no URL params. It survives URL submission and reloads but resets to auto when the device is toggled off then on. Share-link encoding is deferred to Phase 2D.

## Empty / loading / error states (polish)
- **Empty state** (no URL submitted): centered headline + supporting copy + an inline `https://example.com` code chip the user can read. The example chip in the URL input area is the actual interactive shortcut.
- **Loading**: three short pulsing skeleton bars (60% / 80% / 40% widths) replace the previous spinner — they read as "page content arriving" rather than "we're stuck"
- **Error**: alert-triangle icon in a soft red circle, headline `Couldn't load this preview`, two-line body explaining the two likely causes, **Retry** + **Open in new tab** buttons (the new-tab button uses the `external` icon)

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
- Left: device name (semibold), dimensions (muted), and — only when scaled — a small **scale pill** (`0.96×`) describing the visual scale via `aria-describedby` and a tooltip ("Visually scaled to fit. The site is rendered at true device width.")
- Right: an always-visible **Open in new tab** icon link and a **reload** icon button (both inline SVG via the shared `Icon` registry)
- Height: 40px; bottom-bordered; subtle muted background to layer below the iframe surface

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
