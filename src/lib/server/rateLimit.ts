// In-memory rate limit / quota counters. Phase 3B PoC: per-Vercel-instance,
// resets on cold start. Documented limitation; Phase 3C migrates to Redis.
// Token-bucket-style sliding windows implemented as plain Maps.

type WindowedCounter = {
  count: number;
  windowStartMs: number;
};

const PER_IP_PER_HOUR = 30;
const PER_IP_HOST_PER_HOUR = 10;
const IN_FLIGHT_PER_IP = 5;
const PER_IP_GET_PER_MINUTE = 60;
const DAILY_PLATFORM_TOTAL = 1000;

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const perIp: Map<string, WindowedCounter> = new Map();
const perIpHost: Map<string, WindowedCounter> = new Map();
const perIpGet: Map<string, WindowedCounter> = new Map();
const inFlight: Map<string, number> = new Map();
const daily: WindowedCounter = { count: 0, windowStartMs: Date.now() };

export type LimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | "per_ip_hour"
        | "per_ip_host_hour"
        | "in_flight"
        | "per_ip_get_minute"
        | "daily_total";
      retryAfterSeconds: number;
    };

function bumpWindow(
  store: Map<string, WindowedCounter>,
  key: string,
  windowMs: number,
  limit: number,
  now: number,
): { allowed: boolean; resetMs: number } {
  const existing = store.get(key);
  if (!existing || now - existing.windowStartMs >= windowMs) {
    store.set(key, { count: 1, windowStartMs: now });
    return { allowed: true, resetMs: now + windowMs };
  }
  if (existing.count >= limit) {
    return { allowed: false, resetMs: existing.windowStartMs + windowMs };
  }
  existing.count += 1;
  return { allowed: true, resetMs: existing.windowStartMs + windowMs };
}

export function checkPostLimits(
  ip: string,
  targetHost: string,
  now: number = Date.now(),
): LimitDecision {
  // Daily platform-wide kill ceiling.
  if (now - daily.windowStartMs >= DAY_MS) {
    daily.windowStartMs = now;
    daily.count = 0;
  }
  if (daily.count >= DAILY_PLATFORM_TOTAL) {
    return {
      allowed: false,
      reason: "daily_total",
      retryAfterSeconds: Math.ceil(
        (daily.windowStartMs + DAY_MS - now) / 1000,
      ),
    };
  }

  // In-flight per IP.
  const live = inFlight.get(ip) ?? 0;
  if (live >= IN_FLIGHT_PER_IP) {
    return {
      allowed: false,
      reason: "in_flight",
      retryAfterSeconds: 30,
    };
  }

  const ipBump = bumpWindow(perIp, ip, HOUR_MS, PER_IP_PER_HOUR, now);
  if (!ipBump.allowed) {
    return {
      allowed: false,
      reason: "per_ip_hour",
      retryAfterSeconds: Math.ceil((ipBump.resetMs - now) / 1000),
    };
  }

  const hostKey = `${ip}|${targetHost.toLowerCase()}`;
  const hostBump = bumpWindow(
    perIpHost,
    hostKey,
    HOUR_MS,
    PER_IP_HOST_PER_HOUR,
    now,
  );
  if (!hostBump.allowed) {
    return {
      allowed: false,
      reason: "per_ip_host_hour",
      retryAfterSeconds: Math.ceil((hostBump.resetMs - now) / 1000),
    };
  }

  daily.count += 1;
  inFlight.set(ip, live + 1);
  return { allowed: true };
}

export function releaseInFlight(ip: string): void {
  const live = inFlight.get(ip) ?? 0;
  if (live <= 1) inFlight.delete(ip);
  else inFlight.set(ip, live - 1);
}

export function checkGetLimits(
  ip: string,
  now: number = Date.now(),
): LimitDecision {
  const bump = bumpWindow(
    perIpGet,
    ip,
    MINUTE_MS,
    PER_IP_GET_PER_MINUTE,
    now,
  );
  if (!bump.allowed) {
    return {
      allowed: false,
      reason: "per_ip_get_minute",
      retryAfterSeconds: Math.ceil((bump.resetMs - now) / 1000),
    };
  }
  return { allowed: true };
}
