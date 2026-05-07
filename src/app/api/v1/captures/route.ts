// POST /api/v1/captures
//
// Phase 3B gateway. Validates the request body, applies SSRF defence (the
// same shared core the worker re-applies), enforces in-memory per-IP and
// per-(IP, host) rate limits, then forwards an HMAC-signed POST to the
// worker. Returns 202 + jobId on enqueue.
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

  const ip = clientIp(req);
  const targetHost = new URL(urlCheck.url).hostname;
  const limiter = getCaptureRateLimiter();

  const limit = await limiter.checkPostLimits(ip, targetHost);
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
