# Phase 3 — Screenshots & Reports (Architecture)

> Canonical architectural reference for the Phase 3 backend pivot. Read this first if you're picking up Phase 3B/3C/3D implementation. Phase 3A delivers this document; no code yet.

## TL;DR

- Phase 2 closed the client-only QA companion. Phase 3 is the **backend pivot** — real screenshot capture, multi-device reports, and the only way to render sites the iframe MVP can't preview.
- Chosen approach: **separate worker service running Playwright + temporary Cloudflare R2 object storage + async job model**.
- Frontend stays on Vercel. API gateway routes live in the existing Next.js app and proxy to the worker.
- Phase 3A delivers documentation only. Phase 3B is a minimal capture PoC. Phase 3C adds Redis + multi-frame UX. Phase 3D ships report generation.

## 1. Why this is a backend pivot

Three product needs converge:

1. **Export.** Users want a one-pager they can hand to a client showing the site at every active device size. Today the workaround is OS-level screenshots, manually arranged. Phase 2D's share link captures *intent* but not *pixels*.
2. **Blocked-iframe rendering.** Sites that set `X-Frame-Options: DENY` or CSP `frame-ancestors` cannot be previewed in the iframe MVP. The browser fires `load` and renders a refusal page inside the frame. **Playwright loads pages directly, not in an iframe** — so XFO and CSP frame-ancestors don't apply. Phase 3 captures will work for sites that today cannot be previewed at all.
3. **Combined reports.** A 4-device PNG composite or PDF is most useful as a single artefact. That requires server-side stitching (browsers can't reasonably composite cross-frame images at fidelity).

All three need a Node process running Chromium. None of them fit cleanly into Vercel's serverless functions.

## 2. Three approaches considered

| Concern | A) Next.js API + Playwright | B) Separate worker + Playwright | C) 3rd-party screenshot API |
|---|---|---|---|
| Vercel hosting | **Blocked.** Chromium ~300 MB > 250 MB function limit. `@sparticuz/chromium` workarounds are fragile and have 60 s caps. | n/a (separate service) | works (small fetch wrapper) |
| Cold start | 3–8 s if it works | ~0 s warm; 10–30 s scale-from-zero | provider-side seconds |
| Memory ceiling per capture | 3 GB on Vercel Pro | 1–4 GB on small Fly.io VM | provider-defined |
| Cost @ 1k captures/day | infeasible to operate | **$10–30/mo** | ~$100–200/mo |
| Cost @ 100k captures/day | n/a | $50–150/mo | $300–500/mo |
| Operational burden | 1 deploy, 1 platform | 2 deploys, container, queue, blob | 1 deploy, vendor relationship |
| Vendor lock-in | low | low | **high** (provider outages = our outages) |
| Data egress / privacy | URL stays in our infra | URL stays in our infra | **target URL sent to a third party** |
| Blocked-iframe support | yes | yes | yes |
| Custom viewport per device | yes | yes | partial (provider-dependent) |
| Combined report (PNG/PDF) | yes (slow) | yes (clean) | partial |
| MVP fit | **No** | **Yes** | Yes (with cost/lock-in concerns) |
| Long-term fit | No | Yes | Marginal |

### Recommendation
**Approach B — separate worker service + Playwright + temporary R2 object storage.**

Reasons:
- **Reliability.** Playwright wants a long-lived Node process with the full Chromium binary. Vercel functions are the wrong runtime.
- **Cost.** ~5–10× cheaper than per-screenshot 3rd-party pricing at MVP scale; the gap widens as traffic grows.
- **Privacy.** Target URLs (which may carry session tokens) never leave our infrastructure.
- **Strategic.** Phase 4 (SaaS) will need a worker for any heavier rendering anyway; building it now amortises the work.
- **Lock-in.** Minimal — Fly.io / Railway / Render / Cloud Run are all viable hosts; the worker is a stock Docker image.

3rd-party API stays as a **fallback** if Phase 3B PoC reveals operational problems we don't want to own. Re-evaluate at the 3B → 3C boundary.

## 3. Architectural overview

```
┌─────────────────────┐     POST /api/captures
│ Browser (Next.js)   │ ───────────────────────► ┌────────────────────┐
│ /app  workspace UI  │                           │ Next.js API routes │
│ Capture buttons     │ ◄─────── jobId ────────── │ - validate         │
│ Poll job status     │                           │ - rate-limit       │
└─────────────────────┘                           │ - enqueue          │
        ▲                                         └─────────┬──────────┘
        │ GET /api/captures/:id                             │ HTTP
        │                                                   ▼
        │                                       ┌────────────────────┐
        │                                       │ Worker service     │
        │                                       │ (Fly.io container) │
        │                                       │ - HTTP API         │
        │                                       │ - in-mem queue     │
        │                                       │ - Playwright pool  │
        │                                       │ - composite (sharp)│
        │                                       └─────────┬──────────┘
        │                                                 │ PUT
        │                                                 ▼
        │                                       ┌────────────────────┐
        │   signed URL (1h TTL)                 │ Cloudflare R2      │
        └─────────────────────────────────────► │ (S3-compatible)    │
                                                │ + lifecycle rule   │
                                                └────────────────────┘
```

### Three concerns, three boundaries
1. **Frontend** — UI, share-state encoding, capture buttons, polling. Lives where it lives today (Next.js on Vercel).
2. **API gateway** (Next.js routes) — validates the request, applies rate limits, talks to the worker via authenticated HTTP. **Does not run Playwright.**
3. **Worker service** — owns the queue, the Chromium pool, and uploads to R2. Returns signed URLs.

The frontend never talks directly to the worker. The worker never serves browsers directly. Clean two-hop architecture.

## 4. Async job model

User clicks **Capture this frame** (or **Generate report** for all-frames) → frontend POSTs → API enqueues → returns `jobId` in ~100 ms → frontend polls `GET /api/captures/:id` every 1–2 s until terminal state.

### State machine
```
queued ──► running ──► succeeded
                    └► failed
                    └► cancelled (TTL or user-initiated)
```

### Job record (server-side, in queue store)
```ts
type Job = {
  id: string;                               // UUID
  createdAt: string;                        // ISO
  startedAt?: string;
  finishedAt?: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  input: {
    shareState: ShareState;                 // reused from Phase 2D
    format: "individual" | "composite-png" | "composite-pdf";
  };
  progress?: { done: number; total: number };
  results?: Array<{
    deviceId: string;
    width: number;
    height: number;
    signedUrl: string;                      // 1h TTL
    sizeBytes: number;
  }>;
  reportUrl?: string;                       // for composite formats
  error?: { code: string; message: string };
};
```

### TTL
- Job record: 1 hour
- Signed URL: 1 hour (matches R2 lifecycle rule)
- After TTL: job purged, blobs garbage-collected by R2 lifecycle policy

### Why async, not synchronous
- A 4-frame report at typical sizes is 15–60 s of work; sync HTTP times out at 30 s on most edges
- User can navigate away or open another preview; the job continues
- Predictable error semantics: `failed` with structured reason, no partial state via dropped connection
- Same shape supports Phase 3D's combined reports without rework

## 5. Queue evolution

### Phase 3B — in-memory queue
- Single worker, single Node process, in-memory `Promise` queue with bounded concurrency (start 2)
- Pros: zero infra, $0
- Cons: jobs lost on worker restart; no horizontal scaling
- Acceptable while traffic is low and "lost on restart, retry yourself" is OK

### Phase 3C — Redis-backed (BullMQ)
- Required when we want: more than one worker; durable jobs; observability
- Adds ~$5/mo (Upstash free tier likely covers MVP)
- BullMQ: clean Node API, built-in retries / delayed jobs / repeatable jobs

### Phase 3D — same Redis, no new infra
- Combined-report jobs are larger units of work; queue handles them as one job (composite is the last step before sign)

## 6. Storage

**Cloudflare R2 + signed URLs + lifecycle rule.**

- S3-compatible API; AWS SDK works directly
- Egress free; storage ~$0.015/GB/month
- Lifecycle rule auto-expires objects after 1 h (defence in depth even if our app misses cleanup)
- UUID-keyed paths (not enumerable)
- We never serve blobs from our app — direct from R2 via signed URL

### Bucket layout
```
captures/<jobId>/<deviceId>.png
captures/<jobId>/composite.png
captures/<jobId>/report.pdf
```

### Why not Vercel Blob
- Egress not free; pricier at scale
- Locks the worker to Vercel's network
- R2 has the better long-term cost profile and the same standard API

### Why not stream-only
- Phase 3D combined reports require server-side composite (cross-frame stitch on the browser is impractical at fidelity); composite needs all frame buffers at once, so storing them temporarily is the natural way
- Polling-based UX needs a place for the result to wait

## 7. Report generation (Phase 3D)

### Two output formats
- **Composite PNG** — N frames stitched into a grid using `sharp` (Node-native, fast, low-memory). Default for MVP.
- **PDF** — each frame on its own page or one composite page. Use `pdf-lib` (pure JS, no Chromium round-trip). PDF is Phase 3D extension.

### Composite layout
Vertical stack of frames at full original dimensions, 24 px gap, white background, optional caption strip per frame ("iPhone 14 Pro · 393×852 · 75% zoom · captured 2026-05-06 10:42 UTC"). Output PNG, lossless.

### Inputs
The report job is one job whose composite step happens after all per-device captures. Not a separate workflow.

### What the report includes
- The captured PNG of each active device at the share state's URL
- A small footer with the source URL, timestamp, and tool name
- Optional: a small thumbnail strip showing all devices included

### What the report does NOT include
- Sender / recipient identity (no auth)
- Browser console output / network logs (Phase 4 maybe)
- Multiple URLs in one report (one share state = one URL = one report)

## 8. Abuse protection

Layered defence. **All numbers are starting points** to validate in 3B/3C and tune from real traffic.

| Layer | Limit | Where enforced | Phase |
|---|---|---|---|
| Per-IP captures | 30 / hour rolling | API gateway (Next.js) | 3B |
| Per-(IP, target hostname) captures | 10 / hour rolling | API gateway | 3B |
| In-flight jobs per IP | 5 simultaneous | API gateway | 3B |
| Worker concurrency | 2 simultaneous Playwright pages | worker | 3B |
| Daily total quota | 1000 captures / day platform-wide (alert + kill switch) | API gateway | 3B |
| Per-job page timeout | 30 s navigation, 60 s total | worker | 3B |
| Denylist | Known abuse hostnames (curated) | API gateway | 3C |
| Origin allowlist | Only the deployed frontend's origin can call the API | API gateway | 3B |
| Captcha or PoW | Not in 3B; deferred to 3C if abuse appears | API gateway | 3C |

### SSRF defence — critical
The same `validateUrlForCurrentEnvironment` rejection list (localhost, 127/8, RFC1918, `.local`, link-local) **must run server-side too**. Client validation is a UX hint; server validation is the real boundary. We never trust the client. The worker re-validates before launching Playwright.

### Worker auth
The API gateway → worker request is authenticated with a shared secret in an `Authorization` header **plus** a signed timestamp to prevent replay. The worker is not internet-exposed (private networking on Fly.io / Cloud Run). 3rd parties cannot reach the worker directly.

## 9. Blocked iframe sites — the product upside

Phase 3 isn't only "export". Playwright loads pages directly, **not in an iframe** — so X-Frame-Options and CSP `frame-ancestors` don't apply. Sites the iframe MVP can't preview will screenshot fine.

### Implications
- The "Capture" affordance is the only way to see those sites in Responsive Tool
- Product framing for Phase 3 should include this: "preview blocked sites by capturing them" alongside "share a static report"
- Documented in `docs/ARCHITECTURE.md` §9 known limitations as a structural difference, not a workaround

### Caveats
- Bot detection (Cloudflare Turnstile, etc.) may block the capture or serve a captcha page → we capture whatever the site shows, including captchas, and surface that gracefully
- Authenticated content remains out of reach (we don't carry user cookies); captures see the public-facing version
- Some sites detect headless browsers via fingerprinting → expected; we don't try to evade

## 10. Phase 2D share state as capture input

The `?s=` payload from Phase 2D **is the capture request body**. No new schema:

```ts
POST /api/captures
{
  shareState: ShareState,           // exactly the Phase 2D shape
  format: "individual" | "composite-png" | "composite-pdf"
}
```

Worker semantics:
- `shareState.u` → URL to load
- `shareState.d` → device IDs to capture
- `shareState.c` → guest custom dimensions (server-side `BUILTIN_DEVICES` mirror covers built-ins)
- `shareState.z` → manual zoom percent applied to each device's viewport (Playwright `page.setViewportSize` + page-level zoom)

### Benefits
- Existing share-link → capture is one click ("Capture this share")
- Server-side share-state validation reuses 90% of `decodeShareState` (just runs in Node instead of browser)
- The job is a faithful reproduction of what the sender saw, plus the bonus that Playwright can render blocked sites
- Recipients can capture-from-share-link without ever opening the live preview

### Server-side BUILTIN_DEVICES
The worker keeps its own copy of `BUILTIN_DEVICES` (with same IDs) in a small static file. Frontend and worker stay in sync via shared types in a forthcoming `@responsive-tool/shared` package — or, simpler for MVP, just duplicated and reviewed at PR time.

## 11. API contract (Phase 3B/3C)

All routes live in the Next.js app under `/api/v1/captures/*`. Auth: Origin header check + future captcha; no user accounts in 3B.

### POST /api/v1/captures
**Request:**
```json
{
  "shareState": { "v": 1, "u": "https://example.com", "d": ["iphone-se"], "z": { "iphone-se": 100 } },
  "format": "individual"
}
```
**Response (202 Accepted):**
```json
{ "jobId": "8c7e9b3a-..." }
```
**Errors:**
- 400 — share state invalid, URL fails server-side validation, format unknown
- 401 — origin not allowed
- 429 — rate limit exceeded (with `Retry-After` header)
- 503 — daily quota exceeded; queue full

### GET /api/v1/captures/:id
**Response:**
```json
{
  "id": "8c7e9b3a-...",
  "status": "succeeded",
  "createdAt": "2026-05-06T10:42:00Z",
  "finishedAt": "2026-05-06T10:42:18Z",
  "progress": { "done": 4, "total": 4 },
  "results": [
    { "deviceId": "iphone-se", "width": 375, "height": 667, "signedUrl": "https://...", "sizeBytes": 84320 }
  ],
  "reportUrl": null,
  "error": null
}
```
- 404 — unknown job (also returned for jobs purged after TTL — same status code on purpose)
- Polling cadence: 1 s for first 10 s, then 2 s after, max 60 s total

### DELETE /api/v1/captures/:id
- Best-effort cancel; returns 204 even if already terminal
- Purges the job record + any uploaded blobs

### Versioning
- API version in URL: `/api/v1/captures`
- Share-state version (`v: 1`) checked server-side; old/new versions rejected with structured error

## 12. Deployment topology

| Component | Host | Why |
|---|---|---|
| Frontend (Next.js) | Vercel (current) | Already deployed; share-link UI lives here |
| API gateway routes | Same Vercel deployment | Trivial Next.js routes; no Playwright |
| Worker service | **Fly.io** single region (e.g., `iad`) | Good Node container support, predictable pricing, easy scaling, free SSH |
| Object storage | **Cloudflare R2** | Free egress, S3 API, lifecycle rules |
| Queue (Phase 3B) | in-memory inside worker | $0 |
| Queue (Phase 3C) | **Upstash Redis** | Free tier covers MVP; BullMQ-compatible |
| Observability | Fly.io built-in logs + a tiny `/health` endpoint; Sentry stub | Phase 4 problem to instrument fully |

Frontend never talks to R2 directly via SDK — only via signed URLs the worker issues. Frontend never talks to the worker directly — only via the API gateway.

### Worker host re-evaluation
Fly.io is the default. Railway / Render / Cloud Run are viable alternatives; revisit at the 3B → 3C boundary if cold-start or pricing turn out differently than expected.

## 13. Cost model (rough, MVP scale)

Assumptions: 1000 captures / day; average capture 200 KB PNG; 1 h TTL.

| Item | Phase 3B | Phase 3C |
|---|---|---|
| Worker VM (Fly.io shared-cpu-1x, 1 GB) | $5–8 / mo | $10–20 / mo (more concurrency) |
| R2 storage (~5 GB at-rest avg) | < $1 / mo | < $1 / mo |
| R2 egress | $0 (free) | $0 |
| Queue (Upstash Redis free tier) | $0 (in-memory) | $0 |
| Frontend (Vercel hobby/pro) | unchanged | unchanged |
| **Total backend additions** | **$5–9 / mo** | **$10–21 / mo** |

Sanity check vs. 3rd-party API at same scale: $0.0035 × 1000 × 30 ≈ **$105 / mo**. Self-host is 5–10× cheaper at MVP scale; the gap widens as traffic grows. The break-even where 3rd-party becomes cheaper than self-host is roughly never, as long as we're handling our own ops.

## 14. Security risks

| Risk | Mitigation |
|---|---|
| **SSRF** (capture loads internal services) | Server-side `validateUrlForCurrentEnvironment`; Playwright launched with `--no-sandbox` only inside a container whose network namespace prevents access to host LAN |
| **Resource exhaustion** (infinite-redirect, malicious resources) | Hard 30 s navigation timeout, 60 s total budget; max page memory; max page count per worker; OOM kills container, supervisor restarts |
| **Data leakage** | Signed URLs only; 1 h TTL; no logging of target URLs; no analytics; HTTPS-only |
| **Worker auth bypass** | Shared-secret + signed timestamp on every request; private networking; rate-limit on worker too |
| **Abuse / cost overrun** | Per-IP / per-host / daily caps + alert + kill switch in Vercel env var to disable the API instantly |
| **Blob enumeration** | UUID job IDs (128-bit); signed URLs not enumerable; bucket private |
| **Captcha images / partial loads showing in captures** | Acceptable; we capture what the user sees; documented |
| **GDPR / privacy** | Privacy section in docs: "We process URLs you submit. Captures are stored encrypted at rest, expire in 1 hour, and are never shared with third parties." |
| **Headless detection workaround** | We do **not** try to evade bot-detection; we capture whatever the site serves |
| **Cross-tenant data leak (multi-user phase 4)** | Phase 4 problem; deferred |

## 15. Phase 3 sub-phase breakdown

### Phase 3A — Architecture finalisation (this turn)
**Goal:** lock the architecture; document for implementers.
**Deliverables:**
- This document (`docs/PHASE_3_ARCHITECTURE.md`)
- Updated `docs/ROADMAP.md` (3A/3B/3C/3D split)
- Pointers in `docs/ARCHITECTURE.md` (§1 future backend, §6 SSRF reuse, §9 known-limitation footnote)
- Updated `README.md` status

**Acceptance criteria:**
- Approach B is documented as chosen with explicit reasons
- API contract sketched (see §11)
- Cost & abuse model agreed
- A new contributor can read this doc and know what to build

**Out of scope (3A):** any code, any new dependencies, any infra provisioning.

### Phase 3B — Minimal backend capture PoC
**Goal:** ship one button — **Capture this frame** on each `DeviceFrame`'s title bar. Single device per request; sync UX backed by async job; rate limits in place; SSRF guard server-side.
**Deliverables:**
- Worker: Dockerfile, Playwright, in-memory queue (concurrency 2), single-page capture, R2 upload, signed URL return
- API gateway: `POST /api/v1/captures` and `GET /api/v1/captures/:id` proxy routes; per-IP / per-host rate limits; SSRF rejection mirroring `validateUrlForCurrentEnvironment`
- Frontend: small `Capture` icon in each `DeviceFrame` title bar; inline capture-status indicator; download / open-in-new-tab on success
- No reports yet, no composite, no PDF

**Acceptance criteria:**
- Capturing `https://example.com` at any single device returns a sane PNG within 10 s on warm worker
- Capturing a header-blocked site (e.g., `https://www.google.com`) returns a real PNG (the iframe limitation is bypassed)
- SSRF: capturing `http://localhost:3000` from a hosted instance is rejected at the API gateway with the same copy as today
- Rate-limit boundary: the 31st capture in an hour from the same IP is rejected with 429

### Phase 3C — Queue + storage hardening + multi-frame
**Goal:** turn the per-frame PoC into a per-session "Capture all" with proper async UX.
**Deliverables:**
- Migrate to Redis (Upstash) + BullMQ
- "Capture all active" → enqueue one job per active frame; frontend renders progress per frame
- R2 lifecycle rule (1 h auto-delete) confirmed
- Origin allowlist + denylist; captcha decision (defer or implement)
- Cancel button on in-flight jobs

**Acceptance criteria:**
- Capturing all 4 active devices completes within 30 s on cold worker
- Frontend shows per-frame progress, not just one global spinner
- Killing the worker mid-capture doesn't lose persisted jobs (Redis-backed retry once)

### Phase 3D — Report generation
**Goal:** ship the deliverable — **Generate report** button alongside Copy share link.
**Deliverables:**
- Composite PNG generator using `sharp` (server-side stitch of all per-device captures into one image)
- (Optional) PDF report via `pdf-lib`
- Frontend "Generate report" button → composite job → single signed URL returned
- "Capture from share link" affordance: any visitor of a `?s=` URL can click → capture → report

**Acceptance criteria:**
- A 4-device report PNG renders within 60 s end-to-end
- The report is one signed URL the user can save/share/email
- Share-link → report path works without extra UI in Phase 2D's share-link viewer

## 16. What this document does NOT cover

- User accounts, auth, persistent storage of reports beyond TTL (**Phase 4**)
- Cross-browser engines (Firefox, WebKit captures) — start Chromium-only
- Network throttling, geolocation, user-agent spoofing — Phase 4+
- Visual diff / pixel regression
- Synchronised scrolling
- Recording (video / GIF)
- Capture of authenticated pages (no cookie injection in 3)
- Server-side share-link shortening
- Self-hosted / on-prem distributions of the worker
