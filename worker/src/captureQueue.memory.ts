// In-memory CaptureQueue implementation. Phase 3C-1 commit 2 reshapes this
// around batches: every enqueue creates one MemoryBatch + N child jobs that
// share the parent batchId. Single-frame requests are just 1-frame batches.
// Behaviour for single-frame stays observationally identical to Phase 3B —
// the batch wrapper is only visible on the wire, not in the per-frame
// runCapture loop.
//
// Used for local dev (`REDIS_URL` unset) and for tests. Worker restart loses
// all state; the Redis backend (commit 2 sibling) provides durability.

import { randomUUID } from "node:crypto";

import {
  aggregateBatchStatus,
  type BatchView,
  type CaptureQueue,
  type CaptureQueueStats,
  type CreateCaptureQueueOptions,
  type EnqueueBatchResult,
  type FrameStatusView,
} from "./captureQueue";
import { captureKey } from "./r2";
import type {
  CaptureFormat,
  Job,
  JobError,
  JobResult,
  JobStatus,
  ShareState,
} from "./types";

const JOB_TTL_MS = 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;

type MemoryBatch = {
  batchId: string;
  createdAt: string;
  frameJobIds: string[];
  cancelled: boolean;
};

type Pending = {
  task: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

export function createInMemoryCaptureQueue(
  options: CreateCaptureQueueOptions,
): CaptureQueue {
  const jobs = new Map<string, Job>();
  const batches = new Map<string, MemoryBatch>();
  const pending: Pending[] = [];
  let inFlight = 0;
  let sweeper: NodeJS.Timeout | null = null;

  function pump(): void {
    while (inFlight < options.concurrency && pending.length > 0) {
      const next = pending.shift();
      if (!next) break;
      inFlight += 1;
      next
        .task()
        .then((value) => next.resolve(value))
        .catch((reason: unknown) => next.reject(reason))
        .finally(() => {
          inFlight -= 1;
          pump();
        });
    }
  }

  function rawEnqueue<T>(
    task: () => Promise<T>,
  ): { ok: true; result: Promise<T> } | { ok: false } {
    if (
      inFlight + pending.length >=
      options.concurrency + options.maxQueue
    ) {
      return { ok: false };
    }
    const result = new Promise<T>((resolve, reject) => {
      pending.push({
        task: task as () => Promise<unknown>,
        resolve: resolve as (v: unknown) => void,
        reject,
      });
    });
    pump();
    return { ok: true, result };
  }

  function transition(
    id: string,
    patch: Partial<
      Pick<Job, "status" | "startedAt" | "finishedAt" | "result" | "error">
    >,
  ): Job | undefined {
    const current = jobs.get(id);
    if (!current) return undefined;
    const next: Job = { ...current };
    if (patch.status !== undefined) next.status = patch.status;
    if (patch.startedAt !== undefined) next.startedAt = patch.startedAt;
    if (patch.finishedAt !== undefined) next.finishedAt = patch.finishedAt;
    if (patch.result !== undefined) next.result = patch.result;
    if (patch.error !== undefined) next.error = patch.error;
    jobs.set(id, next);
    return next;
  }

  function markRunning(id: string): void {
    transition(id, {
      status: "running",
      startedAt: new Date().toISOString(),
    });
  }

  function markSucceeded(id: string, result: JobResult): void {
    transition(id, {
      status: "succeeded",
      finishedAt: new Date().toISOString(),
      result,
    });
  }

  function markFailed(id: string, error: JobError): void {
    transition(id, {
      status: "failed",
      finishedAt: new Date().toISOString(),
      error,
    });
  }

  function markCancelled(id: string): void {
    const current = jobs.get(id);
    if (!current) return;
    if (isTerminal(current.status)) return;
    transition(id, {
      status: "cancelled",
      finishedAt: new Date().toISOString(),
    });
  }

  function makeFrameShareState(
    parent: ShareState,
    deviceId: string,
  ): ShareState {
    return { ...parent, d: [deviceId] };
  }

  function buildFrameView(jobId: string): FrameStatusView | null {
    const job = jobs.get(jobId);
    if (!job) return null;
    return {
      deviceId: job.deviceId,
      jobId: job.id,
      status: job.status,
      attemptsMade: job.attemptsMade ?? 1,
      startedAt: job.startedAt ?? null,
      finishedAt: job.finishedAt ?? null,
      result: job.result ?? null,
      error: job.error ?? null,
    };
  }

  function buildBatchView(batch: MemoryBatch): BatchView {
    const frames: FrameStatusView[] = [];
    for (const jobId of batch.frameJobIds) {
      const view = buildFrameView(jobId);
      if (view) frames.push(view);
    }
    const status = aggregateBatchStatus(frames);
    let startedAt: string | null = null;
    let finishedAt: string | null = null;
    for (const f of frames) {
      if (f.startedAt && (!startedAt || f.startedAt < startedAt)) {
        startedAt = f.startedAt;
      }
      if (f.finishedAt && (!finishedAt || f.finishedAt > finishedAt)) {
        finishedAt = f.finishedAt;
      }
    }
    // finishedAt is only meaningful when every frame is terminal.
    const allTerminal = frames.every((f) => isTerminal(f.status));
    return {
      id: batch.batchId,
      status,
      createdAt: batch.createdAt,
      startedAt,
      finishedAt: allTerminal ? finishedAt : null,
      frames,
    };
  }

  function sweep(now: number = Date.now()): number {
    let purged = 0;
    for (const [batchId, batch] of batches) {
      const createdAtMs = Date.parse(batch.createdAt);
      if (Number.isFinite(createdAtMs) && now - createdAtMs > JOB_TTL_MS) {
        for (const jobId of batch.frameJobIds) {
          jobs.delete(jobId);
        }
        batches.delete(batchId);
        purged += 1;
      }
    }
    return purged;
  }

  function resolveBatchId(id: string): string | null {
    if (batches.has(id)) return id;
    const job = jobs.get(id);
    return job ? job.batchId : null;
  }

  return {
    async enqueueBatch(input): Promise<EnqueueBatchResult> {
      const deviceIds = input.shareState.d ?? [];
      if (deviceIds.length === 0) {
        return {
          ok: false,
          error: {
            code: "no_device",
            message: "shareState.d must contain at least one device id.",
          },
        };
      }
      if (deviceIds.length > options.maxBatchFrames) {
        return {
          ok: false,
          error: {
            code: "too_many_frames",
            message: `shareState.d contains ${deviceIds.length} frames; max is ${options.maxBatchFrames}.`,
          },
        };
      }

      // Fail-fast capacity check so a partial batch never lands.
      const used = inFlight + pending.length;
      const totalSlots = options.concurrency + options.maxQueue;
      if (used + deviceIds.length > totalSlots) {
        return {
          ok: false,
          error: {
            code: "queue_full",
            message: "Worker queue is at capacity. Try again shortly.",
          },
        };
      }

      const batchId = randomUUID();
      const createdAt = new Date().toISOString();
      const batch: MemoryBatch = {
        batchId,
        createdAt,
        frameJobIds: [],
        cancelled: false,
      };

      const frames: Array<{ deviceId: string; jobId: string }> = [];

      for (const deviceId of deviceIds) {
        const job: Job = {
          id: randomUUID(),
          batchId,
          deviceId,
          createdAt,
          status: "queued",
          input: {
            shareState: makeFrameShareState(input.shareState, deviceId),
            format: input.format,
          },
          attemptsMade: 0,
        };
        jobs.set(job.id, job);
        batch.frameJobIds.push(job.id);
        frames.push({ deviceId, jobId: job.id });

        const enqueue = rawEnqueue(async () => {
          const live = jobs.get(job.id);
          if (!live) return;
          if (batch.cancelled) {
            markCancelled(job.id);
            return;
          }
          markRunning(job.id);
          try {
            const outcome = await options.runCapture(job);
            if (outcome.ok) {
              markSucceeded(job.id, outcome.result);
              if (batch.cancelled && options.deleteFromR2) {
                const key = captureKey(job.id, job.deviceId);
                options.deleteFromR2(key).catch(() => {});
              }
            } else {
              markFailed(job.id, outcome.error);
            }
          } catch (err) {
            markFailed(job.id, {
              code: "internal",
              message: err instanceof Error ? err.message : String(err),
            });
          }
        });
        if (!enqueue.ok) {
          // Should not happen — capacity was pre-checked. Keep as defence.
          markFailed(job.id, {
            code: "queue_full",
            message: "Worker queue is at capacity.",
          });
        } else {
          enqueue.result.catch(() => {});
        }
      }

      batches.set(batchId, batch);

      return { ok: true, batchId, frames };
    },

    async getBatch(batchId): Promise<BatchView | null> {
      const batch = batches.get(batchId);
      if (!batch) return null;
      return buildBatchView(batch);
    },

    async getBatchByJobId(jobId): Promise<BatchView | null> {
      const job = jobs.get(jobId);
      if (!job) return null;
      const batch = batches.get(job.batchId);
      if (!batch) return null;
      return buildBatchView(batch);
    },

    async cancelBatchByAnyId(id): Promise<void> {
      const batchId = resolveBatchId(id);
      if (!batchId) return;
      const batch = batches.get(batchId);
      if (!batch || batch.cancelled) return;
      batch.cancelled = true;
      // Sweep already-succeeded frames for R2 cleanup. Frames in flight will
      // self-clean when they hit the post-success hook in the closure above.
      // Queued frames are cancelled here so the API reflects the new state
      // immediately even before the queue's pump reaches them.
      for (const jobId of batch.frameJobIds) {
        const job = jobs.get(jobId);
        if (!job) continue;
        if (job.status === "queued") {
          markCancelled(jobId);
        } else if (job.status === "succeeded" && options.deleteFromR2) {
          options.deleteFromR2(captureKey(job.id, job.deviceId)).catch(() => {});
        }
      }
    },

    stats(): CaptureQueueStats {
      return {
        inFlight,
        pending: pending.length,
        capacity: options.concurrency + options.maxQueue,
        jobCount: jobs.size,
        backend: "memory",
      };
    },

    start() {
      if (sweeper) return;
      sweeper = setInterval(() => {
        const purged = sweep();
        if (purged > 0) {
          options.logger?.info({ purged }, "swept expired batches");
        }
      }, SWEEP_INTERVAL_MS);
      // Don't keep the process alive solely for the sweeper.
      sweeper.unref();
    },

    async drain(timeoutMs) {
      const start = Date.now();
      while (inFlight > 0 || pending.length > 0) {
        if (Date.now() - start > timeoutMs) return false;
        await new Promise((r) => setTimeout(r, 100));
      }
      return true;
    },

    async stop() {
      if (sweeper) {
        clearInterval(sweeper);
        sweeper = null;
      }
    },
  };
}

function isTerminal(status: JobStatus): boolean {
  return (
    status === "succeeded" || status === "failed" || status === "cancelled"
  );
}
