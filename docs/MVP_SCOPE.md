# MVP Scope

> Purpose: define exactly what ships in v1 and what does not.

## MVP Assumptions
- **Web app** — runs entirely in the browser; no install
- **Public URL preview first** — only publicly reachable URLs are supported in MVP
- **No auth in MVP** — no accounts, no projects, no saved sessions
- **Screenshot / export after MVP** — exports are explicitly post-MVP

## In-Scope (MVP)
- URL input with basic validation (must be `http(s)://`, public)
- Predefined device presets (small curated set: e.g. mobile, tablet, desktop)
- Side-by-side preview workspace rendering each active preset in an iframe
- Per-frame device label and dimensions
- Empty / loading / error states for the preview area
- Per-frame and global reload actions
- Responsive layout for the tool's own UI (desktop-first)

## Out of Scope (MVP)
- User accounts, sign-in, saved projects
- Screenshot capture, PDF export, share links
- Custom user-defined device presets
- Behind-auth previews, local-file previews, browser extension
- Cross-browser engines (Firefox / Safari rendering)
- Performance metrics, accessibility audits
- Network throttling, geolocation, user-agent spoofing
- Team collaboration features

## Success Criteria
- A user can paste a URL and see it rendered across all preset devices in under 5 seconds on a typical broadband connection
- Sites that refuse to embed (X-Frame-Options / frame-ancestors) are clearly surfaced with an actionable message
- The UI is usable on a 1280px-wide laptop and degrades gracefully on tablets
- Zero blocking errors on the happy path across the latest two stable Chromium versions
