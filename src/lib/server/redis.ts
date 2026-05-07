// Lazy singleton ioredis client for the gateway. Phase 3C-1 commit 2 only
// uses this for the Redis-backed rate limiter; the gateway never talks to
// the BullMQ queue directly (that's the worker's responsibility — gateway
// proxies POST/GET/DELETE via HMAC-signed HTTP).
//
// `node:nodejs` runtime only — `ioredis` is not Edge-compatible. The route
// files set `export const runtime = "nodejs"` so this is safe to import
// from any of them.

import IORedis, { type Redis } from "ioredis";

let cached: Redis | null = null;

export function getGatewayRedis(redisUrl: string): Redis {
  if (cached) return cached;
  cached = new IORedis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
  });
  return cached;
}
