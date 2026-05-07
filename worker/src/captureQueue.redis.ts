// Redis-backed CaptureQueue implementation using BullMQ. Each frame is one
// BullMQ Job; batches are tracked in a Redis hash so cancel can flip a flag
// the per-job processor checks before each capture. Job state is fetched
// from BullMQ on demand for `getBatch` aggregation. Process restart is
// safe: queued + active jobs survive in Redis and the worker resumes them.
//
// Phase 3C-1 commit 2 keeps `attempts: 1` (no automatic retries) and
// `removeOnComplete/Fail: { age: 3600 }` to match the existing 1h R2
// lifecycle. The single shared queue name "captures" is fine while we
// have one worker per deployment; multi-region would partition further.

import { randomUUID } from "node:crypto";

import {
  type Job as BullJob,
  Queue,
  Worker as BullWorker,
} from "bullmq";
import IORedis, { type Redis } from "ioredis";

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

const QUEUE_NAME = "captures";
const BATCH_KEY_PREFIX = "captures:batch:";
const JOB_INDEX_PREFIX = "captures:job:"; // jobId -> batchId
const TTL_SECONDS = 3600;
const CANCEL_SENTINEL = "__cancelled__";

type FrameJobData = {
  batchId: string;
  deviceId: string;
  shareState: ShareState;
  format: CaptureFormat;
  createdAt: string;
};

type FrameReturn = {
  result: JobResult;
};

type RedisQueueOptions = CreateCaptureQueueOptions & { redisUrl: string };

export function createRedisCaptureQueue(
  opts: RedisQueueOptions,
): CaptureQueue {
  // Two connections: one for the Queue (and metadata reads), one for the
  // Worker. Sharing a connection with a Worker is unsafe per BullMQ docs
  // because the blocking BRPOP pins it.
  const queueConnection: Redis = new IORedis(opts.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
  const workerConnection: Redis = new IORedis(opts.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });

  const queue: Queue<FrameJobData, FrameReturn> = new Queue<
    FrameJobData,
    FrameReturn
  >(QUEUE_NAME, {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: opts.jobAttempts,
      backoff: { type: "exponential", delay: 2_000 },
      removeOnComplete: { age: TTL_SECONDS, count: 1000 },
      removeOnFail: { age: TTL_SECONDS, count: 1000 },
    },
  });

  let worker: BullWorker<FrameJobData, FrameReturn> | null = null;

  function batchKey(batchId: string): string {
    return `${BATCH_KEY_PREFIX}${batchId}`;
  }
  function jobIndexKey(jobId: string): string {
    return `${JOB_INDEX_PREFIX}${jobId}`;
  }

  async function isBatchCancelled(batchId: string): Promise<boolean> {
    const flag = await queueConnection.hget(batchKey(batchId), "cancelled");
    return flag === "1";
  }

  function makeFrameShareState(
    parent: ShareState,
    deviceId: string,
  ): ShareState {
    return { ...parent, d: [deviceId] };
  }

  function startWorkerIfNeeded(): void {
    if (worker) return;
    worker = new BullWorker<FrameJobData, FrameReturn>(
      QUEUE_NAME,
      async (bullJob: BullJob<FrameJobData, FrameReturn>) => {
        const data = bullJob.data;

        if (await isBatchCancelled(data.batchId)) {
          // Throw the cancel sentinel so BullMQ marks the job failed; we
          // translate it back to "cancelled" in the view below.
          throw new Error(CANCEL_SENTINEL);
        }

        const job: Job = {
          id: bullJob.id ?? randomUUID(),
          batchId: data.batchId,
          deviceId: data.deviceId,
          createdAt: data.createdAt,
          startedAt: new Date().toISOString(),
          status: "running",
          input: { shareState: data.shareState, format: data.format },
          attemptsMade: bullJob.attemptsMade + 1,
        };

        const outcome = await opts.runCapture(job);
        if (outcome.ok) {
          // Cancel may have arrived during the screenshot. Best-effort R2
          // cleanup; signed URLs already issued cannot be revoked.
          if (
            (await isBatchCancelled(data.batchId)) &&
            opts.deleteFromR2
          ) {
            opts.deleteFromR2(captureKey(job.id, job.deviceId)).catch(
              () => {},
            );
          }
          return { result: outcome.result };
        }
        // Surface the structured error via failedReason.
        throw new Error(
          JSON.stringify({
            code: outcome.error.code,
            message: outcome.error.message,
          }),
        );
      },
      {
        connection: workerConnection,
        concurrency: opts.concurrency,
      },
    );

    worker.on("error", (err) => {
      opts.logger?.warn?.(
        { err: err.message },
        "bullmq worker error",
      );
    });
  }

  function viewStatus(bullJob: BullJob<FrameJobData, FrameReturn>): {
    status: JobStatus;
    error: JobError | null;
    result: JobResult | null;
  } {
    if (bullJob.finishedOn !== undefined) {
      if (bullJob.failedReason) {
        if (bullJob.failedReason === `Error: ${CANCEL_SENTINEL}` || bullJob.failedReason.includes(CANCEL_SENTINEL)) {
          return { status: "cancelled", error: null, result: null };
        }
        const error = parseFailedReason(bullJob.failedReason);
        return { status: "failed", error, result: null };
      }
      const ret = bullJob.returnvalue;
      if (ret) {
        return { status: "succeeded", error: null, result: ret.result };
      }
      // Unexpected: completed without a return value.
      return {
        status: "failed",
        error: { code: "no_result", message: "Job completed with no return value." },
        result: null,
      };
    }
    if (bullJob.processedOn !== undefined) {
      return { status: "running", error: null, result: null };
    }
    return { status: "queued", error: null, result: null };
  }

  function parseFailedReason(raw: string): JobError {
    // Worker processor throws `new Error(JSON.stringify({code, message}))`.
    // BullMQ stores `error.message`. Try to parse JSON; otherwise wrap raw.
    try {
      const parsed = JSON.parse(raw) as { code?: unknown; message?: unknown };
      if (
        typeof parsed.code === "string" &&
        typeof parsed.message === "string"
      ) {
        return { code: parsed.code, message: parsed.message };
      }
    } catch {
      // fallthrough
    }
    return { code: "internal", message: raw };
  }

  async function buildBatchView(batchId: string): Promise<BatchView | null> {
    const meta = await queueConnection.hgetall(batchKey(batchId));
    if (!meta || Object.keys(meta).length === 0) return null;
    const createdAt = meta.createdAt ?? new Date().toISOString();
    const frameJobIds: string[] = meta.frameJobIds
      ? (JSON.parse(meta.frameJobIds) as string[])
      : [];

    const frames: FrameStatusView[] = [];
    let startedAt: string | null = null;
    let finishedAt: string | null = null;

    for (const jobId of frameJobIds) {
      const bullJob = await queue.getJob(jobId);
      if (!bullJob) continue;
      const view = viewStatus(bullJob);
      const startedAtStr =
        bullJob.processedOn !== undefined
          ? new Date(bullJob.processedOn).toISOString()
          : null;
      const finishedAtStr =
        bullJob.finishedOn !== undefined
          ? new Date(bullJob.finishedOn).toISOString()
          : null;
      if (startedAtStr && (!startedAt || startedAtStr < startedAt)) {
        startedAt = startedAtStr;
      }
      if (finishedAtStr && (!finishedAt || finishedAtStr > finishedAt)) {
        finishedAt = finishedAtStr;
      }
      frames.push({
        deviceId: bullJob.data.deviceId,
        jobId: bullJob.id ?? jobId,
        status: view.status,
        attemptsMade: bullJob.attemptsMade,
        startedAt: startedAtStr,
        finishedAt: finishedAtStr,
        result: view.result,
        error: view.error,
      });
    }

    const allTerminal = frames.every(
      (f) =>
        f.status === "succeeded" ||
        f.status === "failed" ||
        f.status === "cancelled",
    );

    return {
      id: batchId,
      status: aggregateBatchStatus(frames),
      createdAt,
      startedAt,
      finishedAt: allTerminal ? finishedAt : null,
      frames,
    };
  }

  async function resolveBatchId(id: string): Promise<string | null> {
    if (await queueConnection.exists(batchKey(id))) return id;
    const batchId = await queueConnection.get(jobIndexKey(id));
    return batchId ?? null;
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
      if (deviceIds.length > opts.maxBatchFrames) {
        return {
          ok: false,
          error: {
            code: "too_many_frames",
            message: `shareState.d contains ${deviceIds.length} frames; max is ${opts.maxBatchFrames}.`,
          },
        };
      }

      // Approximate capacity check using BullMQ counters. Redis-backed queue
      // admits more than the in-memory `concurrency + maxQueue` ceiling
      // because durability is the point — we still cap so a runaway client
      // doesn't pile up arbitrary work.
      const counts = await queue.getJobCounts(
        "waiting",
        "active",
        "delayed",
      );
      const used = (counts.waiting ?? 0) + (counts.active ?? 0) + (counts.delayed ?? 0);
      const totalSlots = opts.concurrency + opts.maxQueue;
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
      const frames: Array<{ deviceId: string; jobId: string }> = [];
      const frameJobIds: string[] = [];

      for (const deviceId of deviceIds) {
        const jobId = randomUUID();
        frameJobIds.push(jobId);
        frames.push({ deviceId, jobId });
        await queue.add(
          "capture",
          {
            batchId,
            deviceId,
            shareState: makeFrameShareState(input.shareState, deviceId),
            format: input.format,
            createdAt,
          },
          { jobId },
        );
        // Reverse index for legacy single-frame GET/DELETE lookups.
        await queueConnection.set(
          jobIndexKey(jobId),
          batchId,
          "EX",
          TTL_SECONDS,
        );
      }

      await queueConnection.hset(batchKey(batchId), {
        createdAt,
        frameCount: String(deviceIds.length),
        frameJobIds: JSON.stringify(frameJobIds),
        cancelled: "0",
      });
      await queueConnection.expire(batchKey(batchId), TTL_SECONDS);

      return { ok: true, batchId, frames };
    },

    async getBatch(batchId): Promise<BatchView | null> {
      return buildBatchView(batchId);
    },

    async getBatchByJobId(jobId): Promise<BatchView | null> {
      const batchId = await queueConnection.get(jobIndexKey(jobId));
      if (!batchId) return null;
      return buildBatchView(batchId);
    },

    async cancelBatchByAnyId(id): Promise<void> {
      const batchId = await resolveBatchId(id);
      if (!batchId) return;
      const meta = await queueConnection.hgetall(batchKey(batchId));
      if (!meta || meta.cancelled === "1") return;
      await queueConnection.hset(batchKey(batchId), { cancelled: "1" });

      const frameJobIds: string[] = meta.frameJobIds
        ? (JSON.parse(meta.frameJobIds) as string[])
        : [];
      for (const jobId of frameJobIds) {
        const bullJob = await queue.getJob(jobId);
        if (!bullJob) continue;
        const state = await bullJob.getState();
        if (state === "waiting" || state === "delayed") {
          // Remove queued jobs immediately so they never run.
          await bullJob.remove().catch(() => {});
        }
        if (state === "completed" && opts.deleteFromR2) {
          const ret = bullJob.returnvalue;
          if (ret?.result) {
            opts.deleteFromR2(captureKey(jobId, ret.result.deviceId)).catch(
              () => {},
            );
          }
        }
      }
    },

    stats(): CaptureQueueStats {
      // Redis-backed stats are point-in-time async; we surface an
      // approximation suitable for the /health endpoint without blocking
      // the request hot path.
      return {
        inFlight: 0,
        pending: 0,
        capacity: opts.concurrency + opts.maxQueue,
        jobCount: 0,
        backend: "redis",
      };
    },

    start() {
      startWorkerIfNeeded();
    },

    async drain(timeoutMs) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const counts = await queue.getJobCounts("waiting", "active");
        const live = (counts.waiting ?? 0) + (counts.active ?? 0);
        if (live === 0) return true;
        await new Promise((r) => setTimeout(r, 200));
      }
      return false;
    },

    async stop() {
      if (worker) {
        await worker.close().catch(() => {});
        worker = null;
      }
      await queue.close().catch(() => {});
      queueConnection.disconnect();
      workerConnection.disconnect();
    },
  };
}
