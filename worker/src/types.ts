// Mirror of the Phase 2D ShareState shape. The worker accepts ShareState as
// the capture input — same schema the Next.js frontend serialises into the
// `?s=` URL parameter. See ../../shared/urlValidation.core.ts for the
// shared validation core; the share-state validator narrows `unknown` to
// these types in shareStateValidator.ts.

export type DeviceCategory = "mobile" | "tablet" | "desktop";

export type GuestDeviceTuple = [
  /* id */ string,
  /* name */ string,
  /* width */ number,
  /* height */ number,
  /* category */ DeviceCategory,
];

export type ShareState = {
  v: 1;
  u?: string;
  d?: string[];
  c?: GuestDeviceTuple[];
  z?: Record<string, number>;
};

export type CaptureFormat = "individual";

export type JobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type JobResult = {
  deviceId: string;
  width: number;
  height: number;
  signedUrl: string;
  sizeBytes: number;
};

export type JobError = {
  code: string;
  message: string;
};

// Phase 3C-1: every job belongs to a batch (a single-frame request enqueues
// a 1-frame batch). batchId + deviceId are explicit on the record so the
// frame iterator and the cancel path can act per-frame without re-reading
// the shareState.
export type Job = {
  id: string;
  batchId: string;
  deviceId: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  status: JobStatus;
  input: {
    // Per-frame shareState — `d` is always [deviceId]; `u`, `c`, `z` come
    // from the original parent request.
    shareState: ShareState;
    format: CaptureFormat;
  };
  attemptsMade?: number;
  result?: JobResult;
  // For runtime parity with the legacy single-frame `results: JobResult[]`
  // shape, the gateway compat path materialises `[result]` from `result`.
  error?: JobError;
};

// Result type used at every trust boundary (request body parsing, env, etc.)
// Replaces ad-hoc `throw` for control flow.
export type Result<T, E> =
  | { ok: true; value: T }
  | { ok: false; error: E };
