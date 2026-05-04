# UX Spec

> Purpose: define the product UI in detail without a design tool. Source of truth for layout, states, and interaction.

## Main App Layout
A vertical stack:

```
┌──────────────────────────────────────────────────────────┐
│ Header                                                   │
├──────────────────────────────────────────────────────────┤
│ URL input area                                           │
├──────────────────────────────────────────────────────────┤
│ Device preset toolbar                                    │
├──────────────────────────────────────────────────────────┤
│                                                          │
│                    Preview workspace                     │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

- Header, URL input, and toolbar are sticky to the top
- Preview workspace fills remaining viewport height and scrolls horizontally on desktop

## Header
- Left: product name "Responsive Tool" (text logo, no decoration)
- Right: minimal — placeholder slot for future actions (export, sign-in)
- Height: ~56px
- Border-bottom: 1px subtle divider

## URL Input Area
- Full-width input, prominent (clearly the primary action)
- Placeholder: `Paste a public URL (https://…)`
- Submit on Enter or via "Preview" button to the right
- Inline validation: invalid scheme, empty, malformed → red helper text below
- Recent URLs: dropdown chevron on the right shows the current session's history (Phase 2)

## Device Preset Toolbar
- Horizontal row of toggleable preset chips (e.g., `iPhone SE`, `iPad`, `Desktop 1280`)
- Selected presets are filled; deselected are outlined
- A `+ Custom` chip opens a dimension entry (Phase 2)
- Clicking a chip toggles that preset's frame in the workspace

## Preview Workspace
- Renders one `device-frame` per active preset
- Layout: horizontal row, each frame at its own width, gap of 24px between frames
- Workspace scrolls horizontally when total width exceeds viewport
- Background: neutral light grey so frames stand out
- Padding: 24px around the frame row

## Device Frame Component
```
┌─ iPhone SE · 375 × 667 ──────────── ⟳ ┐
│                                       │
│           [iframe content]            │
│                                       │
└───────────────────────────────────────┘
```
- Header strip above the iframe: device label + dimensions on the left, reload icon on the right
- Iframe is the preset's exact width and height
- Border: 1px subtle, rounded corners
- Shadow: soft drop shadow to lift off the workspace background

## Empty State
- Shown when no URL has been entered
- Centered in the workspace area
- Icon/illustration placeholder + headline + supporting text:
  - Headline: `Preview any URL across devices`
  - Supporting: `Paste a public URL above to get started.`

## Loading State
- Per-frame: skeleton or spinner overlaid on the iframe area until the iframe `load` event fires
- Global: when a URL is first submitted, the workspace shows a brief overall loading indication then resolves to per-frame states

## Error State
Each error has a distinct, actionable message:
- **Invalid URL** — under the input, before any frame renders
- **Refused to embed** (X-Frame-Options / frame-ancestors) — frame-level: `This site refuses to be embedded. Open in new tab ↗`
- **Mixed content** — frame-level: `Cannot load HTTP content over HTTPS. Try the https:// version.`
- **Network error / timeout** — frame-level: `Couldn't load this URL. Retry?`

Errors stay scoped to the affected frame; other frames keep working.

## Responsive Behavior
- **Desktop (≥1024px):** full layout, horizontal frame row with horizontal scroll
- **Tablet (640–1023px):** header + URL input + toolbar still horizontal but condensed; frames stack vertically with horizontal scroll only inside frames if needed
- **Mobile (<640px):** workspace stacks frames vertically; toolbar becomes a horizontally scrollable chip row; URL input expands to full width
- Note: the tool is primarily a desktop tool; mobile is for spot-checking only

## Spacing & Hierarchy
- Base spacing unit: 8px
- Section padding: 24px
- Frame gap: 24px
- Type scale: title 20px / body 14px / helper 12px
- Hierarchy: URL input is the visual anchor; toolbar is secondary; header is muted
- Color: neutral palette with one accent color for primary actions and selected states

## Interaction Notes
- Enter in URL input → preview
- Click on a preset chip → toggle preset (frame appears/disappears with a brief fade)
- Click reload on a frame → reload that frame only
- Global reload (header/toolbar) → reload all frames
- All frame controls remain reachable on keyboard (Tab order: input → preview button → preset chips → frame controls)
- No modal dialogs in MVP — all states are inline
