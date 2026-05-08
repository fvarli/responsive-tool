"use client";

import { Icon } from "@/components/ui/Icon";
import type { CaptureSummary } from "@/lib/captureOrchestrator";

type CaptureAllButtonProps = {
  canStart: boolean;
  isAnyInFlight: boolean;
  hasActiveBatch: boolean;
  summary: CaptureSummary | null;
  activeDeviceCount: number;
  hasUrl: boolean;
  onStart: () => void;
  onCancel: () => void;
  onRetryFailed: () => void;
  onDismissSummary: () => void;
};

export function CaptureAllButton({
  canStart,
  isAnyInFlight,
  hasActiveBatch,
  summary,
  activeDeviceCount,
  hasUrl,
  onStart,
  onCancel,
  onRetryFailed,
  onDismissSummary,
}: CaptureAllButtonProps) {
  // Active batch in-flight → Stop button.
  if (hasActiveBatch) {
    return (
      <button
        type="button"
        onClick={onCancel}
        aria-label="Stop the active capture batch"
        title="Stop capture"
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 text-xs font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-100"
      >
        <Icon name="stop" size={12} />
        Stop
      </button>
    );
  }

  // Per-frame capture in-flight (mutual exclusion). No active batch but
  // some frame is still mid-capture → disabled Capture-all.
  if (isAnyInFlight) {
    return (
      <button
        type="button"
        disabled
        aria-label="Capture all (disabled)"
        title="Capture in progress on a frame"
        className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-md border border-neutral-300 px-3 text-xs font-medium text-neutral-400"
      >
        <Icon name="camera" size={12} />
        Capture all
      </button>
    );
  }

  // Terminal summary present → render aggregate pill + optional Retry
  // failed CTA + dismiss ✕.
  if (summary) {
    const succeeded = summary.succeededDeviceIds.length;
    const total = summary.total;
    const hasFailures = summary.failedDeviceIds.length > 0;
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          className="inline-flex h-8 items-center rounded-md bg-neutral-100 px-3 text-xs font-medium text-neutral-700"
          title={summaryTooltip(summary)}
        >
          Captured {succeeded} of {total}
        </span>
        {hasFailures && (
          <button
            type="button"
            onClick={onRetryFailed}
            disabled={!hasUrl}
            aria-label={`Retry ${summary.failedDeviceIds.length} failed capture${summary.failedDeviceIds.length === 1 ? "" : "s"}`}
            title="Retry failed captures"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="reload" size={12} />
            Retry failed
          </button>
        )}
        <button
          type="button"
          onClick={onDismissSummary}
          aria-label="Dismiss capture summary"
          title="Dismiss"
          className="inline-flex h-8 w-8 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900"
        >
          <Icon name="x" size={12} />
        </button>
      </span>
    );
  }

  // Idle.
  const disabled = !canStart || activeDeviceCount === 0;
  const title = !hasUrl
    ? "Paste a URL above to enable capture"
    : activeDeviceCount === 0
      ? "Activate at least one device"
      : `Capture ${activeDeviceCount} device${activeDeviceCount === 1 ? "" : "s"}`;

  return (
    <button
      type="button"
      onClick={onStart}
      disabled={disabled}
      aria-label={title}
      title={title}
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Icon name="camera" size={12} />
      Capture all
    </button>
  );
}

function summaryTooltip(summary: CaptureSummary): string {
  const parts: string[] = [];
  if (summary.succeededDeviceIds.length > 0) {
    parts.push(`${summary.succeededDeviceIds.length} succeeded`);
  }
  if (summary.failedDeviceIds.length > 0) {
    parts.push(`${summary.failedDeviceIds.length} failed`);
  }
  if (summary.cancelledDeviceIds.length > 0) {
    parts.push(`${summary.cancelledDeviceIds.length} cancelled`);
  }
  return parts.join(" · ") || `${summary.total} captured`;
}
