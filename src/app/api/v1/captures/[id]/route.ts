// GET    /api/v1/captures/:id  -> proxy to worker job record
// DELETE /api/v1/captures/:id  -> best-effort cancel (wire only in 3B)
//
// Both 404 when NEXT_PUBLIC_CAPTURE_ENABLED is false.

import { NextResponse } from "next/server";

import { getGatewayEnv } from "@/lib/server/env";
import { getCaptureRateLimiter } from "@/lib/server/rateLimit";
import { callWorker } from "@/lib/server/workerClient";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(req: Request, ctx: RouteContext): Promise<Response> {
  const env = getGatewayEnv();
  if (!env.captureEnabled) return notFound();
  if (!env.workerApiUrl || !env.workerSecret) {
    return error(503, "service_unavailable", "Capture worker is not configured.");
  }

  const { id } = await ctx.params;
  if (!isValidJobId(id)) {
    return error(400, "invalid_id", "Invalid job id.");
  }

  const ip = clientIp(req);
  const limit = await getCaptureRateLimiter().checkGetLimits(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: { code: limit.reason, message: "Rate limit exceeded." } },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const result = await callWorker({
      workerApiUrl: env.workerApiUrl,
      workerSecret: env.workerSecret,
      method: "GET",
      path: `/v1/captures/${id}`,
    });
    if (result.status === 200 || result.status === 404) {
      return NextResponse.json(result.body ?? null, { status: result.status });
    }
    return error(503, "worker_unavailable", `Worker returned ${result.status}.`);
  } catch (err) {
    return error(503, "worker_unreachable", err instanceof Error ? err.message : "Worker unreachable.");
  }
}

export async function DELETE(_req: Request, ctx: RouteContext): Promise<Response> {
  const env = getGatewayEnv();
  if (!env.captureEnabled) return notFound();
  if (!env.workerApiUrl || !env.workerSecret) {
    return new Response(null, { status: 204 });
  }

  const { id } = await ctx.params;
  if (!isValidJobId(id)) {
    return new Response(null, { status: 204 });
  }

  try {
    await callWorker({
      workerApiUrl: env.workerApiUrl,
      workerSecret: env.workerSecret,
      method: "DELETE",
      path: `/v1/captures/${id}`,
    });
  } catch {
    // Best-effort. Do not surface worker failures on cancel.
  }
  return new Response(null, { status: 204 });
}

const JOB_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidJobId(id: string): boolean {
  return JOB_ID_RE.test(id);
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
