// In-memory job store with a 1 hour TTL sweeper. Phase 3B is intentionally
// non-durable: worker restart loses all jobs. Frontend treats a 404 mid-poll
// as a terminal failure. Phase 3C migrates this to Redis + BullMQ.

import { randomUUID } from "node:crypto";

import type {
  CaptureFormat,
  Job,
  JobError,
  JobResult,
  JobStatus,
  ShareState,
} from "./types";

export const JOB_TTL_MS = 60 * 60 * 1000;
export const SWEEP_INTERVAL_MS = 60 * 1000;

const jobs = new Map<string, Job>();

export function createJob(input: {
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

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function transitionJob(
  id: string,
  patch: Partial<Pick<Job, "status" | "startedAt" | "finishedAt" | "results" | "error">>,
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

export function markRunning(id: string): Job | undefined {
  return transitionJob(id, {
    status: "running",
    startedAt: new Date().toISOString(),
  });
}

export function markSucceeded(id: string, results: JobResult[]): Job | undefined {
  return transitionJob(id, {
    status: "succeeded",
    finishedAt: new Date().toISOString(),
    results,
  });
}

export function markFailed(id: string, error: JobError): Job | undefined {
  return transitionJob(id, {
    status: "failed",
    finishedAt: new Date().toISOString(),
    error,
  });
}

export function markCancelled(id: string): Job | undefined {
  const current = jobs.get(id);
  if (!current) return undefined;
  if (current.status === "succeeded" || current.status === "failed") {
    return current;
  }
  return transitionJob(id, {
    status: "cancelled",
    finishedAt: new Date().toISOString(),
  });
}

export function deleteJob(id: string): boolean {
  return jobs.delete(id);
}

export function isTerminal(status: JobStatus): boolean {
  return (
    status === "succeeded" || status === "failed" || status === "cancelled"
  );
}

// Periodic sweep — run via setInterval in index.ts. Returns the count of
// jobs purged so the caller can log it.
export function sweepExpiredJobs(nowMs: number = Date.now()): number {
  let purged = 0;
  for (const [id, job] of jobs) {
    const createdAtMs = Date.parse(job.createdAt);
    if (Number.isFinite(createdAtMs) && nowMs - createdAtMs > JOB_TTL_MS) {
      jobs.delete(id);
      purged += 1;
    }
  }
  return purged;
}

// Test / shutdown helper.
export function clearJobs(): void {
  jobs.clear();
}

export function jobCount(): number {
  return jobs.size;
}
