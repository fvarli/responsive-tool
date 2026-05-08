# Running Responsive Tool Locally

The hosted version of Responsive Tool cannot reach URLs on your own machine — that's a fundamental network boundary of the public internet. To preview a local dev server, run Responsive Tool yourself.

## Steps

```bash
git clone <repo-url>
cd responsive-tool
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. From this local instance you can paste:

- `http://localhost:3000`, `http://localhost:8080`, ...
- `http://127.0.0.1:5173`, etc.
- Private LAN addresses (`192.168.*`, `10.*`, `172.16.*`–`172.31.*`)
- `.local` mDNS hostnames

The tool detects that it is running on `localhost`/`127.0.0.1`/`*.local` and relaxes the public-URL gate automatically. A small note appears under the URL input as confirmation.

## Why this matters

A hosted SaaS at `https://responsive-tool.example` is on the public internet. Your `http://localhost:3000` is on your machine. The hosted tool's iframe cannot reach into your loopback interface — only a tool running on the same machine can. Running locally puts the browser, the tool, and the target dev server all on the same host, which is the only configuration where iframe embedding works for these targets.

## Mixed-content gotcha

Browsers refuse to embed `http://` content inside an `https://` page. When running the tool locally:

- `npm run dev` serves the tool over `http://localhost:3000` — fine
- You can embed both `http://` and `https://` targets

If you deploy your local copy of the tool over `https://`, you'll lose the ability to embed `http://` targets — same browser rule. Keep the tool itself on `http://` for dev work.

## Edge case — non-localhost local hosts

The dev-mode bypass only triggers when the tool's own hostname matches `localhost`, `127.0.0.1`, or ends with `.local`. If you host Responsive Tool at a private but non-loopback hostname (e.g., `tool.internal.corp`), the bypass does **not** activate and your localhost URLs will be rejected as if from a public deployment.

In that case, run the tool over `localhost` directly (port-forward, `ssh -L`, etc.) so the detector matches.

## Privacy note on recent URLs

Recent URLs are saved in your browser's `localStorage` only. They never leave your machine. The dropdown footer has a `Clear history` button that wipes them.

## Capture API (optional)

The Phase 3 capture API (per-frame screenshots and Capture-all) is gated behind the `NEXT_PUBLIC_CAPTURE_ENABLED` feature flag and is **not** required for normal preview / responsive-testing use of the tool. Without it set, the app runs preview-only and the camera / Capture-all affordances are hidden.

To enable capture locally:

1. Run the worker (a separate Fastify + Playwright service in `worker/`). See `worker/README.md` (deploy-session) for setup. The worker installs Playwright Chromium on first run.
2. Set the gateway envs in `.env.local`:
   - `NEXT_PUBLIC_CAPTURE_ENABLED=true`
   - `WORKER_API_URL=http://localhost:8080` (or wherever the worker is listening)
   - `WORKER_SHARED_SECRET=<same secret on both sides>`
3. Restart `npm run dev`.

`REDIS_URL` is **optional** for local dev. When unset, both the gateway rate limiter and the worker queue fall back to in-memory implementations behind the same interfaces — see `docs/PHASE_3C_NOTES.md` § "Local dev without Redis". You do not need a local Redis or Docker Compose to run a Capture-enabled local stack; jobs are durable across worker restarts only when Redis is configured.

The worker writes screenshot PNGs to Cloudflare R2. Without R2 credentials the capture path will fail at upload time — local-only iteration without R2 is not currently supported.
