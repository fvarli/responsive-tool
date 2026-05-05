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
**Phase 2B — Custom device sizes complete.** Builds on Phase 2A with a user-managed custom device registry (localStorage, cap 20, name uniqueness, `100`–`4000` px bounds, instant delete with an atomic state-integrity contract). The `+ Custom` chip in the toolbar opens an inline form; saved customs render as split chips with a `Custom` badge and an `×` delete affordance. Built-ins remain immutable. `activeDeviceIds` is not persisted — each session starts with the four built-ins active. See `docs/ROADMAP.md` for the phase plan, `docs/ARCHITECTURE.md` §3 for the device model + atomic delete contract and §10 for the storage layer, and `docs/QA_CHECKLIST.md` for the manual smoke test.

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
      ToolShell.tsx          # client island with state
      UrlInput.tsx           # combobox-pattern input + recent-URLs dropdown
      UrlHistoryDropdown.tsx
      DeviceToolbar.tsx      # built-in + custom chips, + Custom popover trigger
      CustomDevicePopover.tsx
      PreviewWorkspace.tsx
      DeviceFrame.tsx        # title bar + scaled iframe
    ui/Icon.tsx              # inline-SVG icon registry
  lib/
    constants.ts             # SITE, ROUTES, sizing, EXAMPLE_URL, SITE_URL
    devices.ts               # Device type + BUILTIN_DEVICES registry
    customDevices.ts         # external-store custom device registry (cap 20)
    recentUrls.ts            # localStorage-backed recent URLs (cap 20)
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
