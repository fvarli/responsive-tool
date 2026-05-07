# Phase 3B — Implementer Notes

This file is the canonical reference for any future client that wants to talk
to the Responsive Tool capture worker. The architecture context is in
`docs/PHASE_3_ARCHITECTURE.md`; this file documents only the contracts and
PoC limitations of Phase 3B.

## HMAC canonical string

Every gateway -> worker request carries three headers:

```
Authorization: Bearer <shared-secret>
X-Timestamp: <unix-ms>
X-Signature: HMAC-SHA256(<shared-secret>, canonical)
```

The canonical string is **newline-delimited, no trailing newline**:

```
<METHOD>\n<PATH>\n<TIMESTAMP_MS>\n<BODY_SHA256_HEX>
```

Field rules:

| Field | Rule |
|---|---|
| `METHOD` | Uppercase ASCII: `POST`, `GET`, or `DELETE`. |
| `PATH` | Leading slash, no query string, no fragment. Exact path used in the HTTP request line, e.g. `/v1/captures` or `/v1/captures/<uuid>`. |
| `TIMESTAMP_MS` | Decimal unix milliseconds as a string. Same value sent in `X-Timestamp`. |
| `BODY_SHA256_HEX` | Lowercase hex SHA-256 of the **raw request body bytes**. Empty body uses the SHA-256 of zero bytes: `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. |

The signature is the lowercase hex of HMAC-SHA256 with the shared secret as
the key and the canonical string (UTF-8) as the message.

Skew tolerance: ±60 s. Timestamps outside that window are rejected
regardless of signature validity.

The reference implementations live in:

- Gateway: `src/lib/server/workerClient.ts`
- Worker: `worker/src/auth.ts`

These two files **must agree**. Any change to the canonical format requires
updating both plus this document in the same commit.

## Job state machine

```
queued -> running -> succeeded
                  -> failed
                  -> cancelled
```

| Terminal | Reachable via |
|---|---|
| `succeeded` | capture completed and signed URL written |
| `failed`    | navigation timeout, screenshot error, upload error, queue full |
| `cancelled` | DELETE /v1/captures/:id while in `queued` or `running` |

TTL: 1 hour after `createdAt`. After that the job is purged and lookups
return 404.

## Feature flag — both UI and API

`NEXT_PUBLIC_CAPTURE_ENABLED` is read in two places:

1. `src/components/tool/DeviceFrame.tsx` — hides the capture button in the UI.
2. `src/app/api/v1/captures/route.ts` and `[id]/route.ts` — return 404 when
   the flag is false.

Both checks are required. Hiding only the button leaves an exposed surface
that scripts can hit; closing only the API surfaces a button that always
errors. Phase 3B requires both because the worker is not provisioned yet.

## Known PoC limitations

This is intentionally small. Keep these in mind when reviewing or operating
3B:

- **In-memory queue.** Worker restart loses queued and in-flight jobs. The
  frontend treats a 404 mid-poll as terminal failure.
- **In-memory rate limit + daily quota counters.** Per-Vercel-instance, not
  global. Cold starts reset the counters.
- **No durability.** Job records, results metadata, and rate-limit state all
  live in process memory.
- **No captcha, no PoW, no per-user auth.** Job IDs are capabilities; anyone
  with a job UUID can read its status and download its signed URL.
- **No composite reports / PDFs.** Phase 3D ships those.
- **No cookie injection / authenticated capture.** Captures see whatever a
  fresh cookie jar sees.
- **No bot-detection evasion.** We capture whatever the site shows,
  including captcha pages.
- **Single region.** Phase 3B assumes the worker runs in one Fly.io region.
- **Origin allowlist is advisory.** Clients control the `Origin` header; the
  allowlist is a UX/abuse hint, not the auth boundary.
- **Worker singleton browser.** First job triggers Chromium launch; restart
  on disconnect; SIGTERM closes after a 30 s drain.

## Deploy checklist (for a future deploy session)

When provisioning Phase 3B for real:

1. Provision a Cloudflare R2 bucket. Add a lifecycle rule that auto-deletes
   `captures/*` after 1 hour.
2. Create an R2 access key with read+write on the bucket.
3. Generate a 32+ character random shared secret. Set the *same* value in:
   - Vercel: `WORKER_SECRET`
   - Worker host: `WORKER_SHARED_SECRET`
4. Build and push the worker image: `docker build -f worker/Dockerfile .`
   from the repo root, run on Fly.io / Railway / Render / Cloud Run.
5. Set worker envs: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, optional `R2_PUBLIC_HOST`.
6. Set Vercel envs: `WORKER_API_URL`, `WORKER_SECRET`,
   `CAPTURE_ORIGIN_ALLOWLIST`, and finally
   `NEXT_PUBLIC_CAPTURE_ENABLED=true`.
7. Smoke-test:
   - `POST /api/v1/captures` with a public URL -> 202 with jobId
   - poll until `succeeded`
   - download signed URL
   - try `https://www.google.com` (XFO blocks the iframe) -> capture should
     still succeed (Phase 3 upside)
   - try `http://localhost` -> 400 from gateway *and* worker
8. Confirm rate limit: 31st POST in an hour from one IP -> 429.

## Worker not installed in this turn

The Phase 3B PoC commit intentionally does **not** install the worker's
`node_modules`. Reasons:

- ~1 GB of Playwright + Chromium binaries are deploy-time concerns, not
  source-tree concerns.
- The frontend `npm run lint` and `npm run build` do not depend on the
  worker.
- The worker's strict `tsconfig.json` (strict, noImplicitAny,
  noUncheckedIndexedAccess, exactOptionalPropertyTypes) plus careful typing
  with `unknown` at boundaries establishes the contract; install + typecheck
  belong to the deploy session.

To verify the worker locally before a deploy:

```bash
cd worker
npm install
npx playwright install --with-deps chromium
npm run typecheck
npm run dev
```
