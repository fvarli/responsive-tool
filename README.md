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
**Phase 1C — Polish complete.** Builds on the Phase 1B preview engine with UX polish (elevated control band, inline-SVG icon registry, redesigned device-frame title bar with always-visible Open-in-new-tab, scale pill + dashed border on scaled frames, three-bar skeleton loader), URL input affordance (clear button, example chip, auto-prepend `https://` for bare hostnames, action-oriented validation copy), device toolbar usability (counter, dimensions on chips, Reset), and a richer landing page (How it works, Use cases, FAQ) with `WebApplication` JSON-LD. See `docs/ROADMAP.md` for the phase plan, `docs/ARCHITECTURE.md` for technical details, and `docs/QA_CHECKLIST.md` for the manual smoke test.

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
      UrlInput.tsx
      DeviceToolbar.tsx
      PreviewWorkspace.tsx
      DeviceFrame.tsx        # title bar + scaled iframe
    ui/Icon.tsx              # inline-SVG icon registry
  lib/
    constants.ts             # SITE, ROUTES, sizing, EXAMPLE_URL, SITE_URL
    devices.ts               # Device type + DEVICES registry
    urlValidation.ts         # public-URL validator (pre-normalize + auto-prepend)
docs/                    # product foundation (do not delete)
  QA_CHECKLIST.md        # manual smoke test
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
