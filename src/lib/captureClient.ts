// Browser-side HTTP client for the capture API gateway.
//
// Phase 3C-2: this file is unified on the batch wire from Phase 3C-1.
// Even a per-frame Capture click goes through createCaptureBatch with a
// 1-frame shareState.d, and polling is always against the parent batchId.
// The gateway's legacy single-frame compat aliases stay for external
// callers but are no longer exercised by our own UI.
//
// Polling is adaptive: 1 s for the first 10 s, then 2 s, hard 60 s budget.
// At budget elapse, returns a `budget_elapsed` snapshot so the orchestrator
// can map non-terminal frames into the still_running state without losing
// the worker's eventual result. The orchestrator may resume polling by
// calling pollCaptureBatch again with the same batchId.

import {
  CAPTURE_FAST_WINDOW_MS,
  CAPTURE_POLL_BUDGET_MS,
  CAPTURE_POLL_FAST_MS,
  CAPTURE_POLL_SLOW_MS,
} from "@/lib/constants";
import type { ShareState } from "@/lib/shareState";
import type { CaptureSucceededResult } from "@/lib/captureState";

export type FramePerStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type AggregateStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "succeeded_with_failures";

export type BatchFrameSnapshot = {
  deviceId: string;
  jobId: string;
  status: FramePerStatus;
  result: CaptureSucceededResult | null;
  error: { code: string; message: string } | null;
};

export type BatchSnapshot = {
  batchId: string;
  status: AggregateStatus;
  frames: BatchFrameSnapshot[];
};

export type CreateBatchSuccess = {
  ok: true;
  batchId: string;
  frames: Array<{ deviceId: string; jobId: string }>;
};
export type CreateBatchFailure = {
  ok: false;
  status: number;
  code: string;
  message: string;
};
export type CreateBatchResult = CreateBatchSuccess | CreateBatchFailure;

export type BatchPollHandlers = {
  onSnapshot: (snap: BatchSnapshot) => void;
};

export type BatchPollResult =
  | { ok: true; kind: "terminal"; snapshot: BatchSnapshot }
  | { ok: true; kind: "budget_elapsed"; snapshot: BatchSnapshot }
  | { ok: false; kind: "failed"; code: string; message: string };

const TERMINAL_AGGREGATE = new Set<AggregateStatus>([
  "succeeded",
  "failed",
  "cancelled",
  "succeeded_with_failures",
]);

export async function createCaptureBatch(
  shareState: ShareState,
  signal: AbortSignal,
): Promise<CreateBatchResult> {
  let response: Response;
  try {
    response = await fetch("/api/v1/captures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shareState, format: "individual" }),
      signal,
    });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: "network_error",
      message: err instanceof Error ? err.message : "Network error.",
    };
  }
  const json = (await safeJson(response)) as
    | {
        batchId?: unknown;
        frames?: unknown;
        error?: { code?: unknown; message?: unknown };
      }
    | null;
  if (response.status === 202 && json && typeof json.batchId === "string") {
    const frames = parseCreateFrames(json.frames);
    if (frames.length > 0) {
      return { ok: true, batchId: json.batchId, frames };
    }
  }
  const code =
    json && typeof json.error?.code === "string"
      ? json.error.code
      : "request_failed";
  const message =
    json && typeof json.error?.message === "string"
      ? json.error.message
      : `Request failed with status ${response.status}.`;
  return { ok: false, status: response.status, code, message };
}

export async function pollCaptureBatch(
  batchId: string,
  signal: AbortSignal,
  handlers: BatchPollHandlers,
): Promise<BatchPollResult> {
  const startedAt = Date.now();
  let lastSnapshot: BatchSnapshot | null = null;

  while (true) {
    if (signal.aborted) {
      return {
        ok: false,
        kind: "failed",
        code: "aborted",
        message: "Cancelled.",
      };
    }
    const elapsed = Date.now() - startedAt;
    if (elapsed > CAPTURE_POLL_BUDGET_MS) {
      if (lastSnapshot) {
        return { ok: true, kind: "budget_elapsed", snapshot: lastSnapshot };
      }
      return { ok: false, kind: "failed", code: "timeout", message: "Capture polling timed out." };
    }

    let response: Response;
    try {
      response = await fetch(`/api/v1/captures/${encodeURIComponent(batchId)}`, {
        signal,
      });
    } catch (err) {
      return {
        ok: false,
        kind: "failed",
        code: "network_error",
        message: err instanceof Error ? err.message : "Network error.",
      };
    }

    if (response.status === 404) {
      return {
        ok: false,
        kind: "failed",
        code: "job_lost",
        message: "Capture batch is no longer available.",
      };
    }
    if (response.status !== 200) {
      const json = (await safeJson(response)) as
        | { error?: { code?: unknown; message?: unknown } }
        | null;
      const code =
        json && typeof json.error?.code === "string"
          ? json.error.code
          : "poll_failed";
      const message =
        json && typeof json.error?.message === "string"
          ? json.error.message
          : `Status ${response.status}.`;
      return { ok: false, kind: "failed", code, message };
    }

    const snapshot = parseBatchSnapshot(await safeJson(response), batchId);
    if (!snapshot) {
      return {
        ok: false,
        kind: "failed",
        code: "bad_response",
        message: "Worker returned an unexpected payload.",
      };
    }
    lastSnapshot = snapshot;
    handlers.onSnapshot(snapshot);

    if (TERMINAL_AGGREGATE.has(snapshot.status)) {
      return { ok: true, kind: "terminal", snapshot };
    }

    const wait =
      elapsed < CAPTURE_FAST_WINDOW_MS
        ? CAPTURE_POLL_FAST_MS
        : CAPTURE_POLL_SLOW_MS;
    await sleep(wait, signal);
  }
}

export async function cancelCaptureBatch(batchId: string): Promise<void> {
  try {
    await fetch(`/api/v1/captures/${encodeURIComponent(batchId)}`, {
      method: "DELETE",
    });
  } catch {
    // Best-effort. The gateway itself returns 204 unconditionally.
  }
}

function parseCreateFrames(
  raw: unknown,
): Array<{ deviceId: string; jobId: string }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ deviceId: string; jobId: string }> = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as { deviceId?: unknown; jobId?: unknown };
    if (typeof e.deviceId !== "string" || typeof e.jobId !== "string") continue;
    out.push({ deviceId: e.deviceId, jobId: e.jobId });
  }
  return out;
}

function parseBatchSnapshot(
  raw: unknown,
  fallbackBatchId: string,
): BatchSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as {
    batchId?: unknown;
    id?: unknown;
    status?: unknown;
    frames?: unknown;
  };
  const batchId =
    typeof r.batchId === "string"
      ? r.batchId
      : typeof r.id === "string"
        ? r.id
        : fallbackBatchId;
  const status = parseAggregateStatus(r.status);
  if (!status) return null;
  const frames = parseFrameSnapshots(r.frames);
  if (frames.length === 0) return null;
  return { batchId, status, frames };
}

function parseAggregateStatus(raw: unknown): AggregateStatus | null {
  if (raw === "queued") return "queued";
  if (raw === "running") return "running";
  if (raw === "succeeded") return "succeeded";
  if (raw === "failed") return "failed";
  if (raw === "cancelled") return "cancelled";
  if (raw === "succeeded_with_failures") return "succeeded_with_failures";
  return null;
}

function parsePerStatus(raw: unknown): FramePerStatus | null {
  if (raw === "queued") return "queued";
  if (raw === "running") return "running";
  if (raw === "succeeded") return "succeeded";
  if (raw === "failed") return "failed";
  if (raw === "cancelled") return "cancelled";
  return null;
}

function parseFrameSnapshots(raw: unknown): BatchFrameSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: BatchFrameSnapshot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as {
      deviceId?: unknown;
      jobId?: unknown;
      status?: unknown;
      result?: unknown;
      error?: unknown;
    };
    if (typeof e.deviceId !== "string" || typeof e.jobId !== "string") continue;
    const status = parsePerStatus(e.status);
    if (!status) continue;
    out.push({
      deviceId: e.deviceId,
      jobId: e.jobId,
      status,
      result: parseFrameResult(e.result),
      error: parseFrameError(e.error),
    });
  }
  return out;
}

function parseFrameResult(raw: unknown): CaptureSucceededResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as {
    signedUrl?: unknown;
    width?: unknown;
    height?: unknown;
    sizeBytes?: unknown;
  };
  if (
    typeof r.signedUrl !== "string" ||
    typeof r.width !== "number" ||
    typeof r.height !== "number" ||
    typeof r.sizeBytes !== "number"
  ) {
    return null;
  }
  return {
    signedUrl: r.signedUrl,
    width: r.width,
    height: r.height,
    sizeBytes: r.sizeBytes,
  };
}

function parseFrameError(
  raw: unknown,
): { code: string; message: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { code?: unknown; message?: unknown };
  if (typeof r.code !== "string" || typeof r.message !== "string") return null;
  return { code: r.code, message: r.message };
}

async function safeJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
