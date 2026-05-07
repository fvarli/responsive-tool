// POST /api/v1/captures
//
// Phase 3C-1 commit 2: shareState.d may now contain 1..N device IDs (the
// gateway rejects with 400 `too_many_frames` above CAPTURE_BATCH_MAX_FRAMES,
// so the worker is never asked to hand out a 33-frame batch). The per-IP
// frames-per-hour rate-limit bucket is debited by `frames` so a 4-frame
// batch counts as 4 against `CAPTURE_FRAMES_PER_IP_HOUR` while only 1
// against `per_ip_hour`.
//
// Strict-backward-compat: pass-through of the worker response is unchanged.
// For single-frame requests the worker returns top-level `jobId` alongside
// the new `batchId` + `frames[]` so the existing frontend client (which
// reads `json.jobId`) keeps working.
//
// When NEXT_PUBLIC_CAPTURE_ENABLED is unset/false the route returns 404 so
// disabled deployments do not expose the surface. UI hiding alone is not
// enough.

import { NextResponse } from "next/server";

import { validateUrl } from "@shared/urlValidation.core";

import { getGatewayEnv } from "@/lib/server/env";
import { getCaptureRateLimiter } from "@/lib/server/rateLimit";
import { callWorker } from "@/lib/server/workerClient";

export const runtime = "nodejs";

type CaptureRequestBody = {
  shareState?: unknown;
  format?: unknown;
};

export async function POST(req: Request): Promise<Response> {
  const env = getGatewayEnv();
  if (!env.captureEnabled) {
    return notFound();
  }
  if (env.captureKillSwitch) {
    return error(403, "kill_switch", "Capture API disabled by kill switch.");
  }
  if (!env.workerApiUrl || !env.workerSecret) {
    return error(503, "service_unavailable", "Capture worker is not configured.");
  }

  if (!isOriginAllowed(req, env.originAllowlist)) {
    return error(401, "origin_not_allowed", "Origin is not allowed to call this endpoint.");
  }

  let body: CaptureRequestBody;
  try {
    body = (await req.json()) as CaptureRequestBody;
  } catch {
    return error(400, "invalid_body", "Body is not valid JSON.");
  }

  const shareState = body.shareState;
  if (typeof shareState !== "object" || shareState === null) {
    return error(400, "invalid_body", "shareState is required.");
  }
  const u = (shareState as { u?: unknown }).u;
  if (typeof u !== "string" || u.length === 0) {
    return error(400, "invalid_body", "shareState.u is required.");
  }

  const urlCheck = validateUrl(u, { allowPrivate: false });
  if (!urlCheck.ok) {
    return error(400, "invalid_url", urlCheck.error);
  }

  // Frames count: defaults to 1 when shareState.d is absent (the worker
  // rejects with `no_device` in that case; we still treat it as 1 against
  // the rate limit so a malformed request can't bypass quotas by omitting d).
  const frameIds = (shareState as { d?: unknown }).d;
  const frameCount = Array.isArray(frameIds) ? frameIds.length : 1;
  if (frameCount > env.maxBatchFrames) {
    return error(
      400,
      "too_many_frames",
      `shareState.d contains ${frameCount} frames; max is ${env.maxBatchFrames}.`,
    );
  }

  const ip = clientIp(req);
  const targetHost = new URL(urlCheck.url).hostname;
  const limiter = getCaptureRateLimiter();

  const limit = await limiter.checkPostLimits(
    ip,
    targetHost,
    Math.max(1, frameCount),
  );
  if (!limit.allowed) {
    const headers = new Headers({ "Retry-After": String(limit.retryAfterSeconds) });
    return NextResponse.json(
      { error: { code: limit.reason, message: "Rate limit exceeded." } },
      { status: 429, headers },
    );
  }

  try {
    const result = await callWorker({
      workerApiUrl: env.workerApiUrl,
      workerSecret: env.workerSecret,
      method: "POST",
      path: "/v1/captures",
      body: {
        shareState: { ...(shareState as Record<string, unknown>), u: urlCheck.url },
        format: body.format,
      },
    });
    if (result.status === 202) {
      return NextResponse.json(result.body ?? null, { status: 202 });
    }
    if (result.status >= 400 && result.status < 500) {
      return NextResponse.json(result.body ?? { error: { code: "worker_rejected", message: "Worker rejected request." } }, {
        status: result.status,
      });
    }
    return error(503, "worker_unavailable", `Worker returned ${result.status}.`);
  } catch (err) {
    return error(503, "worker_unreachable", err instanceof Error ? err.message : "Worker unreachable.");
  } finally {
    await limiter.releaseInFlight(ip);
  }
}

function isOriginAllowed(req: Request, allowlist: readonly string[]): boolean {
  if (allowlist.length === 0) return true; // empty allowlist = unrestricted (advisory)
  const origin = req.headers.get("origin");
  if (!origin) return false;
  return allowlist.includes(origin);
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = req.headers.get("x-real-ip");
  if (real) return real;
  return "0.0.0.0";
}

function notFound(): Response {
  return NextResponse.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
}

function error(status: number, code: string, message: string): Response {
  return NextResponse.json({ error: { code, message } }, { status });
}
