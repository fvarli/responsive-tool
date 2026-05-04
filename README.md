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
**Phase 1B — Preview engine implemented.** Marketing landing, tool shell, URL input with public-only validation, device toolbar, and a multi-iframe preview workspace with per-frame viewport scaling, loading/error/timeout states, and per-frame reload are in place. See `docs/ROADMAP.md` for the phase plan and `docs/ARCHITECTURE.md` for technical details.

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
    layout.tsx           # root layout + SEO metadata
    page.tsx             # marketing landing (/)
    app/page.tsx         # tool route wrapper (/app)
    globals.css
  components/
    layout/SiteHeader.tsx
    marketing/HeroSection.tsx
    tool/
      ToolShell.tsx          # client island with state
      UrlInput.tsx
      DeviceToolbar.tsx
      PreviewWorkspace.tsx
      DeviceFrame.tsx        # title bar + scaled iframe
  lib/
    constants.ts
    devices.ts               # Device type + DEVICES registry
    urlValidation.ts         # public-URL validator
docs/                    # product foundation (do not delete)
```

## Documentation
- [Product Brief](docs/PRODUCT_BRIEF.md)
- [MVP Scope](docs/MVP_SCOPE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [UX Spec](docs/UX_SPEC.md)
- [Claude Workflow](docs/CLAUDE_WORKFLOW.md)
