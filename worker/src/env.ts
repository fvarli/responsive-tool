// Environment loading + validation. Fails fast on bad input rather than
// clamping silently. R2 credentials are required in production but degrade
// to a `503 r2_not_configured` response in non-production so a developer can
// run the rest of the worker locally without provisioning storage.
//
// Phase 3C-1 commit 2 adds three new env knobs: REDIS_URL (when set, the
// CaptureQueue swaps from in-memory to BullMQ-on-Redis), CAPTURE_BATCH_MAX_FRAMES
// (hard cap on shareState.d.length), and WORKER_JOB_ATTEMPTS (BullMQ retry
// count; default 1 = no retries — keep the PoC conservative).

export type WorkerEnv = {
  port: number;
  nodeEnv: "development" | "production" | "test";
  sharedSecret: string;
  concurrency: number;
  maxQueue: number;
  maxBatchFrames: number;
  jobAttempts: number;
  navTimeoutMs: number;
  totalTimeoutMs: number;
  redisUrl: string | null;
  r2: WorkerR2Env | null;
};

export type WorkerR2Env = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicHost: string | null;
};

function parseInteger(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
  name: string,
): number {
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) {
    throw new Error(`${name} must be an integer (got "${raw}")`);
  }
  if (n < min || n > max) {
    throw new Error(`${name} must be in [${min}, ${max}] (got ${n})`);
  }
  return n;
}

function parseNodeEnv(raw: string | undefined): WorkerEnv["nodeEnv"] {
  if (raw === "production" || raw === "test") return raw;
  return "development";
}

function parseR2(
  source: NodeJS.ProcessEnv,
  isProd: boolean,
): WorkerR2Env | null {
  const accountId = source.R2_ACCOUNT_ID;
  const accessKeyId = source.R2_ACCESS_KEY_ID;
  const secretAccessKey = source.R2_SECRET_ACCESS_KEY;
  const bucket = source.R2_BUCKET;
  const publicHost = source.R2_PUBLIC_HOST;

  const allPresent =
    !!accountId && !!accessKeyId && !!secretAccessKey && !!bucket;

  if (!allPresent) {
    if (isProd) {
      throw new Error(
        "R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET are required when NODE_ENV=production.",
      );
    }
    return null;
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    publicHost: publicHost && publicHost.length > 0 ? publicHost : null,
  };
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  const nodeEnv = parseNodeEnv(source.NODE_ENV);
  const sharedSecret = source.WORKER_SHARED_SECRET;
  if (!sharedSecret || sharedSecret.length < 16) {
    throw new Error(
      "WORKER_SHARED_SECRET is required and must be at least 16 characters.",
    );
  }
  const redisUrlRaw = source.REDIS_URL;
  const redisUrl =
    redisUrlRaw && redisUrlRaw.length > 0 ? redisUrlRaw : null;
  return {
    port: parseInteger(source.PORT, 8080, 1, 65535, "PORT"),
    nodeEnv,
    sharedSecret,
    concurrency: parseInteger(
      source.WORKER_CONCURRENCY,
      2,
      1,
      16,
      "WORKER_CONCURRENCY",
    ),
    maxQueue: parseInteger(
      source.WORKER_MAX_QUEUE,
      20,
      1,
      256,
      "WORKER_MAX_QUEUE",
    ),
    maxBatchFrames: parseInteger(
      source.CAPTURE_BATCH_MAX_FRAMES,
      8,
      1,
      32,
      "CAPTURE_BATCH_MAX_FRAMES",
    ),
    jobAttempts: parseInteger(
      source.WORKER_JOB_ATTEMPTS,
      1,
      1,
      5,
      "WORKER_JOB_ATTEMPTS",
    ),
    navTimeoutMs: parseInteger(
      source.WORKER_NAV_TIMEOUT_MS,
      30_000,
      1_000,
      120_000,
      "WORKER_NAV_TIMEOUT_MS",
    ),
    totalTimeoutMs: parseInteger(
      source.WORKER_TOTAL_TIMEOUT_MS,
      60_000,
      5_000,
      300_000,
      "WORKER_TOTAL_TIMEOUT_MS",
    ),
    redisUrl,
    r2: parseR2(source, nodeEnv === "production"),
  };
}
