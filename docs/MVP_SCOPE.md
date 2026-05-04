# MVP Scope

> Purpose: define exactly what ships in v1 and what does not.

## MVP Assumptions
- **Web app** — runs entirely in the browser; no install
- **Public URLs only** — only publicly reachable `http(s)` URLs are supported
- **No localhost / dev URLs** — `localhost`, `127.0.0.1`, private RFC1918 ranges, and `*.local` hosts are explicitly rejected by URL validation
- **No authentication** — no accounts, no projects, no saved sessions
- **No screenshot / export** — exports are explicitly post-MVP
- **No sync scrolling** — each frame scrolls independently; cross-frame scroll synchronization is out of scope

## In-Scope
- URL input with validation (must be `http(s)://`, public, non-localhost)
- Predefined device presets (small curated set: mobile, tablet, desktop)
- Multi-device preview workspace rendering each active preset in its own iframe
- Per-frame device label and dimensions
- Empty / loading / error states
- Per-frame and global reload actions
- Independent per-frame scrolling
- Responsive layout for the tool's own UI (desktop-first)

## Out of Scope
- Public URL exclusions: localhost, 127.0.0.1, private network ranges, `*.local`, behind-auth pages, local files
- User accounts, sign-in, saved projects
- Screenshot capture, PDF export, share links
- Custom user-defined device presets
- Synchronized scrolling across frames
- Cross-frame interaction mirroring (clicks, form input)
- Cross-browser engines (Firefox / Safari rendering)
- Performance metrics, accessibility audits
- Network throttling, geolocation, user-agent spoofing
- Team collaboration features
- Browser extension or desktop wrapper

## Success Criteria
- A user can paste a public URL and see it across all preset devices in under 5 seconds on a typical broadband connection
- Sites that refuse to embed (X-Frame-Options / frame-ancestors) are clearly surfaced with an actionable message
- The UI is usable on a 1280px-wide laptop and degrades gracefully on tablets
- Zero blocking errors on the happy path across the latest two stable Chromium versions
