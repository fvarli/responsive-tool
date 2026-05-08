// useCaptureOrchestrator — Phase 3C-2 frontend orchestration for the
// batch capture wire. Owns per-frame CaptureState, the active batch, and
// the post-terminal summary. Mounted once in ToolShell.
//
// Mutual exclusion: only one batch in-flight at a time. Per-frame Capture
// click submits a 1-frame batch through the same path as Capture-all.
//
// Budget-elapsed handling: at the 60 s polling budget the orchestrator
// flips non-terminal frames to still_running (a non-failed pill) and
// pauses polling. checkNow / cancelAll resume polling against the same
// batchId. The worker keeps running regardless.

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Device } from "@/lib/devices";
import {
  cancelCaptureBatch,
  createCaptureBatch,
  pollCaptureBatch,
  type AggregateStatus,
  type BatchFrameSnapshot,
  type BatchSnapshot,
} from "@/lib/captureClient";
import {
  initialCaptureState,
  isInFlight,
  type CaptureState,
} from "@/lib/captureState";
import { buildShareState } from "@/lib/shareState";

export type CaptureSummary = {
  batchId: string;
  total: number;
  succeededDeviceIds: readonly string[];
  failedDeviceIds: readonly string[];
  cancelledDeviceIds: readonly string[];
  aggregate: AggregateStatus;
  // Device records from the originating startBatch call, retained so
  // retryFailed can resubmit without re-resolving against allDevices.
  originalDevices: readonly Device[];
};

type ActiveBatch = {
  id: string;
  deviceIds: readonly string[];
  originalDevices: readonly Device[];
};

export type CaptureOrchestratorArgs = {
  url: string | null;
  zoomScalesByDeviceId: ReadonlyMap<string, number | null>;
};

export type CaptureOrchestrator = {
  statesByDeviceId: ReadonlyMap<string, CaptureState>;
  isAnyInFlight: boolean;
  activeBatchDeviceIds: readonly string[] | null;
  summary: CaptureSummary | null;
  canStart: boolean;
  startBatch: (devices: readonly Device[]) => void;
  cancelAll: () => void;
  retryFailed: () => void;
  checkNow: () => void;
  dismissDevice: (deviceId: string) => void;
  dismissSummary: () => void;
};

export function useCaptureOrchestrator(
  args: CaptureOrchestratorArgs,
): CaptureOrchestrator {
  const { url, zoomScalesByDeviceId } = args;

  const [statesByDeviceId, setStatesByDeviceId] = useState<
    ReadonlyMap<string, CaptureState>
  >(() => new Map());
  const [activeBatch, setActiveBatch] = useState<ActiveBatch | null>(null);
  const [summary, setSummary] = useState<CaptureSummary | null>(null);

  // Refs for use inside async closures. All ref writes happen inside
  // useEffect to satisfy react-hooks/refs (no ref mutation during render).
  const abortRef = useRef<AbortController | null>(null);
  const argsRef = useRef<CaptureOrchestratorArgs>({ url, zoomScalesByDeviceId });
  const activeBatchRef = useRef<ActiveBatch | null>(activeBatch);
  const isAnyInFlightRef = useRef(false);

  const isAnyInFlight = useMemo(() => {
    for (const state of statesByDeviceId.values()) {
      if (isInFlight(state)) return true;
    }
    return false;
  }, [statesByDeviceId]);

  useEffect(() => {
    argsRef.current = { url, zoomScalesByDeviceId };
  }, [url, zoomScalesByDeviceId]);

  useEffect(() => {
    activeBatchRef.current = activeBatch;
  }, [activeBatch]);

  useEffect(() => {
    isAnyInFlightRef.current = isAnyInFlight;
  }, [isAnyInFlight]);

  // Cleanup any in-flight poll on unmount. We do NOT fire DELETE — a
  // user navigating away should not silently cancel work the worker is
  // already doing on their behalf.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const applySnapshotToStates = useCallback(
    (snap: BatchSnapshot, mode: "running" | "still_running"): void => {
      setStatesByDeviceId((prev) => {
        const next = new Map(prev);
        for (const frame of snap.frames) {
          next.set(
            frame.deviceId,
            frameSnapshotToState(frame, snap.batchId, mode),
          );
        }
        return next;
      });
    },
    [],
  );

  const buildSummaryFromSnapshot = useCallback(
    (snap: BatchSnapshot, originalDevices: readonly Device[]): CaptureSummary => {
      const succeeded: string[] = [];
      const failed: string[] = [];
      const cancelled: string[] = [];
      for (const frame of snap.frames) {
        if (frame.status === "succeeded") succeeded.push(frame.deviceId);
        else if (frame.status === "failed") failed.push(frame.deviceId);
        else if (frame.status === "cancelled") cancelled.push(frame.deviceId);
      }
      return {
        batchId: snap.batchId,
        total: snap.frames.length,
        succeededDeviceIds: succeeded,
        failedDeviceIds: failed,
        cancelledDeviceIds: cancelled,
        aggregate: snap.status,
        originalDevices,
      };
    },
    [],
  );

  const runPoll = useCallback(
    async (batchId: string): Promise<void> => {
      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;

      const result = await pollCaptureBatch(batchId, controller.signal, {
        onSnapshot: (snap) => {
          applySnapshotToStates(snap, "running");
        },
      });

      if (
        controller.signal.aborted &&
        !result.ok &&
        result.kind === "failed" &&
        result.code === "aborted"
      ) {
        return;
      }

      if (result.ok && result.kind === "terminal") {
        applySnapshotToStates(result.snapshot, "running");
        const batch = activeBatchRef.current;
        const originalDevices = batch?.id === batchId ? batch.originalDevices : [];
        setSummary(buildSummaryFromSnapshot(result.snapshot, originalDevices));
        setActiveBatch(null);
        return;
      }
      if (result.ok && result.kind === "budget_elapsed") {
        applySnapshotToStates(result.snapshot, "still_running");
        return;
      }
      // Genuine poll error.
      const batch = activeBatchRef.current;
      if (batch && batch.id === batchId) {
        setStatesByDeviceId((prev) => {
          const next = new Map(prev);
          for (const id of batch.deviceIds) {
            const cur = next.get(id);
            if (!cur || isInFlight(cur)) {
              next.set(id, {
                kind: "failed",
                code: result.code,
                message: result.message,
                batchId,
              });
            }
          }
          return next;
        });
        setActiveBatch(null);
      }
    },
    [applySnapshotToStates, buildSummaryFromSnapshot],
  );

  const startBatch = useCallback(
    (devices: readonly Device[]): void => {
      if (devices.length === 0) return;
      if (isAnyInFlightRef.current) return;
      const captureUrl = argsRef.current.url;
      if (!captureUrl) return;

      const deviceIds = devices.map((d) => d.id);

      setStatesByDeviceId((prev) => {
        const next = new Map(prev);
        for (const id of deviceIds) {
          next.set(id, { kind: "submitting" });
        }
        return next;
      });
      setSummary(null);

      const customs = devices.filter((d) => d.source === "custom");
      const zoomMap = new Map<string, number | null>();
      for (const id of deviceIds) {
        const z = argsRef.current.zoomScalesByDeviceId.get(id);
        if (z !== undefined && z !== null) zoomMap.set(id, z);
      }
      const shareState = buildShareState({
        url: captureUrl,
        activeDeviceIds: new Set(deviceIds),
        customDevices: customs,
        zoomScalesByDeviceId: zoomMap,
      });

      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;

      void (async () => {
        const created = await createCaptureBatch(shareState, controller.signal);
        if (controller.signal.aborted) return;

        if (!created.ok) {
          setStatesByDeviceId((prev) => {
            const next = new Map(prev);
            for (const id of deviceIds) {
              next.set(id, {
                kind: "failed",
                code: created.code,
                message: created.message,
              });
            }
            return next;
          });
          return;
        }

        const batch: ActiveBatch = {
          id: created.batchId,
          deviceIds: created.frames.map((f) => f.deviceId),
          originalDevices: devices,
        };
        setActiveBatch(batch);

        setStatesByDeviceId((prev) => {
          const next = new Map(prev);
          for (const f of created.frames) {
            next.set(f.deviceId, {
              kind: "queued",
              jobId: f.jobId,
              batchId: created.batchId,
            });
          }
          return next;
        });

        await runPoll(created.batchId);
      })();
    },
    [runPoll],
  );

  const cancelAll = useCallback((): void => {
    const batch = activeBatchRef.current;
    if (!batch) return;
    const batchId = batch.id;

    setStatesByDeviceId((prev) => {
      const next = new Map(prev);
      for (const id of batch.deviceIds) {
        const cur = next.get(id);
        if (!cur) continue;
        if (cur.kind === "queued" || cur.kind === "submitting") {
          next.set(id, { kind: "cancelled", batchId });
        } else if (cur.kind === "still_running") {
          next.set(id, { kind: "cancelled", jobId: cur.jobId, batchId });
        }
      }
      return next;
    });

    void cancelCaptureBatch(batchId);

    void runPoll(batchId);
  }, [runPoll]);

  const retryFailed = useCallback((): void => {
    if (isAnyInFlightRef.current) return;
    if (!summary || summary.failedDeviceIds.length === 0) return;
    const failedSet = new Set(summary.failedDeviceIds);
    const retryDevices = summary.originalDevices.filter((d) =>
      failedSet.has(d.id),
    );
    if (retryDevices.length === 0) return;
    startBatch(retryDevices);
  }, [summary, startBatch]);

  const checkNow = useCallback((): void => {
    const batch = activeBatchRef.current;
    if (!batch) return;
    void runPoll(batch.id);
  }, [runPoll]);

  const dismissDevice = useCallback((deviceId: string): void => {
    setStatesByDeviceId((prev) => {
      if (!prev.has(deviceId)) return prev;
      const cur = prev.get(deviceId);
      if (cur && isInFlight(cur)) return prev;
      const next = new Map(prev);
      next.delete(deviceId);
      return next;
    });
  }, []);

  const dismissSummary = useCallback((): void => {
    setSummary(null);
  }, []);

  const canStart = url !== null && !isAnyInFlight;

  return {
    statesByDeviceId,
    isAnyInFlight,
    activeBatchDeviceIds: activeBatch ? activeBatch.deviceIds : null,
    summary,
    canStart,
    startBatch,
    cancelAll,
    retryFailed,
    checkNow,
    dismissDevice,
    dismissSummary,
  };
}

function frameSnapshotToState(
  frame: BatchFrameSnapshot,
  batchId: string,
  mode: "running" | "still_running",
): CaptureState {
  switch (frame.status) {
    case "queued":
      return mode === "still_running"
        ? { kind: "still_running", jobId: frame.jobId, batchId }
        : { kind: "queued", jobId: frame.jobId, batchId };
    case "running":
      return mode === "still_running"
        ? { kind: "still_running", jobId: frame.jobId, batchId }
        : { kind: "running", jobId: frame.jobId, batchId };
    case "succeeded":
      if (!frame.result) {
        return {
          kind: "failed",
          code: "no_result",
          message: "Capture succeeded but the worker returned no result.",
          jobId: frame.jobId,
          batchId,
        };
      }
      return {
        kind: "succeeded",
        jobId: frame.jobId,
        batchId,
        result: frame.result,
      };
    case "failed":
      return {
        kind: "failed",
        code: frame.error?.code ?? "failed",
        message: frame.error?.message ?? "Capture failed.",
        jobId: frame.jobId,
        batchId,
      };
    case "cancelled":
      return { kind: "cancelled", jobId: frame.jobId, batchId };
  }
}

export { initialCaptureState };
