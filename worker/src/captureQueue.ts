// Capture queue boundary. Phase 3C-1 commit 2 reshapes the interface around
// batches: every POST enqueues a batch of N child frame jobs (single-frame
// is just a 1-frame batch). The wire contract exposes a `batchId` plus
// per-frame `jobId`s. The interface is shape-equivalent to its in-memory
// (`captureQueue.memory.ts`) and Redis (`captureQueue.redis.ts`) backends;
// the factory picks based on `options.backend`.
//
// Lifecycles are explicit: `start()` schedules background sweeping (memory)
// or wires worker events (redis); `drain(ms)` waits for in-flight + pending
// work; `stop()` tears down timers / clients.

import type { CaptureFormat, Job, JobError, JobResult, JobStatus, ShareState } from "./types";

export type CaptureBackend = "memory" | "redis";

export type CaptureQueueStats = {
  inFlight: number;
  pending: number;
  capacity: number;
  jobCount: number;
  backend: CaptureBackend;
};

export type EnqueueError = {
  code: "queue_full" | "no_device" | "too_many_frames";
  message: string;
};

export type EnqueueBatchOk = {
  ok: true;
  batchId: string;
  frames: Array<{ deviceId: string; jobId: string }>;
};

export type EnqueueBatchResult =
  | EnqueueBatchOk
  | { ok: false; error: EnqueueError };

export type RunCaptureOutcome =
  | { ok: true; result: JobResult }
  | { ok: false; error: JobError };

export type RunCaptureFn = (job: Job) => Promise<RunCaptureOutcome>;

export type DeleteR2Fn = (key: string) => Promise<void>;

export type CaptureQueueLogger = {
  info: (data: object, msg: string) => void;
  warn?: (data: object, msg: string) => void;
};

export type CreateCaptureQueueOptions = {
  backend: CaptureBackend;
  concurrency: number;
  maxQueue: number;
  maxBatchFrames: number;
  jobAttempts: number;
  /** Per-frame capture entrypoint; the queue owns marking states. */
  runCapture: RunCaptureFn;
  /** Best-effort R2 cleanup invoked when a succeeded frame is later cancelled. */
  deleteFromR2?: DeleteR2Fn;
  logger?: CaptureQueueLogger;
  /** Required when `backend === "redis"`. */
  redisUrl?: string;
};

export type FrameStatusView = {
  deviceId: string;
  jobId: string;
  status: JobStatus;
  attemptsMade: number;
  startedAt: string | null;
  finishedAt: string | null;
  result: JobResult | null;
  error: JobError | null;
};

export type BatchAggregateStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "succeeded_with_failures";

export type BatchView = {
  id: string;
  status: BatchAggregateStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  frames: FrameStatusView[];
};

export interface CaptureQueue {
  /** Persist a batch + N child frame jobs and enqueue each frame's run. */
  enqueueBatch(input: {
    shareState: ShareState;
    format: CaptureFormat;
  }): Promise<EnqueueBatchResult>;
  /** Look up a batch by its batchId. Resolves null on unknown / expired. */
  getBatch(batchId: string): Promise<BatchView | null>;
  /** Look up the batch containing a child jobId — used by the legacy GET path. */
  getBatchByJobId(jobId: string): Promise<BatchView | null>;
  /**
   * Best-effort batch cancel. Accepts a batchId or a child jobId (legacy
   * single-frame DELETE path) and cancels the parent batch. Idempotent.
   */
  cancelBatchByAnyId(id: string): Promise<void>;
  /** Liveness / capacity inspection. */
  stats(): CaptureQueueStats;
  /** Begin background processes. Safe to call once. */
  start(): void;
  /** Wait for in-flight + pending work; resolves false on timeout. */
  drain(timeoutMs: number): Promise<boolean>;
  /** Tear down (clear sweepers, close clients, etc.). */
  stop(): Promise<void>;
}

export function createCaptureQueue(
  options: CreateCaptureQueueOptions,
): CaptureQueue {
  switch (options.backend) {
    case "memory": {
      // Lazy-loaded so the worker can boot without ioredis present in dev.
      const mem = require("./captureQueue.memory") as typeof import("./captureQueue.memory");
      return mem.createInMemoryCaptureQueue(options);
    }
    case "redis": {
      if (!options.redisUrl) {
        throw new Error("redis capture queue requires options.redisUrl");
      }
      const red = require("./captureQueue.redis") as typeof import("./captureQueue.redis");
      return red.createRedisCaptureQueue({ ...options, redisUrl: options.redisUrl });
    }
  }
}

/** Helpers used by both backends. */
export function aggregateBatchStatus(
  frames: ReadonlyArray<{ status: JobStatus }>,
): BatchAggregateStatus {
  if (frames.length === 0) return "queued";
  let succeeded = 0;
  let failed = 0;
  let cancelled = 0;
  let nonTerminal = 0;
  for (const f of frames) {
    if (f.status === "succeeded") succeeded += 1;
    else if (f.status === "failed") failed += 1;
    else if (f.status === "cancelled") cancelled += 1;
    else nonTerminal += 1;
  }
  if (nonTerminal > 0) {
    // Anything still queued / running keeps the batch "running" (or "queued"
    // if nothing has started yet — no startedAt promotion in this helper).
    return "running";
  }
  if (succeeded === frames.length) return "succeeded";
  if (cancelled === frames.length) return "cancelled";
  if (succeeded === 0) return "failed";
  return "succeeded_with_failures";
}
