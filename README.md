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
**Phase 3A — backend architecture documented; Phase 3B (capture PoC) scheduled next.** Phase 2 closed the client-only QA companion (recent URLs + localhost dev-mode bypass + custom devices + manual zoom + share links). Phase 3 is the backend pivot: real screenshot capture, multi-device reports, and the only way to render sites the iframe MVP can't preview (X-Frame-Options / CSP frame-ancestors blocked). Phase 3A delivers documentation only — no code, no dependencies, no infra. The chosen architecture is a separate worker service running Playwright + Cloudflare R2 for temporary blob storage + async job model, with the API gateway in the existing Next.js app. See `docs/PHASE_3_ARCHITECTURE.md` for the canonical reference (comparison matrix, API contract, sub-phase breakdown 3A/3B/3C/3D, abuse model, cost model, security risks, share-state-as-capture-input). Phase 2 deliverables remain in `docs/ARCHITECTURE.md` §11 (share-state) and §10 (browser storage layer).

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
  QA_CHECKLIST.md           # manual smoke test
  LOCAL_DEV.md              # how to self-host for localhost previews
  PHASE_3_ARCHITECTURE.md   # backend pivot reference (worker, R2, API contract, sub-phases)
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
