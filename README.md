# Responsive Tool

A web app for previewing any public URL across multiple device sizes side-by-side.

## Target Users
- Frontend developers verifying responsive layouts
- Designers reviewing breakpoints in-browser
- QA engineers spot-checking sites across device widths
- Agencies and freelancers presenting work to clients

## MVP Summary
Paste a public URL, see it rendered simultaneously inside a set of device-sized iframes (mobile, tablet, desktop). No login, no backend, no exports — just fast cross-device preview.

## Stack
**Next.js (App Router) + TypeScript + Tailwind CSS.**
- Next.js 16, React 19, TypeScript, Tailwind v4
- App Router with `src/` directory
- SEO-ready metadata from day one
- shadcn/ui-compatible structure (no UI components installed yet)

## Status
**Phase 2 — QA Companion complete.** Phase 2D ships shareable session links: a `Copy share link` button next to `Reset` builds a single `/app?s=<base64url>` URL that encodes the current URL, active devices, any guest custom devices needed, and per-frame manual zoom (as integer percent). Recipient hydration is one-shot client-only via `useEffect` (no `useSyncExternalStore` for this flow) and **never writes to recipient localStorage** — guest customs live in memory only and disappear if the recipient navigates to plain `/app`. URL validation runs through the existing pipeline, so a localhost URL shared to a hosted recipient is rejected with the usual `LOCAL_DEV.md` pointer. No compression, no new dependencies, 2 KB hard size cap. See `docs/ARCHITECTURE.md` §11 for the share-state contract, encoding format, and hydration flow; `docs/UX_SPEC.md` for the Copy button, guest chip rendering, and recipient hints; `docs/QA_CHECKLIST.md` for the new "Share links" smoke list.

True screenshot / PDF / image export remains explicitly deferred to **Phase 3** (needs a backend + headless browser).

## Development

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint
npm run build
```

## Project Structure
```
src/
  app/
    layout.tsx           # root layout + SEO metadata + metadataBase
    page.tsx             # marketing landing (/) + WebApplication JSON-LD
    app/page.tsx         # tool route wrapper (/app)
    globals.css
  components/
    layout/SiteHeader.tsx
    marketing/
      HeroSection.tsx
      HowItWorksSection.tsx
      UseCasesSection.tsx
      FaqSection.tsx
    tool/
      ToolShell.tsx          # client island with state + share-link hydration
      UrlInput.tsx           # combobox-pattern input + recent-URLs dropdown
      UrlHistoryDropdown.tsx
      DeviceToolbar.tsx      # built-in + custom + guest chips; +Custom; Copy share link
      CustomDevicePopover.tsx
      CopyShareLinkButton.tsx
      PreviewWorkspace.tsx
      DeviceFrame.tsx        # title bar + scaled iframe + zoom controls
      ZoomControls.tsx       # per-frame zoom (−/+/popover)
    ui/Icon.tsx              # inline-SVG icon registry
  lib/
    constants.ts             # SITE, ROUTES, sizing, EXAMPLE_URL, SITE_URL, ZOOM_*
    devices.ts               # Device type + BUILTIN_DEVICES registry
    customDevices.ts         # external-store custom device registry (cap 20)
    recentUrls.ts            # localStorage-backed recent URLs (cap 20)
    shareState.ts            # share-link encoding (?s=base64url JSON, v=1)
    urlValidation.ts         # public-URL validator (pre-normalize + auto-prepend + env-aware)
docs/                    # product foundation (do not delete)
  QA_CHECKLIST.md        # manual smoke test
  LOCAL_DEV.md           # how to self-host for localhost previews
```

## QA
Before marking a phase ✅, walk through `docs/QA_CHECKLIST.md` against `npm run dev` and tick each item.

## Documentation
- [Product Brief](docs/PRODUCT_BRIEF.md)
- [MVP Scope](docs/MVP_SCOPE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [UX Spec](docs/UX_SPEC.md)
- [Claude Workflow](docs/CLAUDE_WORKFLOW.md)
