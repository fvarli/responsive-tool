// Browser-side HTTP client for the capture API gateway. Adaptive polling:
// 1 s for the first 10 s, then 2 s, hard 60 s budget. Aborts via the
// caller's AbortSignal. Errors are returned as discriminated results, not
// thrown — the caller drives a state machine.

import {
  CAPTURE_FAST_WINDOW_MS,
  CAPTURE_POLL_BUDGET_MS,
  CAPTURE_POLL_FAST_MS,
  CAPTURE_POLL_SLOW_MS,
} from "@/lib/constants";
import type { ShareState } from "@/lib/shareState";
import type { CaptureSucceededResult } from "@/lib/captureState";

export type CreateCaptureSuccess = { ok: true; jobId: string };
export type CreateCaptureFailure = {
  ok: false;
  status: number;
  code: string;
  message: string;
};
export type CreateCaptureResult = CreateCaptureSuccess | CreateCaptureFailure;

export type WorkerJobResponse = {
  id: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  results: Array<{
    deviceId: string;
    width: number;
    height: number;
    signedUrl: string;
    sizeBytes: number;
  }> | null;
  error: { code: string; message: string } | null;
};

export type PollResult =
  | {
      ok: true;
      kind: "succeeded";
      result: CaptureSucceededResult;
    }
  | { ok: true; kind: "running" | "queued" }
  | { ok: false; kind: "failed"; code: string; message: string }
  | { ok: false; kind: "timeout" };

export async function createCapture(
  shareState: ShareState,
  signal: AbortSignal,
): Promise<CreateCaptureResult> {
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
    | { jobId?: unknown; error?: { code?: unknown; message?: unknown } }
    | null;
  if (response.status === 202 && json && typeof json.jobId === "string") {
    return { ok: true, jobId: json.jobId };
  }
  const code = json && typeof json.error?.code === "string" ? json.error.code : "request_failed";
  const message =
    json && typeof json.error?.message === "string"
      ? json.error.message
      : `Request failed with status ${response.status}.`;
  return { ok: false, status: response.status, code, message };
}

export type PollHandlers = {
  onStatus: (status: "queued" | "running") => void;
};

export async function pollCapture(
  jobId: string,
  signal: AbortSignal,
  handlers: PollHandlers,
): Promise<PollResult> {
  const startedAt = Date.now();
  while (true) {
    if (signal.aborted) {
      return { ok: false, kind: "failed", code: "aborted", message: "Cancelled." };
    }
    const elapsed = Date.now() - startedAt;
    if (elapsed > CAPTURE_POLL_BUDGET_MS) {
      return { ok: false, kind: "timeout" };
    }

    let response: Response;
    try {
      response = await fetch(`/api/v1/captures/${encodeURIComponent(jobId)}`, {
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
        message: "Capture job is no longer available.",
      };
    }
    if (response.status !== 200) {
      const json = (await safeJson(response)) as
        | { error?: { code?: unknown; message?: unknown } }
        | null;
      const code = json && typeof json.error?.code === "string" ? json.error.code : "poll_failed";
      const message =
        json && typeof json.error?.message === "string"
          ? json.error.message
          : `Status ${response.status}.`;
      return { ok: false, kind: "failed", code, message };
    }

    const job = (await safeJson(response)) as WorkerJobResponse | null;
    if (!job || typeof job.status !== "string") {
      return {
        ok: false,
        kind: "failed",
        code: "bad_response",
        message: "Worker returned an unexpected payload.",
      };
    }

    if (job.status === "succeeded") {
      const first = job.results && job.results.length > 0 ? job.results[0] : null;
      if (!first) {
        return {
          ok: false,
          kind: "failed",
          code: "no_result",
          message: "Job succeeded with no result.",
        };
      }
      return {
        ok: true,
        kind: "succeeded",
        result: {
          signedUrl: first.signedUrl,
          width: first.width,
          height: first.height,
          sizeBytes: first.sizeBytes,
        },
      };
    }
    if (job.status === "failed" || job.status === "cancelled") {
      const e = job.error;
      return {
        ok: false,
        kind: "failed",
        code: e?.code ?? job.status,
        message: e?.message ?? `Job ${job.status}.`,
      };
    }
    handlers.onStatus(job.status);

    const wait =
      elapsed < CAPTURE_FAST_WINDOW_MS
        ? CAPTURE_POLL_FAST_MS
        : CAPTURE_POLL_SLOW_MS;
    await sleep(wait, signal);
  }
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
