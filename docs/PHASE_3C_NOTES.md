# Phase 3C — Queue hardening + multi-frame capture

This file is the canonical reference for the Phase 3C backend and frontend
changes. The original 3C-1 sections describe the durable queue, the batch
wire contract, and the deploy-session checklist; the 3C-2 section appended
at the bottom of this file documents the frontend orchestration (Capture
all, Stop, per-frame progress, Still running, succeeded_with_failures).

# Phase 3C-1 — Backend queue hardening + batch wire contract

Architecture context: `docs/PHASE_3_ARCHITECTURE.md`. HMAC canonical-string
format: `docs/PHASE_3B_NOTES.md` (unchanged in 3C-1).

## What changed in the worker

- **`CaptureQueue` interface** (`worker/src/captureQueue.ts`) collapses the
  Phase 3B `queue.ts` + `jobs.ts` into one shape with explicit lifecycles
  (`start`, `drain`, `stop`) and per-batch operations
  (`enqueueBatch`, `getBatch`, `getBatchByJobId`, `cancelBatchByAnyId`).
- **`InMemoryCaptureQueue`** (`captureQueue.memory.ts`) is the dev-mode
  backend. Behaviour for single-frame capture is byte-for-byte identical to
  Phase 3B — bounded-concurrency FIFO over a per-batch `Map`, 1h TTL
  sweeper, sweep logger callback.
- **`RedisCaptureQueue`** (`captureQueue.redis.ts`) is the durable
  backend. Each frame is one BullMQ job under a parent batchId; batch
  metadata + cancel flag live in `captures:batch:<batchId>` (Redis hash).
  `attempts: 1` (knob `WORKER_JOB_ATTEMPTS`); `removeOnComplete/Fail age
  3600s` matching the existing R2 lifecycle.
- **Job records** carry `batchId` and `deviceId` explicitly. `result` is
  singular (per frame); the legacy `results: JobResult[]` shape is
  materialised by the GET route's compat path.
- **`runCapture`** (`capture.ts`) takes `deviceId` directly so a batch fans
  out cleanly without slicing shareState in the queue layer.
- **R2 cleanup on cancel** uses the new `r2.deleteCapture(key)` helper.
  Best-effort; the R2 1h lifecycle rule is the safety net.

## What changed in the gateway

- **`CaptureRateLimiter` interface** (`src/lib/server/rateLimit.ts`)
  splits into in-memory + Redis impls behind a `getCaptureRateLimiter()`
  singleton. The factory picks Redis when `REDIS_URL` is set, else falls
  back to memory (Phase 3B parity for local dev).
- **Redis rate limiter** (`rateLimit.redis.ts`) uses
  `RateLimiterRedis` for per-IP / per-(IP, host) / per-IP-frames /
  per-IP-GET / in-flight buckets. The daily kill ceiling stays in the
  in-memory limiter — the operator override `CAPTURE_KILL_SWITCH` stays
  env-only by design.
- **`checkPostLimits(ip, host, frames)`** debits N entries against the
  per-IP-frames-per-hour bucket so a 4-frame batch counts more than a
  single-frame request.
- **POST /api/v1/captures** counts `shareState.d?.length ?? 1` as the
  frame count and returns `400 too_many_frames` above
  `CAPTURE_BATCH_MAX_FRAMES` before invoking the worker.

## Wire contract (3C-1)

### POST /api/v1/captures and /v1/captures (worker)

Request body unchanged on the wire:

```json
{
  "shareState": { "v": 1, "u": "https://example.com", "d": ["iphone-se"], "z": { "iphone-se": 100 } },
  "format": "individual"
}
```

`shareState.d` may now contain 1..N device IDs. The gateway rejects
N > `CAPTURE_BATCH_MAX_FRAMES` with `400 too_many_frames`; the worker
re-validates the same cap as defence-in-depth.

Response (202):

```json
{
  "batchId": "...",
  "frames": [{ "deviceId": "iphone-se", "jobId": "..." }],
  "jobId": "..."
}
```

The top-level `jobId` is the **single-frame compat alias** — present only
when `frames.length === 1`. Multi-frame batches omit `jobId`.

### GET /api/v1/captures/:id and /v1/captures/:id (worker)

`:id` may be a `batchId` (new) or a child `jobId` (legacy single-frame
path the existing `captureClient.ts` uses).

Response (200) for a batch lookup:

```json
{
  "id": "<batchId>",
  "status": "succeeded_with_failures",
  "createdAt": "2026-05-07T...",
  "startedAt": "2026-05-07T...",
  "finishedAt": null,
  "batchId": "<batchId>",
  "frames": [
    { "deviceId": "iphone-se", "jobId": "...", "status": "succeeded", "attemptsMade": 1, "startedAt": "...", "finishedAt": "...", "result": { "deviceId": "iphone-se", "width": 375, "height": 667, "signedUrl": "...", "sizeBytes": 84320 }, "error": null },
    { "deviceId": "ipad-portrait", "jobId": "...", "status": "failed", "attemptsMade": 1, "startedAt": "...", "finishedAt": "...", "result": null, "error": { "code": "navigation_timeout", "message": "..." } }
  ],
  "results": null,
  "error": null
}
```

`status` is the aggregated batch state:
`queued | running | succeeded | failed | cancelled | succeeded_with_failures`.
Per-frame state stays in `frames[i].status` and uses the original 5-state
union.

Response (200) for a legacy child-jobId lookup:

```json
{
  "id": "<jobId>",
  "status": "succeeded",
  "createdAt": "2026-05-07T...",
  "startedAt": "2026-05-07T...",
  "finishedAt": "2026-05-07T...",
  "results": [ { "deviceId": "iphone-se", "width": 375, "height": 667, "signedUrl": "...", "sizeBytes": 84320 } ],
  "error": null,
  "batchId": "<batchId>",
  "frames": [...]
}
```

The `results` (array) and `error` aliases mirror `frames[0]` so the
existing `pollCapture()` parser keeps working byte-for-byte; aggregated
`status` is downgraded to that frame's per-frame status so the legacy
terminal check (succeeded | failed | cancelled) still fires.

### DELETE /api/v1/captures/:id and /v1/captures/:id (worker)

Best-effort batch cancel. Accepts a `batchId` or a child `jobId`; both
resolve to the parent batch and cancel it. Always 204.

- Queued frames flip to `cancelled` immediately.
- Running frames may complete their current screenshot — Playwright
  `page.screenshot()` is not killable mid-call.
- Already-uploaded PNGs get a best-effort `r2.deleteCapture(key)` at the
  worker; signed URLs already issued cannot be revoked. The R2 1h
  lifecycle rule is the safety net.

The frontend in 3C-1 **does not call DELETE for batch cancel** (no UI yet).
The endpoint exists at the contract level so 3C-2 can wire the UI without
another contract change.

## Strict backward-compatibility contract

The frontend in `src/lib/captureClient.ts` reads exactly two fields it
expects today: `json.jobId` from the POST 202 response, and `job.status` +
`job.results[0]` (with `job.error` on failure) from the GET 200 response.
The 3C-1 wire continues to expose those fields exactly:

- POST single-frame → top-level `jobId` is present (alias of
  `frames[0].jobId`).
- GET legacy child jobId → top-level `results` and `error` mirror
  `frames[0]`; `status` is the per-frame status.
- POST multi-frame and GET on `batchId` are new code paths only the 3C-2
  client will use; they expose `batchId` + `frames[]` and do not include
  the single-frame compat aliases.

If a future change breaks this contract, the existing UI will silently stop
polling correctly. Keep it intact through 3C-2.

## Env vars (delta over Phase 3B)

| Var | Where | Default | Required in prod |
|---|---|---|---|
| `REDIS_URL` | gateway + worker | unset → memory backend | **yes** |
| `CAPTURE_BATCH_MAX_FRAMES` | gateway + worker | 8 | no |
| `CAPTURE_FRAMES_PER_IP_HOUR` | gateway | 120 | no |
| `WORKER_JOB_ATTEMPTS` | worker | 1 (no retries) | no |

All Phase 3B env vars are unchanged. `CAPTURE_DENYLIST` is **not** added in
3C-1 — captcha and denylist are deferred.

## Local dev without Redis

`REDIS_URL` is optional. When unset, both `CaptureQueue` and
`CaptureRateLimiter` fall back to the in-memory implementations behind the
same interfaces. The picker logs `{ backend: "memory" }` once at worker
startup so it's visible in dev logs. Contributors do not need
`docker-compose` or a local Redis to run the gateway or the worker.

## Deploy-session checklist (when 3C-1 ships to prod)

1. **Provision Upstash Redis** (free tier covers PoC). Pin the region to
   the worker host's region. Note the `rediss://` URL.
2. **Set `REDIS_URL` on Vercel** (gateway) and on the worker host (Fly /
   Render / Railway / Cloud Run). Same URL on both ends.
3. **Set `CAPTURE_BATCH_MAX_FRAMES`** if 8 isn't the right cap for the
   deployment. Likewise `CAPTURE_FRAMES_PER_IP_HOUR`.
4. **Worker host needs outbound TLS** to Upstash. No new inbound surface.
5. **Verify `runtime = "nodejs"`** on both gateway route files (already true
   in 3C-1; required because `ioredis` is not Edge-compatible).
6. **Install worker deps** in the deploy session
   (`cd worker && npm install && npx playwright install --with-deps
   chromium`) — same workflow as Phase 3B. Worker `node_modules` is
   intentionally not in the commit.
7. **Smoke-test, in order:**
   - POST single-frame → 202 with top-level `jobId` field present;
     `frames.length === 1`. Existing UI poll succeeds end-to-end and
     produces a downloadable PNG.
   - POST `shareState.d.length === 4` → 202 with `batchId` and
     `frames.length === 4`; no top-level `jobId`. (Manual; no UI yet.)
   - GET `<batchId>` while frames are running → returns aggregated `status:
     "running"` with per-frame statuses.
   - GET `<batchId>` after all frames terminate with at least one
     `succeeded` and at least one `failed` → aggregated `status:
     "succeeded_with_failures"`.
   - DELETE `<batchId>` mid-flight → 204; subsequent GET shows queued
     frames as `cancelled`; running frames may complete and get
     best-effort R2 cleanup.
   - POST with `shareState.d.length === 9` (default cap 8) → `400
     too_many_frames` from the gateway (does not reach the worker).
   - POST 9th batch in an hour from one IP with 4 frames each → `429
     per_ip_frames_hour` (4×30=120 cap reached at the 8th batch; the 9th
     is fully rejected).
   - SSRF: `http://localhost` from a hosted instance → `400 invalid_url`.
   - Worker restart mid-batch with Redis backend → jobs resume; no
     duplicate captures.
   - Feature flag off (`NEXT_PUBLIC_CAPTURE_ENABLED` unset) → POST / GET /
     DELETE all 404.

## PoC limitations (3C-1)

- **No frontend orchestration yet.** Capture all, cancel-all UI,
  per-frame progress, still-running UI, succeeded_with_failures rendering,
  the new `cancelled` variant + neutral pill, and the
  `captureClient.ts` polling extension are 3C-2 deliverables. The existing
  per-frame Capture button keeps working unchanged.
- **No per-frame cancel inside a multi-frame batch.** Cancel is batch-level
  only. Per-frame cancel within a batch is deferred (would need a
  child-scoped DELETE endpoint and per-job cancel flag in Redis).
- **Cancel is best-effort while a screenshot is in flight.** Playwright
  `page.screenshot()` is not killable mid-call; the running frame finishes
  and the worker fires a best-effort `r2.deleteCapture` afterwards. Signed
  URLs already issued cannot be revoked — they go 404 once R2 actually
  deletes (subject to R2 propagation).
- **Single region.** One Redis + one worker. Multi-region partitioning is
  out of scope.
- **No observability dashboard.** Worker logs are the only signal; the
  Sentry stub is not wired.
- **Daily kill switch is env-driven by design.** The auto-cap
  (`daily_total`, 1000/day) lives in the in-memory limiter and so resets
  on Vercel cold starts. The operator override `CAPTURE_KILL_SWITCH` is the
  authoritative emergency stop.
- **`stalled` job semantics are single-worker.** With one BullMQ worker
  per deployment, a process crash means restart is the recovery path; jobs
  reclaimed after lock TTL appear as `failed{code: "internal"}` with the
  raw stalled reason in `error.message`.
- **Worker `node_modules` is not installed in the commit.** Install +
  typecheck + Playwright Chromium download belong to the deploy session,
  matching the Phase 3B PoC stance.
- **No captcha, no denylist, no PoW.** Job IDs and batch IDs are
  capabilities; anyone with one can read its status and download the
  signed URL.

## Verification

Run from the repo root:

```bash
npm run lint
npm run build
```

Both pass clean for 3C-1. Worker typecheck (deploy-session only):

```bash
cd worker
npm install
npx playwright install --with-deps chromium
npm run typecheck
```

Note: two pre-existing `capture.ts` errors (`document` and
`CSSStyleDeclaration` not found inside `page.evaluate` callbacks) carry
over from Phase 3B; they reflect Playwright's Node-side type resolution
gap and are not introduced by 3C-1. They will be addressed when the worker
gets its own lint setup or when a future commit adds DOM types narrowly to
those callbacks.

# Phase 3C-2 — Frontend multi-frame orchestration

This slice consumes the 3C-1 wire from the UI. Capture state is lifted out
of `DeviceFrame` and owned by `useCaptureOrchestrator()` in
`src/lib/captureOrchestrator.ts`, mounted once in `ToolShell`. The frontend
is unified on the batch wire — even a per-frame Capture click submits a
1-frame batch through `POST /api/v1/captures` and polls the parent
`batchId`. The gateway's legacy single-frame compat aliases stay as a
safety net for external callers but are not exercised by our own UI.

## State boundary

```
ToolShell
 ├─ useCaptureOrchestrator()
 │   ├─ statesByDeviceId: ReadonlyMap<string, CaptureState>
 │   ├─ activeBatchDeviceIds: readonly string[] | null
 │   ├─ summary: CaptureSummary | null
 │   ├─ isAnyInFlight: boolean
 │   ├─ startBatch(devices)         // per-frame click and Capture-all
 │   ├─ cancelAll()
 │   ├─ retryFailed()
 │   ├─ checkNow()
 │   └─ dismissDevice / dismissSummary
 │
 ├─ DeviceToolbar → <CaptureAllButton />   // captureSlot prop
 │   (idle | Stop | disabled-during-per-frame | terminal summary)
 │
 └─ PreviewWorkspace → DeviceFrame
     (presenter for per-frame capture state)
```

`DeviceFrame` keeps owning iframe / load / zoom state. Only capture state
is lifted; the `useState<CaptureState>` and `captureAbortRef` it owned in
Phase 3B are gone.

## CaptureState union (extended)

```ts
type CaptureState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "queued"; jobId; batchId }
  | { kind: "running"; jobId; batchId }
  | { kind: "succeeded"; jobId; batchId; result }
  | { kind: "failed"; code; message; jobId?; batchId? }
  | { kind: "cancelled"; jobId?; batchId }       // NEW — neutral pill
  | { kind: "still_running"; jobId; batchId };   // NEW — 60 s budget hit
```

`cancelled` and `still_running` both render as neutral grey pills (not
red — `cancelled` is intentional, `still_running` is informational).
`isInFlight` returns true for `still_running` so mutual exclusion holds
while the frame is genuinely non-terminal at the worker.

## Batch client (`src/lib/captureClient.ts`)

The client is unified on three calls:

- `createCaptureBatch(shareState, signal)` → `{ ok, batchId, frames: [...] } | { ok: false, ... }`. The top-level `jobId` compat alias from the gateway is ignored.
- `pollCaptureBatch(batchId, signal, { onSnapshot })` → adaptive 1 s / 2 s polling, 60 s hard budget. Returns `{ ok: true, kind: "terminal", snapshot }` when the aggregate status is terminal (`succeeded | failed | cancelled | succeeded_with_failures`), `{ ok: true, kind: "budget_elapsed", snapshot }` at the 60 s mark with frames still non-terminal, or `{ ok: false, kind: "failed", code, message }` on a genuine error.
- `cancelCaptureBatch(batchId)` → fire-and-forget DELETE. Always succeeds at the client level (gateway returns 204 unconditionally).

The legacy single-frame `pollCapture` / `createCapture` are removed.

## Mutual exclusion

Only one capture session is in-flight at a time. The orchestrator's
`startBatch` no-ops when `isAnyInFlight === true`, and the UI mirrors that
gate:

- Per-frame camera icon is disabled with title `Another capture is in progress` while a Capture-all batch is running.
- Capture-all button shows disabled `Capture all` with title `Capture in progress on a frame` while a per-frame 1-frame batch is running.

## Still-running + Check now

When `pollCaptureBatch` returns `budget_elapsed`, the orchestrator flips
non-terminal frames to `still_running` and pauses polling. The active
batch stays non-null. The user clicks **Check now** on any non-terminal
frame to call `checkNow()`, which resumes a fresh `pollCaptureBatch`
against the same `batchId` for another budget. Multiple Check-now clicks
collapse to a single in-flight poller (the orchestrator aborts the prior
controller before starting the new one).

## Cancel-all

`cancelAll()` does three things:

1. Optimistically flips queued / submitting / still_running frames to `cancelled`.
2. Fires `cancelCaptureBatch(batchId)` (best-effort DELETE).
3. Resumes polling so the worker's actual terminal states (running frames may complete or get cancelled) overwrite the optimistic guess.

Per-frame cancel inside a batch is **not** in this slice — cancel is
batch-level only, matching the 3C-1 contract.

## succeeded_with_failures + Retry failed

When the aggregate status is terminal, the orchestrator builds a
`CaptureSummary` carrying the `originalDevices` from `startBatch`. The
toolbar replaces the Capture-all button with `Captured X of Y`, plus a
**Retry failed** CTA when `failedDeviceIds.length > 0`, plus a dismiss
✕. Retry submits a fresh batch (new `batchId`) containing only the failed
device records — succeeded frames keep their succeeded state across the
retry.

## PoC limitations (3C-2)

- **No per-frame cancel inside a batch.** Same as 3C-1 — cancel is
  batch-level. A user wanting to keep three frames and abort the fourth
  has to wait or Stop everything.
- **No automatic resume on still_running.** The orchestrator pauses
  polling at the 60 s mark and waits for an explicit Check-now (or
  cancelAll). This avoids surprise polling bills from a stuck worker.
- **Signed URL revocation is still impossible.** Cancelling a batch after
  a frame has already uploaded its PNG to R2 leaves the signed URL valid
  until R2 actually deletes (subject to the 1 h lifecycle rule and R2
  propagation).
- **Retry failed only retries genuine `failed` frames.** `cancelled`
  frames are not retried — Stop is the user's explicit "I don't want
  these" signal. Re-running Capture-all picks them up again.
- **Mutual exclusion is hard.** No dual-batch UI in this slice — even
  experienced users cannot run two batches at once.
- **No batch persistence across reload.** A page refresh during a batch
  drops the orchestrator state; the worker keeps running and uploading,
  but the user loses the per-frame UI.

## Verification (frontend)

```bash
npm run lint
npm run build
```

Both pass clean for 3C-2. Smoke the UI per `docs/QA_CHECKLIST.md` § Capture.
