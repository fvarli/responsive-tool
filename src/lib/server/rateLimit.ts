// Capture-API rate-limit boundary. Phase 3B used module-level Maps for
// per-IP / per-(IP, host) / in-flight / GET / daily counters that reset on
// every Vercel cold start. Phase 3C-1 commit 1 introduces the
// `CaptureRateLimiter` interface and an in-memory implementation behind a
// singleton factory; commit 2 will add a Redis-backed sibling that the
// factory picks when `REDIS_URL` is set.
//
// All limiter methods are async-typed so the Redis backend can land without
// reshaping call sites. The in-memory implementation resolves synchronously.

export type LimitReason =
  | "per_ip_hour"
  | "per_ip_host_hour"
  | "in_flight"
  | "per_ip_get_minute"
  | "daily_total";

export type LimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason: LimitReason;
      retryAfterSeconds: number;
    };

export interface CaptureRateLimiter {
  checkPostLimits(ip: string, targetHost: string): Promise<LimitDecision>;
  releaseInFlight(ip: string): Promise<void>;
  checkGetLimits(ip: string): Promise<LimitDecision>;
}

export type RateLimiterBackend = "memory" | "redis";

const PER_IP_PER_HOUR = 30;
const PER_IP_HOST_PER_HOUR = 10;
const IN_FLIGHT_PER_IP = 5;
const PER_IP_GET_PER_MINUTE = 60;
const DAILY_PLATFORM_TOTAL = 1000;

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type WindowedCounter = {
  count: number;
  windowStartMs: number;
};

function createInMemoryCaptureRateLimiter(): CaptureRateLimiter {
  const perIp = new Map<string, WindowedCounter>();
  const perIpHost = new Map<string, WindowedCounter>();
  const perIpGet = new Map<string, WindowedCounter>();
  const inFlight = new Map<string, number>();
  const daily: WindowedCounter = { count: 0, windowStartMs: Date.now() };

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

  return {
    async checkPostLimits(ip, targetHost): Promise<LimitDecision> {
      const now = Date.now();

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
    },

    async releaseInFlight(ip): Promise<void> {
      const live = inFlight.get(ip) ?? 0;
      if (live <= 1) inFlight.delete(ip);
      else inFlight.set(ip, live - 1);
    },

    async checkGetLimits(ip): Promise<LimitDecision> {
      const now = Date.now();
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
    },
  };
}

let cachedLimiter: CaptureRateLimiter | null = null;

/**
 * Singleton accessor. Phase 3C-1 commit 1 always returns the in-memory
 * limiter; commit 2 will pick a Redis-backed sibling when `REDIS_URL` is
 * set. Cached so per-request handlers don't allocate a new instance per call.
 */
export function getCaptureRateLimiter(): CaptureRateLimiter {
  if (!cachedLimiter) {
    cachedLimiter = createInMemoryCaptureRateLimiter();
  }
  return cachedLimiter;
}
