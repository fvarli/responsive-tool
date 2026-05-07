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

export type Job = {
  id: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  status: JobStatus;
  input: {
    shareState: ShareState;
    format: CaptureFormat;
  };
  results?: JobResult[];
  error?: JobError;
};

// Result type used at every trust boundary (request body parsing, env, etc.)
// Replaces ad-hoc `throw` for control flow.
export type Result<T, E> =
  | { ok: true; value: T }
  | { ok: false; error: E };
