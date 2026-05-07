// Capture state machine. Phase 3B owns this state per-frame inside
// DeviceFrame, but the type lives in its own module so Phase 3C can lift
// state up to ToolShell ("Capture all active") without rewriting the shape.

export type CaptureSucceededResult = {
  signedUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
};

export type CaptureState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "queued"; jobId: string }
  | { kind: "running"; jobId: string }
  | { kind: "succeeded"; jobId: string; result: CaptureSucceededResult }
  | { kind: "failed"; code: string; message: string };

export const initialCaptureState: CaptureState = { kind: "idle" };

export function isInFlight(state: CaptureState): boolean {
  return (
    state.kind === "submitting" ||
    state.kind === "queued" ||
    state.kind === "running"
  );
}
