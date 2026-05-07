// Capture queue boundary. Phase 3B kept the bounded-concurrency queue and
// the in-memory job store as two separate modules; Phase 3C-1 collapses them
// behind one `CaptureQueue` interface so request handlers don't talk to the
// implementation directly. The interface is shape-equivalent to a future
// Redis/BullMQ-backed sibling (see PHASE_3C_NOTES.md), but commit 1 ships
// only the in-memory implementation — behaviour is identical to Phase 3B.
//
// Lifecycles are explicit: `start()` schedules background sweeping (memory)
// or wires worker events (redis); `drain(ms)` waits for in-flight + pending
// work; `stop()` tears down timers / clients.

import { createInMemoryCaptureQueue } from "./captureQueue.memory";
import type {
  CaptureFormat,
  Job,
  JobError,
  JobResult,
  ShareState,
} from "./types";

export type CaptureBackend = "memory" | "redis";

export type CaptureQueueStats = {
  inFlight: number;
  pending: number;
  capacity: number;
  jobCount: number;
  backend: CaptureBackend;
};

export type EnqueueError = {
  code: "queue_full";
  message: string;
};

export type EnqueueResult =
  | { ok: true; job: Job }
  | { ok: false; error: EnqueueError };

export type RunCaptureOutcome =
  | { ok: true; result: JobResult }
  | { ok: false; error: JobError };

export type RunCaptureFn = (job: Job) => Promise<RunCaptureOutcome>;

export type CaptureQueueLogger = {
  info: (data: object, msg: string) => void;
};

export type CreateCaptureQueueOptions = {
  backend: CaptureBackend;
  concurrency: number;
  maxQueue: number;
  runCapture: RunCaptureFn;
  logger?: CaptureQueueLogger;
};

export interface CaptureQueue {
  /** Persist a new job and enqueue its run; returns immediately. */
  enqueueCapture(input: {
    shareState: ShareState;
    format: CaptureFormat;
  }): EnqueueResult;
  /** Lookup by job id. Returns `undefined` for unknown / purged jobs. */
  getJob(id: string): Job | undefined;
  /** Best-effort cancel. Idempotent on terminal jobs. */
  cancel(id: string): void;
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
    case "memory":
      return createInMemoryCaptureQueue(options);
    case "redis":
      throw new Error(
        "redis capture queue is not implemented in this commit; set REDIS_URL only after Phase 3C-1 commit 2 lands.",
      );
  }
}
