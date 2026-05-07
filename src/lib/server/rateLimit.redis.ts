// Redis-backed CaptureRateLimiter. Uses `rate-limiter-flexible`'s
// `RateLimiterRedis` so windowed counters survive Vercel cold starts. The
// in-memory daily kill ceiling stays env-driven; this file owns the per-IP,
// per-(IP, host), per-IP-frames-per-hour, in-flight, and per-IP-GET counters.
//
// Phase 3C-1 commit 2: takes `frames` on `checkPostLimits` so a single POST
// can debit N entries against the per-IP-frames-per-hour bucket while the
// per-IP captures bucket only debits one (the request itself).

import { RateLimiterRedis } from "rate-limiter-flexible";

import type {
  CaptureRateLimiter,
  LimitDecision,
  RateLimiterCaps,
} from "./rateLimit";
import { getGatewayRedis } from "./redis";

const PER_IP_HOUR = "post_ip_h";
const PER_IP_HOST_HOUR = "post_iph_h";
const PER_IP_FRAMES_HOUR = "post_ipf_h";
const PER_IP_GET_MIN = "get_ip_m";
const IN_FLIGHT = "post_inflight";

const HOUR_SEC = 60 * 60;
const MIN_SEC = 60;

const IN_FLIGHT_TTL_SEC = 60; // safety reset for stuck in-flight counters

export type RedisRateLimiterDeps = {
  redisUrl: string;
  caps: RateLimiterCaps;
};

export function createRedisCaptureRateLimiter(
  deps: RedisRateLimiterDeps,
): CaptureRateLimiter {
  const storeClient = getGatewayRedis(deps.redisUrl);

  const ipHour = new RateLimiterRedis({
    storeClient,
    keyPrefix: PER_IP_HOUR,
    points: deps.caps.perIpHour,
    duration: HOUR_SEC,
  });
  const ipHostHour = new RateLimiterRedis({
    storeClient,
    keyPrefix: PER_IP_HOST_HOUR,
    points: deps.caps.perIpHostHour,
    duration: HOUR_SEC,
  });
  const ipFramesHour = new RateLimiterRedis({
    storeClient,
    keyPrefix: PER_IP_FRAMES_HOUR,
    points: deps.caps.framesPerIpHour,
    duration: HOUR_SEC,
  });
  const ipGetMin = new RateLimiterRedis({
    storeClient,
    keyPrefix: PER_IP_GET_MIN,
    points: deps.caps.perIpGetMinute,
    duration: MIN_SEC,
  });
  const inFlight = new RateLimiterRedis({
    storeClient,
    keyPrefix: IN_FLIGHT,
    points: deps.caps.inFlightPerIp,
    duration: IN_FLIGHT_TTL_SEC,
  });

  return {
    async checkPostLimits(ip, targetHost, frames): Promise<LimitDecision> {
      try {
        const live = await inFlight.consume(ip, 1);
        if (live.remainingPoints < 0) {
          return {
            allowed: false,
            reason: "in_flight",
            retryAfterSeconds: 30,
          };
        }
      } catch (err) {
        return {
          allowed: false,
          reason: "in_flight",
          retryAfterSeconds: secondsToReset(err) ?? 30,
        };
      }

      try {
        await ipHour.consume(ip, 1);
      } catch (err) {
        await safeReleaseInFlight(inFlight, ip);
        return {
          allowed: false,
          reason: "per_ip_hour",
          retryAfterSeconds: secondsToReset(err) ?? HOUR_SEC,
        };
      }

      const hostKey = `${ip}|${targetHost.toLowerCase()}`;
      try {
        await ipHostHour.consume(hostKey, 1);
      } catch (err) {
        await safeReleaseInFlight(inFlight, ip);
        return {
          allowed: false,
          reason: "per_ip_host_hour",
          retryAfterSeconds: secondsToReset(err) ?? HOUR_SEC,
        };
      }

      const framesToCharge = Math.max(1, frames);
      try {
        await ipFramesHour.consume(ip, framesToCharge);
      } catch (err) {
        await safeReleaseInFlight(inFlight, ip);
        return {
          allowed: false,
          reason: "per_ip_frames_hour",
          retryAfterSeconds: secondsToReset(err) ?? HOUR_SEC,
        };
      }

      return { allowed: true };
    },

    async releaseInFlight(ip): Promise<void> {
      await safeReleaseInFlight(inFlight, ip);
    },

    async checkGetLimits(ip): Promise<LimitDecision> {
      try {
        await ipGetMin.consume(ip, 1);
        return { allowed: true };
      } catch (err) {
        return {
          allowed: false,
          reason: "per_ip_get_minute",
          retryAfterSeconds: secondsToReset(err) ?? MIN_SEC,
        };
      }
    },
  };
}

async function safeReleaseInFlight(
  limiter: RateLimiterRedis,
  ip: string,
): Promise<void> {
  try {
    await limiter.reward(ip, 1);
  } catch {
    // Best-effort: a stuck counter expires after IN_FLIGHT_TTL_SEC.
  }
}

type RateLimiterRes = {
  msBeforeNext?: number;
};

function secondsToReset(err: unknown): number | null {
  if (err && typeof err === "object" && "msBeforeNext" in err) {
    const ms = (err as RateLimiterRes).msBeforeNext;
    if (typeof ms === "number" && Number.isFinite(ms)) {
      return Math.ceil(ms / 1000);
    }
  }
  return null;
}
