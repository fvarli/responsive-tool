# Responsive Tool — Capture Worker (Phase 3B PoC)

Separate Node service that runs Playwright + Chromium and uploads screenshots
to Cloudflare R2. The Next.js app talks to this worker via the API gateway at
`/api/v1/captures` — never directly from the browser. See
`../docs/PHASE_3_ARCHITECTURE.md` for the full architecture and
`../docs/PHASE_3B_NOTES.md` for PoC limitations and the deploy checklist.

## Local development

```bash
# from worker/
npm install
npx playwright install --with-deps chromium

# Set required env (see .env section below) then:
npm run dev
```

## Build a container

The build context must be the repo root because the worker reads
`shared/urlValidation.core.ts` (single source of truth for SSRF rejection).

```bash
# from repo root
docker build -f worker/Dockerfile -t responsive-tool-worker .
docker run --rm -p 8080:8080 \
  -e WORKER_SHARED_SECRET=...    \
  -e R2_ACCOUNT_ID=...           \
  -e R2_ACCESS_KEY_ID=...        \
  -e R2_SECRET_ACCESS_KEY=...    \
  -e R2_BUCKET=...               \
  -e R2_PUBLIC_HOST=...          \
  responsive-tool-worker
```

## Environment variables

| Var | Required | Default | Notes |
|---|---|---|---|
| `PORT` | no | `8080` | HTTP port |
| `WORKER_SHARED_SECRET` | yes | — | HMAC key shared with the Next.js gateway |
| `WORKER_CONCURRENCY` | no | `2` | Max concurrent Playwright pages (1..16) |
| `WORKER_MAX_QUEUE` | no | `20` | Max queued jobs before 503 (1..256) |
| `WORKER_NAV_TIMEOUT_MS` | no | `30000` | Navigation timeout per capture |
| `WORKER_TOTAL_TIMEOUT_MS` | no | `60000` | Total per-job budget |
| `R2_ACCOUNT_ID` | yes (prod) | — | Cloudflare R2 account ID |
| `R2_ACCESS_KEY_ID` | yes (prod) | — | R2 S3-compatible access key |
| `R2_SECRET_ACCESS_KEY` | yes (prod) | — | R2 S3-compatible secret |
| `R2_BUCKET` | yes (prod) | — | Target bucket; configure 1 h lifecycle rule |
| `R2_PUBLIC_HOST` | no | derived | Optional CDN host for signed URLs |
| `NODE_ENV` | no | `development` | When not `production`, missing R2 envs degrade to 503 instead of failing startup |

## API

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| GET | `/health` | none | — | `200 { ok: true }` |
| POST | `/v1/captures` | HMAC | `{ shareState, format }` | `202 { jobId }` |
| GET | `/v1/captures/:id` | HMAC | — | `200` job record / `404` |
| DELETE | `/v1/captures/:id` | HMAC | — | `204` |

The HMAC canonical string format is documented in
`../docs/PHASE_3B_NOTES.md`.

## PoC limitations

This is intentionally small. In-memory queue, in-memory job store, no
persistence, no captcha, no per-user auth. Worker restart loses all in-flight
jobs. Phase 3C migrates to Redis + BullMQ.
