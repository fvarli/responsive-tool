# QA Checklist

> Purpose: manual verification list run before any phase is marked ✅. Pair this with `npm run lint` and `npm run build` — those catch code-level issues; this catches behavior.

Use it like a smoke test: tick each item against `npm run dev` (default `http://localhost:3000`) in the latest stable Chromium. Note any divergence.

## URL validation (`/app`)

### Hosted-mode rejections (run via `npm run build && npm run start` or with the tool deployed at any non-localhost host)
- [ ] Empty submit → "Enter a URL to preview."
- [ ] `not a url` → "That URL doesn't look right…"
- [ ] `ftp://example.com` → "Only http:// and https:// URLs can be previewed."
- [ ] `javascript:alert(1)` → same scheme rejection
- [ ] `localhost`, `localhost:3000`, `http://localhost` → localhost rejection **+** appended "To preview localhost, run Responsive Tool locally — see docs/LOCAL_DEV.md."
- [ ] `127.0.0.1`, `0.0.0.0`, `::1` → loopback rejection + the same appended sentence
- [ ] `192.168.1.1`, `10.0.0.1`, `172.20.0.1` → private-range rejection + the same appended sentence
- [ ] `169.254.1.1`, `https://[fe80::1]` → link-local rejection + the same appended sentence
- [ ] `mysite.local` → `.local` rejection + the same appended sentence

### Pre-normalization (both modes)
- [ ] `example.com` (no scheme) → auto-prepended to `https://example.com` and previewed
- [ ] Pasted URL with leading/trailing whitespace or stray tabs → trimmed and previewed
- [ ] Clear button (×) appears when input has text; clicking it empties + dismisses any error
- [ ] Example chip ("Try https://example.com") appears only when input is empty and no error; clicking it submits

### Local-dev mode (run via `npm run dev`; the tool is at `http://localhost:3000`)
- [ ] An info line under the URL input reads "Localhost previews are enabled because Responsive Tool is running locally."
- [ ] `http://localhost:3000` → accepted; iframe loads (or fails per usual iframe rules)
- [ ] `localhost:3000` → auto-prepended to `https://localhost:3000`; accepted by validation, but iframe likely fails because most dev servers serve `http`. **Tip:** type `http://localhost:3000` explicitly for dev-server previews.
- [ ] `127.0.0.1`, `192.168.1.1`, `10.0.0.1`, `mysite.local`, `169.254.1.1` → all accepted by validation in local-dev mode (iframe behavior varies)

## Share links

### Copy
- [ ] The Copy share link button is disabled when no URL has been submitted; tooltip reads "Submit a URL first"
- [ ] After submitting any URL, the button enables
- [ ] Clicking it copies a URL of the form `<origin>/app?s=...` to the clipboard
- [ ] The button label transiently flips to "Copied!" for ~1.5s, then reverts
- [ ] An `info` icon next to the button shows the privacy tooltip on hover
- [ ] An over-large session (e.g., many active customs / many zooms) refuses to copy with an inline error: "This session is too large to share as a link…"

### Round-trip
- [ ] Copy a session that has: a public URL, three active devices including one custom, the custom set to 75%, a built-in set to 200%
- [ ] Paste the copied URL into a new private/incognito window. All four pieces of state match the sender's exactly: URL pre-filled and previewed, three active devices, custom appears with `Custom` and `Guest` badges, both zooms applied at the same percentages
- [ ] Open DevTools → Application → localStorage in the recipient window. The persistent `responsive-tool:custom-devices:v1` and `responsive-tool:recent-urls:v1` keys are unchanged (no guest writes)

### Guest devices
- [ ] Guest custom chip shows both `Custom` and `Guest` badges
- [ ] Guest custom chip has **no** `×` delete button
- [ ] If recipient already has a persistent custom with the same ID, their persistent version renders (the guest is dropped silently)
- [ ] Reloading `/app` without `?s=...` drops all guests; persistent customs remain

### Stale / missing IDs
- [ ] Hand-craft a share URL with `d` containing one valid built-in and one made-up id. The made-up id is silently filtered; the built-in renders. The amber "Some devices…" notice appears under the URL input. Clicking the `×` on the notice dismisses it.
- [ ] Hand-craft a share URL with all unknown IDs. Recipient falls back to `DEFAULT_ACTIVE_DEVICE_IDS` and the same notice is shown.

### Validation pass-through
- [ ] On a hosted recipient (production build, non-localhost host), a share link with `u=http://localhost:3000` shows the existing localhost rejection copy + the `docs/LOCAL_DEV.md` line. The URL bar is pre-filled so the recipient sees what was attempted.
- [ ] On a local recipient (`npm run dev`), the same share link previews successfully.

### Version mismatch
- [ ] Hand-craft a share URL with `v: 99` in the JSON. Recipient opens it; the page behaves like plain `/app` (no errors, default state, no notice).

### Encoding determinism
- [ ] Open a session, click Copy, save the URL. Open the same URL in incognito, click Copy in incognito without changing anything. Both copied URLs are byte-identical.

### URL length
- [ ] A typical session URL stays well under 1 KB
- [ ] An edge-case session (e.g., 8+ active customs all with manual zooms) either stays under 2 KB or correctly refuses to copy with the size-error toast

### Browser history (known limitation)
- [ ] In the same tab, clicking Back/Forward through different `?s=...` URLs does NOT re-hydrate state. Reload is the workaround. (Documented; not a bug.)

## Manual zoom

### Buttons
- [ ] Each frame's title bar shows zoom controls: `−`, scale-pill (clickable), `+`
- [ ] `+` from auto state locks to manual at `autoScale + 10%`; pill switches to dark accent + percent format
- [ ] `−` from auto state locks to manual at `autoScale − 10%`
- [ ] At 200%, `+` is disabled with a tooltip "Maximum zoom (200%)"
- [ ] At 25%, `−` is disabled with a tooltip "Minimum zoom (25%)"
- [ ] Repeated `+` / `−` presses don't drift past two decimals (no `0.30000000000000004`)

### Popover
- [ ] Clicking the scale-pill opens a popover with presets: 50% / 75% / 100% / 150% / 200% and `Fit`
- [ ] Each preset locks the frame at that exact scale; closes the popover; focus returns to the pill
- [ ] `Fit` returns the frame to auto-fit; pill style switches back to neutral (or no pill)
- [ ] When manual matches a preset, that row is visibly active in the popover
- [ ] When auto, `Fit` is the active row
- [ ] Esc closes the popover; focus returns to the pill button
- [ ] Click outside the popover closes it

### Keyboard
- [ ] Click anywhere on the article (outside the iframe) → article gains focus (visible focus ring)
- [ ] `Ctrl/Cmd =` (or `+`) zooms in; only when article has focus
- [ ] `Ctrl/Cmd -` zooms out; only when article has focus
- [ ] `Ctrl/Cmd 0` resets to auto-fit
- [ ] Without article focus, the same shortcuts trigger the browser's native page zoom (we don't intercept globally)
- [ ] Clicking inside the iframe transfers focus into the iframe; the article-scoped shortcut no longer intercepts (browser native zoom takes over). Clicking the title bar / non-iframe area returns focus to the article.

### Visual distinction
- [ ] Auto, fits at 1× → transparent/muted pill reading `100%`; solid border
- [ ] Auto, scaled down → neutral pill with `0.NN×` (decimal); dashed border
- [ ] Manual at 100% → dark pill with `100%`; solid border
- [ ] Manual `< 1` → dark pill with `N%`; dashed border
- [ ] Manual `> 1` → dark pill with `N%`; solid border (zoomed-in, not shrunk)

### Persistence and survival
- [ ] Zoom does **not** persist across page reload (Phase 2C scope)
- [ ] Zoom **does** persist across URL submission (manual lock survives)
- [ ] Zoom **does** persist across per-frame reload and global reload
- [ ] Toggling the device off then on resets to auto (component unmount = fresh state)

### Layout and overflow
- [ ] At 200% on Desktop 1280, frame is much larger; workspace gains horizontal scroll if needed; the page itself does not gain a horizontal scrollbar
- [ ] iframe's own scrollbars (if present) still work normally inside the scaled frame; no double scrollbars on the frame container
- [ ] aria-describedby on the iframe area changes between auto-scaled and manual-zoomed copy (verify in DOM inspector or a screen reader)

## Custom devices

### Add
- [ ] `+ Custom` chip is visible at the end of the toolbar (after the desktop group, before Reset)
- [ ] Clicking `+ Custom` opens the popover; the Name field receives focus
- [ ] Save with all valid fields → popover closes, the new chip appears in its category group with the `Custom` badge, and the device is auto-activated (frame appears)
- [ ] Counter increments by one (both N and M)
- [ ] Save with empty name → "Name is required."
- [ ] Save with 41-char name → "Name must be 40 characters or fewer."
- [ ] Save with name matching a built-in (case-insensitive, e.g. `iphone se`) → "A device with that name already exists."
- [ ] Save with name matching another custom → same uniqueness error
- [ ] Save with width=50 → range error
- [ ] Save with width=5000 → range error
- [ ] Save with height=99 → range error
- [ ] Save with width=1.5 (non-integer) → range error
- [ ] Save with width=375, height=667 (matches iPhone SE dims) but unique name → accepted (duplicate dims are allowed)
- [ ] Esc / Cancel button / click outside closes popover without saving

### Cap
- [ ] Add 20 customs → 21st add via the form shows the cap error at the top of the popover
- [ ] At 20 customs the `+ Custom` chip itself becomes disabled with the tooltip "Maximum 20 custom devices reached"

### Render
- [ ] Custom chip shows: name + `Custom` badge + W×H + `×`
- [ ] Built-in chips have no `Custom` badge and no `×`
- [ ] Custom chips appear inside their category group, after the built-ins
- [ ] Toggling a custom on/off behaves identically to a built-in (counter updates, last-active rule applies)

### Delete (atomic transition)
- [ ] Delete an inactive custom → chip disappears; M decrements; N unchanged; localStorage no longer contains it
- [ ] Delete an active custom (alongside others) → chip disappears; that frame disappears; both N and M decrement
- [ ] Delete the only-currently-active custom (all built-ins toggled off, only one custom active) → built-in defaults reactivate; counter shows "4 of M-1 active"
- [ ] Delete a custom that isn't in `activeDeviceIds` → no spurious activation, no flicker
- [ ] After every delete, page reload reflects the same merged list (persistence verified)

### Reload behavior
- [ ] Add three customs, reload page → all three present in the toolbar; built-ins are active, customs are inactive
- [ ] Active state from before the reload is **not** preserved (per Phase 2B scope)

### Cross-tab (known limitation)
- [ ] Open two tabs at `/app`. In Tab A, add a custom. Tab B does not see it until Tab B reloads. Acceptable per ARCHITECTURE §10.

## Recent URLs dropdown
- [ ] Chevron (▾) is visible at the right of the URL input
- [ ] Clicking the chevron opens the dropdown; clicking again closes it
- [ ] `↓` while focused on the empty input opens the dropdown and highlights the first row
- [ ] `↑`/`↓` while open move the highlight; `Enter` selects (fills input + submits + closes); `Esc` closes; `Tab` closes
- [ ] Click outside the dropdown closes it
- [ ] Typing in the input closes the dropdown
- [ ] Successful submit pushes the URL to the top of the list (most recent first)
- [ ] Re-submitting an existing URL dedupes (no duplicate row; moves to top)
- [ ] After 21 distinct submits, the oldest entry has been dropped (cap at 20)
- [ ] Each row shows the truncated URL and a relative timestamp ("just now", "3 min ago", "2 hr ago", "1 day ago")
- [ ] Empty state shows "No recent URLs yet."
- [ ] `Clear history` empties the list and shows the empty state; reload confirms persistence is gone
- [ ] Recent URLs survive a page reload (persisted to `localStorage` under key `responsive-tool:recent-urls:v1`)
- [ ] (Known limitation, no fix needed) Two open tabs do not see each other's recent URLs until a tab is reloaded

## Happy path
- [ ] `https://example.com` renders 4 frames: iPhone SE, iPhone 14 Pro, iPad, Desktop 1280
- [ ] Each frame's title bar shows `Name`, `W×H`, and (for Desktop 1280 on a typical laptop) a `0.NN×` pill
- [ ] Always-visible "Open in new tab" link in each frame's title bar opens the URL in a new tab

## Reload
- [ ] Per-frame reload button on a single frame remounts only that frame (skeleton appears, then loads)
- [ ] Submitting the same URL again reloads all frames

## Device toolbar
- [ ] Counter reads `4 of 4 active` initially
- [ ] Each chip shows `Name W×H`
- [ ] Toggling a chip off removes its frame from the workspace; counter decrements
- [ ] When only one chip is active, that chip is disabled with a tooltip; counter shows the lock reason on hover
- [ ] **Reset** button is disabled when all 4 are active; otherwise it restores all 4 with one click

## Auto-scaling
- [ ] On a wide window (≥1700px) Desktop 1280 renders at 1× (no pill)
- [ ] On a typical laptop (~1280–1366px window) Desktop 1280 renders at <1× (pill visible)
- [ ] Resizing the browser narrower live-updates each frame's scale; pill appears/disappears as needed
- [ ] Scaled frames have a **dashed** outer border; unscaled frames have a **solid** border
- [ ] Scrolling inside the iframe still works; no double scrollbars
- [ ] Page itself does not gain a horizontal scrollbar at any common viewport size

## Error paths
- [ ] Unreachable host (e.g., `https://this-host-definitely-does-not-exist.example`) → after 10s the frame shows the error block (alert icon, "Couldn't load this preview", Retry + Open in new tab)
- [ ] Header-blocked site (e.g., `https://www.google.com`) → frame shows the browser's refusal page **inside** the iframe; the error block does **not** appear (this is a known limitation; documented in ARCHITECTURE §7). The "Open in new tab" link in the title bar is the escape hatch.
- [ ] Retry on the error block re-attempts the load

## Marketing landing (`/`)
- [ ] H1 reads "Responsive testing for modern websites"; appears exactly once on the page
- [ ] Subhead mentions desktop, tablet, mobile naturally
- [ ] "How it works" section visible with three numbered steps
- [ ] "Built for" section visible with four persona cards
- [ ] FAQ section uses `<dl>`/`<dt>`/`<dd>` (visible "Frequently asked questions" heading)
- [ ] CTA buttons in hero, header, and footer all link to `/app`
- [ ] View source: a single `<script type="application/ld+json">` is present with `WebApplication` schema

## Accessibility
- [ ] Tab order on `/app`: URL input → Clear button (when present) → Recent-URLs chevron → Preview → device chips → Reset → frame controls (Open / Reload)
- [ ] Visible focus rings on all interactive elements
- [ ] Validation errors announce via `role="alert"`
- [ ] Loading skeletons announce via `aria-live="polite"`
- [ ] Scaled-frame pill is described to assistive tech via `aria-describedby`
- [ ] URL input has `role="combobox"` with `aria-expanded`/`aria-controls`/`aria-activedescendant` while the recent-URLs dropdown is open
- [ ] Recent-URLs list has `role="listbox"`; each row has `role="option"` with `aria-selected`

## Responsive (the tool itself)
- [ ] At 1280px viewport: input + toolbar fit on one row each; workspace usable
- [ ] At 1024px: toolbar wraps gracefully; URL input remains primary
- [ ] At 768px: toolbar wraps further; chips become a horizontally scrollable group
- [ ] At 375px: layout stacks; tool is functional for spot-checks (mobile is not the primary target)

## Capture (Phase 3C, requires `NEXT_PUBLIC_CAPTURE_ENABLED=true` + worker)

Feature-flag gating
- [ ] With `NEXT_PUBLIC_CAPTURE_ENABLED` unset or false: per-frame camera icon is hidden; Capture-all button is hidden
- [ ] With `NEXT_PUBLIC_CAPTURE_ENABLED=true` but the worker unreachable: per-frame click → red `alert` icon with retry; Capture-all click → frames flip to `failed` with a network/service error

Per-frame capture (single-device batch)
- [ ] Click camera on one frame: state goes idle → submitting → queued → running → succeeded with Download CTA
- [ ] Network panel shows POST `/api/v1/captures` with `shareState.d.length === 1` and a 202 response containing `batchId` + `frames[0]`
- [ ] Subsequent GETs hit `/api/v1/captures/<batchId>`, **not** `<jobId>`
- [ ] Download CTA opens / saves the PNG; ✕ dismisses the frame back to idle

Capture-all (multi-device batch)
- [ ] With 2+ active devices and a valid URL, Capture-all shows `Capture all` enabled
- [ ] Click Capture-all: every active frame flips to queued, then running, then succeeded concurrently
- [ ] On full success: toolbar shows `Captured N of N · ✕`; per-frame Download CTAs all available
- [ ] ✕ on the summary clears it; toolbar returns to idle Capture-all

Stop (cancel-all)
- [ ] During an in-flight batch, Capture-all button shows `Stop` (red, stop icon)
- [ ] Click Stop within ~1–2 s: queued frames flip to neutral `Cancelled` pill; running frames may complete and show Download CTA, or terminal as cancelled
- [ ] Final aggregate is `cancelled` (all queued, none ran) or `succeeded_with_failures` (some ran, some cancelled); toolbar reflects accordingly

Still running + Check now
- [ ] To exercise this, point at a slow target or temporarily reduce `CAPTURE_POLL_BUDGET_MS`. At the 60 s mark with non-terminal frames, those frames flip to neutral `Still running…` pill + `Check now` button
- [ ] Click Check now on any non-terminal frame: polling resumes; eventually frames reach a terminal state
- [ ] Multiple rapid Check-now clicks do not start multiple pollers (only one in-flight)

succeeded_with_failures + Retry failed
- [ ] In a 4-frame batch with at least one failure: aggregate becomes `succeeded_with_failures`; toolbar shows `Captured 3 of 4 · Retry failed · ✕`
- [ ] Click Retry failed: only the failed devices re-enter the capture flow; succeeded frames keep their succeeded state and Download CTA
- [ ] If retry succeeds: new summary `Captured 1 of 1 · ✕` covering only the retry batch; the prior succeeded frames are still downloadable

Mutual exclusion
- [ ] While a per-frame capture is in-flight: Capture-all shows disabled `Capture all` with title `Capture in progress on a frame`
- [ ] While Capture-all is in-flight: every per-frame camera icon is disabled with title `Another capture is in progress`
- [ ] At all times, exactly one capture session can be in-flight

Cancelled and Still running pill accessibility
- [ ] `Cancelled` pill is grey, not red; ✕ has `aria-label="Dismiss cancelled capture"`
- [ ] `Still running…` pill is grey; `Check now` button has `aria-label="Check capture status now"`
- [ ] No console warnings during state transitions

## Cross-browser
- [ ] Chromium (latest) — all of the above
- [ ] Firefox (latest) — all of the above; note any visual divergence (especially `backdrop-blur` and `radial-gradient` rendering)

---
**Sign-off:** before marking a phase ✅ in `docs/ROADMAP.md`, the engineer running QA pastes the date and a note of any items that failed (and a tracking issue / follow-up). Items requiring real-device testing or external hosts may be deferred with a note.
