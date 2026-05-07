// Capture-API rate-limit boundary. Phase 3C-1 commit 2 adds a Redis-backed
// implementation behind the same `CaptureRateLimiter` interface and a per-IP
// frames-per-hour bucket so multi-frame batches debit N entries per POST
// even though the per-IP captures bucket only debits one (the request).
//
// All limiter methods are async-typed. The in-memory impl resolves
// synchronously; the Redis impl actually awaits.
//
// The daily platform-wide auto-cap (`daily_total`) stays in the in-memory
// impl per design — it's an additional safety ceiling. The operator
// override (`CAPTURE_KILL_SWITCH`) is a separate env-driven gate handled
// by the route itself, not by this limiter.

import { getGatewayEnv } from "./env";
import { createRedisCaptureRateLimiter } from "./rateLimit.redis";

export type LimitReason =
  | "per_ip_hour"
  | "per_ip_host_hour"
  | "per_ip_frames_hour"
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
  /** `frames` is the number of capture frames the request would enqueue. */
  checkPostLimits(
    ip: string,
    targetHost: string,
    frames: number,
  ): Promise<LimitDecision>;
  releaseInFlight(ip: string): Promise<void>;
  checkGetLimits(ip: string): Promise<LimitDecision>;
}

export type RateLimiterCaps = {
  perIpHour: number;
  perIpHostHour: number;
  framesPerIpHour: number;
  inFlightPerIp: number;
  perIpGetMinute: number;
  dailyTotal: number;
};

export type RateLimiterBackend = "memory" | "redis";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type WindowedCounter = {
  count: number;
  windowStartMs: number;
};

function defaultCaps(env: ReturnType<typeof getGatewayEnv>): RateLimiterCaps {
  return {
    perIpHour: 30,
    perIpHostHour: 10,
    framesPerIpHour: env.framesPerIpHour,
    inFlightPerIp: 5,
    perIpGetMinute: 60,
    dailyTotal: 1000,
  };
}

function createInMemoryCaptureRateLimiter(
  caps: RateLimiterCaps,
): CaptureRateLimiter {
  const perIp = new Map<string, WindowedCounter>();
  const perIpHost = new Map<string, WindowedCounter>();
  const perIpFrames = new Map<string, WindowedCounter>();
  const perIpGet = new Map<string, WindowedCounter>();
  const inFlight = new Map<string, number>();
  const daily: WindowedCounter = { count: 0, windowStartMs: Date.now() };

  function bumpWindow(
    store: Map<string, WindowedCounter>,
    key: string,
    windowMs: number,
    limit: number,
    now: number,
    increment: number = 1,
  ): { allowed: boolean; resetMs: number } {
    const existing = store.get(key);
    if (!existing || now - existing.windowStartMs >= windowMs) {
      if (increment > limit) {
        return { allowed: false, resetMs: now + windowMs };
      }
      store.set(key, { count: increment, windowStartMs: now });
      return { allowed: true, resetMs: now + windowMs };
    }
    if (existing.count + increment > limit) {
      return { allowed: false, resetMs: existing.windowStartMs + windowMs };
    }
    existing.count += increment;
    return { allowed: true, resetMs: existing.windowStartMs + windowMs };
  }

  return {
    async checkPostLimits(ip, targetHost, frames): Promise<LimitDecision> {
      const now = Date.now();

      if (now - daily.windowStartMs >= DAY_MS) {
        daily.windowStartMs = now;
        daily.count = 0;
      }
      if (daily.count >= caps.dailyTotal) {
        return {
          allowed: false,
          reason: "daily_total",
          retryAfterSeconds: Math.ceil(
            (daily.windowStartMs + DAY_MS - now) / 1000,
          ),
        };
      }

      const live = inFlight.get(ip) ?? 0;
      if (live >= caps.inFlightPerIp) {
        return {
          allowed: false,
          reason: "in_flight",
          retryAfterSeconds: 30,
        };
      }

      const ipBump = bumpWindow(perIp, ip, HOUR_MS, caps.perIpHour, now);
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
        caps.perIpHostHour,
        now,
      );
      if (!hostBump.allowed) {
        return {
          allowed: false,
          reason: "per_ip_host_hour",
          retryAfterSeconds: Math.ceil((hostBump.resetMs - now) / 1000),
        };
      }

      const framesToCharge = Math.max(1, frames);
      const framesBump = bumpWindow(
        perIpFrames,
        ip,
        HOUR_MS,
        caps.framesPerIpHour,
        now,
        framesToCharge,
      );
      if (!framesBump.allowed) {
        return {
          allowed: false,
          reason: "per_ip_frames_hour",
          retryAfterSeconds: Math.ceil((framesBump.resetMs - now) / 1000),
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
        caps.perIpGetMinute,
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
let cachedBackend: RateLimiterBackend | null = null;

/**
 * Singleton accessor. Picks Redis when `REDIS_URL` is set, otherwise falls
 * back to the in-memory limiter (Phase 3B parity for local dev). Cached so
 * per-request handlers don't allocate a new instance per call.
 */
export function getCaptureRateLimiter(): CaptureRateLimiter {
  if (cachedLimiter) return cachedLimiter;
  const env = getGatewayEnv();
  const caps = defaultCaps(env);
  if (env.redisUrl) {
    cachedLimiter = createRedisCaptureRateLimiter({
      redisUrl: env.redisUrl,
      caps,
    });
    cachedBackend = "redis";
  } else {
    cachedLimiter = createInMemoryCaptureRateLimiter(caps);
    cachedBackend = "memory";
  }
  return cachedLimiter;
}

/** Test/diagnostics hook — undefined until `getCaptureRateLimiter()` runs. */
export function rateLimiterBackend(): RateLimiterBackend | null {
  return cachedBackend;
}
