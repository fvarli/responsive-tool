// In-memory CaptureQueue implementation. Behaviour is identical to Phase
// 3B's `queue.ts` + `jobs.ts`: a bounded-concurrency FIFO over a `Map`-based
// job store with a 1 hour TTL sweeper. Process restart loses jobs and the
// rate-limit windows; that is the documented PoC limitation Phase 3C-1
// commit 2 closes for prod by adding a Redis-backed sibling behind the same
// interface.

import { randomUUID } from "node:crypto";

import type {
  CaptureQueue,
  CaptureQueueStats,
  CreateCaptureQueueOptions,
  EnqueueResult,
} from "./captureQueue";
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

type Pending = {
  task: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

export function createInMemoryCaptureQueue(
  options: CreateCaptureQueueOptions,
): CaptureQueue {
  const jobs = new Map<string, Job>();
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
      inFlight >= options.concurrency &&
      pending.length >= options.maxQueue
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

  function createJob(input: {
    shareState: ShareState;
    format: CaptureFormat;
  }): Job {
    const job: Job = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      status: "queued",
      input,
    };
    jobs.set(job.id, job);
    return job;
  }

  function transition(
    id: string,
    patch: Partial<
      Pick<Job, "status" | "startedAt" | "finishedAt" | "results" | "error">
    >,
  ): Job | undefined {
    const current = jobs.get(id);
    if (!current) return undefined;
    const next: Job = { ...current };
    if (patch.status !== undefined) next.status = patch.status;
    if (patch.startedAt !== undefined) next.startedAt = patch.startedAt;
    if (patch.finishedAt !== undefined) next.finishedAt = patch.finishedAt;
    if (patch.results !== undefined) next.results = patch.results;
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

  function markSucceeded(id: string, results: JobResult[]): void {
    transition(id, {
      status: "succeeded",
      finishedAt: new Date().toISOString(),
      results,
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

  function sweep(now: number = Date.now()): number {
    let purged = 0;
    for (const [id, job] of jobs) {
      const createdAtMs = Date.parse(job.createdAt);
      if (Number.isFinite(createdAtMs) && now - createdAtMs > JOB_TTL_MS) {
        jobs.delete(id);
        purged += 1;
      }
    }
    return purged;
  }

  return {
    enqueueCapture(input): EnqueueResult {
      const job = createJob(input);
      const enqueue = rawEnqueue(async () => {
        markRunning(job.id);
        const outcome = await options.runCapture(job);
        if (outcome.ok) {
          markSucceeded(job.id, [outcome.result]);
        } else {
          markFailed(job.id, outcome.error);
        }
      });
      if (!enqueue.ok) {
        markFailed(job.id, {
          code: "queue_full",
          message: "Worker queue is at capacity.",
        });
        return {
          ok: false,
          error: {
            code: "queue_full",
            message: "Worker queue is at capacity. Try again shortly.",
          },
        };
      }
      // Detach the run promise; outcomes are captured into the job record.
      enqueue.result.catch(() => {});
      return { ok: true, job };
    },

    getJob(id) {
      return jobs.get(id);
    },

    cancel(id) {
      markCancelled(id);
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
          options.logger?.info({ purged }, "swept expired jobs");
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
