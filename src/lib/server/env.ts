// Server-only env access. Imported from API routes; never bundled into the
// browser build because nothing under `app/api/**/route.ts` ships to the
// client. The same `NEXT_PUBLIC_CAPTURE_ENABLED` flag the UI reads is
// re-checked here so a disabled deployment 404s the API too — UI hiding
// alone is not enough.
//
// Phase 3C-1 commit 2 adds three knobs:
// - `REDIS_URL`: when set, the rate limiter switches to RateLimiterRedis
//   so quotas survive Vercel cold starts. Required in prod alongside the
//   worker's matching `REDIS_URL`.
// - `CAPTURE_BATCH_MAX_FRAMES`: hard cap on `shareState.d.length`; the
//   gateway returns 400 `too_many_frames` above this.
// - `CAPTURE_FRAMES_PER_IP_HOUR`: per-IP frame ceiling, debited by N per
//   POST so a multi-frame batch counts more than a single-frame one.

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

export type GatewayEnv = {
  captureEnabled: boolean;
  captureKillSwitch: boolean;
  workerApiUrl: string | null;
  workerSecret: string | null;
  originAllowlist: readonly string[];
  redisUrl: string | null;
  maxBatchFrames: number;
  framesPerIpHour: number;
};

function parseBool(raw: string | undefined, fallback = false): boolean {
  if (raw === undefined) return fallback;
  return TRUE_VALUES.has(raw.toLowerCase());
}

function parseList(raw: string | undefined): readonly string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parseInteger(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

export function getGatewayEnv(): GatewayEnv {
  const redisUrlRaw = process.env.REDIS_URL;
  return {
    // Strict equality with "true" — must match the UI gate in
    // src/components/tool/DeviceFrame.tsx so the canonical "=true" value
    // documented in docs/PHASE_3B_NOTES.md is the only way to open both the
    // API surface and the UI affordance simultaneously. Permissive parsing
    // here would silently open the API while leaving the button hidden.
    captureEnabled: process.env.NEXT_PUBLIC_CAPTURE_ENABLED === "true",
    captureKillSwitch: parseBool(process.env.CAPTURE_KILL_SWITCH, false),
    workerApiUrl: process.env.WORKER_API_URL ?? null,
    workerSecret: process.env.WORKER_SECRET ?? null,
    originAllowlist: parseList(process.env.CAPTURE_ORIGIN_ALLOWLIST),
    redisUrl: redisUrlRaw && redisUrlRaw.length > 0 ? redisUrlRaw : null,
    maxBatchFrames: parseInteger(
      process.env.CAPTURE_BATCH_MAX_FRAMES,
      8,
      1,
      32,
    ),
    framesPerIpHour: parseInteger(
      process.env.CAPTURE_FRAMES_PER_IP_HOUR,
      120,
      1,
      10_000,
    ),
  };
}
