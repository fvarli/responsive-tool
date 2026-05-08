// Capture state machine. Phase 3C-2 lifts ownership to ToolShell via
// useCaptureOrchestrator. Every in-flight or terminal kind carries the
// owning batchId so the orchestrator can attribute snapshots back to the
// frame even after Stop / Retry-failed re-issues a fresh batch.

export type CaptureSucceededResult = {
  signedUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
};

export type CaptureState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "queued"; jobId: string; batchId: string }
  | { kind: "running"; jobId: string; batchId: string }
  | {
      kind: "succeeded";
      jobId: string;
      batchId: string;
      result: CaptureSucceededResult;
    }
  | {
      kind: "failed";
      code: string;
      message: string;
      jobId?: string;
      batchId?: string;
    }
  | { kind: "cancelled"; jobId?: string; batchId: string }
  | { kind: "still_running"; jobId: string; batchId: string };

export const initialCaptureState: CaptureState = { kind: "idle" };

export function isInFlight(state: CaptureState): boolean {
  return (
    state.kind === "submitting" ||
    state.kind === "queued" ||
    state.kind === "running" ||
    state.kind === "still_running"
  );
}
