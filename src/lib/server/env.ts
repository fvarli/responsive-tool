// Server-only env access. Imported from API routes; never bundled into the
// browser build because nothing under `app/api/**/route.ts` ships to the
// client. The same `NEXT_PUBLIC_CAPTURE_ENABLED` flag the UI reads is
// re-checked here so a disabled deployment 404s the API too — UI hiding
// alone is not enough.

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

export type GatewayEnv = {
  captureEnabled: boolean;
  captureKillSwitch: boolean;
  workerApiUrl: string | null;
  workerSecret: string | null;
  originAllowlist: readonly string[];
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

export function getGatewayEnv(): GatewayEnv {
  return {
    captureEnabled: parseBool(process.env.NEXT_PUBLIC_CAPTURE_ENABLED, false),
    captureKillSwitch: parseBool(process.env.CAPTURE_KILL_SWITCH, false),
    workerApiUrl: process.env.WORKER_API_URL ?? null,
    workerSecret: process.env.WORKER_SECRET ?? null,
    originAllowlist: parseList(process.env.CAPTURE_ORIGIN_ALLOWLIST),
  };
}
