"use client";

import { useEffect, useRef, useState } from "react";
import type { Device } from "@/lib/devices";
import {
  LOAD_TIMEOUT_MS,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
} from "@/lib/constants";
import { Icon } from "@/components/ui/Icon";
import { ZoomControls } from "./ZoomControls";
import { buildShareState } from "@/lib/shareState";
import {
  createCapture,
  pollCapture,
  type WorkerJobResponse,
} from "@/lib/captureClient";
import {
  initialCaptureState,
  isInFlight,
  type CaptureState,
} from "@/lib/captureState";

type DeviceFrameProps = {
  device: Device;
  url: string;
  reloadNonce: number;
  availableWidth: number;
  initialUserZoom?: number | null;
  onZoomChange?: (deviceId: string, scale: number | null) => void;
};

type FrameState = "loading" | "loaded" | "error";

const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups";

const CAPTURE_ENABLED = process.env.NEXT_PUBLIC_CAPTURE_ENABLED === "true";

function clampZoom(n: number): number {
  if (Number.isNaN(n)) return ZOOM_MIN;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(n * 100) / 100));
}

export function DeviceFrame({
  device,
  url,
  reloadNonce,
  availableWidth,
  initialUserZoom,
  onZoomChange,
}: DeviceFrameProps) {
  const [localNonce, setLocalNonce] = useState(0);
  const [state, setState] = useState<FrameState>("loading");
  const [userZoom, setUserZoom] = useState<number | null>(
    initialUserZoom !== undefined ? initialUserZoom : null,
  );
  const [captureState, setCaptureState] = useState<CaptureState>(
    initialCaptureState,
  );
  const captureAbortRef = useRef<AbortController | null>(null);

  const frameKey = `${reloadNonce}:${localNonce}:${url}`;

  const [prevFrameKey, setPrevFrameKey] = useState(frameKey);
  if (prevFrameKey !== frameKey) {
    setPrevFrameKey(frameKey);
    setState("loading");
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setState((prev) => (prev === "loading" ? "error" : prev));
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timeoutId);
  }, [frameKey]);

  // Cancel any in-flight capture if the component unmounts.
  useEffect(() => {
    return () => {
      captureAbortRef.current?.abort();
    };
  }, []);

  const onLoad = () => setState("loaded");
  const onError = () => setState("error");
  const retry = () => setLocalNonce((n) => n + 1);

  const autoScale =
    availableWidth > 0 ? Math.min(1, availableWidth / device.width) : 1;
  const effectiveScale = userZoom ?? autoScale;
  const isManual = userZoom !== null;
  const isScaledDown = effectiveScale < 1;

  const scaledWidth = Math.max(1, Math.round(device.width * effectiveScale));
  const scaledHeight = Math.max(1, Math.round(device.height * effectiveScale));

  const updateZoom = (next: number | null) => {
    setUserZoom(next);
    onZoomChange?.(device.id, next);
  };

  const zoomIn = () => updateZoom(clampZoom((userZoom ?? autoScale) + ZOOM_STEP));
  const zoomOut = () =>
    updateZoom(clampZoom((userZoom ?? autoScale) - ZOOM_STEP));
  const setZoom = (n: number) => updateZoom(clampZoom(n));
  const resetZoom = () => updateZoom(null);

  const handleArticleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === "=" || e.key === "+") {
      e.preventDefault();
      zoomIn();
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      zoomOut();
    } else if (e.key === "0") {
      e.preventDefault();
      resetZoom();
    }
  };

  const startCapture = async () => {
    captureAbortRef.current?.abort();
    const abort = new AbortController();
    captureAbortRef.current = abort;

    setCaptureState({ kind: "submitting" });

    const customs: Device[] = device.source === "custom" ? [device] : [];
    const zoomMap = new Map<string, number | null>();
    if (userZoom !== null) zoomMap.set(device.id, userZoom);
    const shareState = buildShareState({
      url,
      activeDeviceIds: new Set([device.id]),
      customDevices: customs,
      zoomScalesByDeviceId: zoomMap,
    });

    const created = await createCapture(shareState, abort.signal);
    if (abort.signal.aborted) return;
    if (!created.ok) {
      setCaptureState({
        kind: "failed",
        code: created.code,
        message: created.message,
      });
      return;
    }

    setCaptureState({ kind: "queued", jobId: created.jobId });

    const polled = await pollCapture(created.jobId, abort.signal, {
      onStatus: (status: WorkerJobResponse["status"]) => {
        if (status === "queued") {
          setCaptureState({ kind: "queued", jobId: created.jobId });
        } else if (status === "running") {
          setCaptureState({ kind: "running", jobId: created.jobId });
        }
      },
    });
    if (abort.signal.aborted) return;
    if (polled.ok && polled.kind === "succeeded") {
      setCaptureState({
        kind: "succeeded",
        jobId: created.jobId,
        result: polled.result,
      });
      return;
    }
    if (!polled.ok) {
      if (polled.kind === "timeout") {
        setCaptureState({
          kind: "failed",
          code: "timeout",
          message: "Capture took too long. Try again.",
        });
      } else {
        setCaptureState({
          kind: "failed",
          code: polled.code,
          message: polled.message,
        });
      }
    }
  };

  const dismissCapture = () => {
    captureAbortRef.current?.abort();
    captureAbortRef.current = null;
    setCaptureState(initialCaptureState);
  };

  const frameDescId = `frame-desc-${device.id}`;
  const frameDescText = isManual
    ? `Manual zoom locked at ${Math.round(effectiveScale * 100)} percent. Reset with Control 0 or Command 0.`
    : isScaledDown
      ? "Visually scaled to fit. The site is rendered at true device width."
      : "";

  return (
    <article
      tabIndex={0}
      onKeyDown={handleArticleKeyDown}
      className={[
        "flex flex-col rounded-lg bg-white shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-300",
        isScaledDown
          ? "border border-dashed border-neutral-300"
          : "border border-neutral-200",
      ].join(" ")}
    >
      <header className="flex h-10 items-center justify-between gap-3 border-b border-neutral-200 bg-neutral-50 px-3">
        <div className="flex items-center gap-2 overflow-hidden">
          <span className="truncate text-xs font-semibold text-neutral-900">
            {device.name}
          </span>
          <span className="shrink-0 text-[11px] text-neutral-500">
            {device.width}×{device.height}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${device.name} preview in a new tab`}
            title="Open in new tab"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900"
          >
            <Icon name="external" size={14} />
          </a>
          <button
            type="button"
            onClick={retry}
            aria-label={`Reload ${device.name}`}
            title={`Reload ${device.name}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900"
          >
            <Icon name="reload" size={14} />
          </button>
          {CAPTURE_ENABLED && (
            <CaptureControl
              device={device}
              state={captureState}
              onStart={startCapture}
              onDismiss={dismissCapture}
            />
          )}
          <ZoomControls
            effectiveScale={effectiveScale}
            isManual={isManual}
            isAutoScaledDown={!isManual && isScaledDown}
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onSetZoom={setZoom}
            onResetZoom={resetZoom}
          />
        </div>
      </header>

      <div
        className="relative overflow-hidden bg-white"
        style={{ width: scaledWidth, height: scaledHeight }}
        aria-describedby={frameDescText ? frameDescId : undefined}
      >
        {frameDescText && (
          <span id={frameDescId} className="sr-only">
            {frameDescText}
          </span>
        )}
        <div
          className="absolute left-0 top-0"
          style={{
            width: device.width,
            height: device.height,
            transform: `scale(${effectiveScale})`,
            transformOrigin: "top left",
          }}
        >
          <iframe
            key={frameKey}
            src={url}
            title={`${device.name} preview`}
            sandbox={SANDBOX}
            referrerPolicy="no-referrer-when-downgrade"
            onLoad={onLoad}
            onError={onError}
            className="block border-0 bg-white"
            style={{ width: device.width, height: device.height }}
          />
        </div>

        {state === "loading" && <LoadingSkeleton />}
        {state === "error" && <ErrorOverlay url={url} onRetry={retry} />}
      </div>
    </article>
  );
}

function CaptureControl({
  device,
  state,
  onStart,
  onDismiss,
}: {
  device: Device;
  state: CaptureState;
  onStart: () => void;
  onDismiss: () => void;
}) {
  if (state.kind === "succeeded") {
    const filename = `${device.id}.png`;
    return (
      <span className="inline-flex items-center gap-1">
        <a
          href={state.result.signedUrl}
          download={filename}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Download ${device.name} capture`}
          title="Download capture"
          className="inline-flex h-7 items-center gap-1 rounded bg-neutral-900 px-2 text-[11px] font-medium text-white transition-colors hover:bg-neutral-800"
        >
          <Icon name="download" size={12} />
          <span>Download</span>
        </a>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss capture"
          title="Dismiss"
          className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900"
        >
          <Icon name="x" size={12} />
        </button>
      </span>
    );
  }

  if (state.kind === "failed") {
    return (
      <button
        type="button"
        onClick={onStart}
        aria-label={`Capture failed: ${state.message}. Click to retry.`}
        title={`Capture failed: ${state.message}. Click to retry.`}
        className="inline-flex h-7 w-7 items-center justify-center rounded text-red-600 transition-colors hover:bg-red-50"
      >
        <Icon name="alert" size={14} />
      </button>
    );
  }

  if (isInFlight(state)) {
    const label =
      state.kind === "submitting"
        ? "Submitting..."
        : state.kind === "queued"
          ? "Queued..."
          : "Capturing...";
    return (
      <button
        type="button"
        disabled
        aria-label={label}
        title={label}
        className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-500"
      >
        <Spinner />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onStart}
      aria-label={`Capture ${device.name}`}
      title="Capture this frame"
      className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900"
    >
      <Icon name="camera" size={14} />
    </button>
  );
}

function Spinner() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className="animate-spin"
    >
      <path d="M21 12a9 9 0 1 1-6.22-8.56" />
    </svg>
  );
}

function LoadingSkeleton() {
  return (
    <div
      className="absolute inset-0 flex flex-col items-stretch justify-center gap-3 bg-neutral-50 px-6"
      aria-live="polite"
      aria-label="Loading preview"
    >
      <div
        className="h-2 animate-pulse rounded bg-neutral-200"
        style={{ width: "60%" }}
      />
      <div
        className="h-2 animate-pulse rounded bg-neutral-200"
        style={{ width: "80%" }}
      />
      <div
        className="h-2 animate-pulse rounded bg-neutral-200"
        style={{ width: "40%" }}
      />
    </div>
  );
}

function ErrorOverlay({
  url,
  onRetry,
}: {
  url: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white p-6 text-center"
    >
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-red-50 text-red-600">
        <Icon name="alert" size={18} />
      </span>
      <h3 className="text-sm font-semibold text-neutral-900">
        Couldn&apos;t load this preview
      </h3>
      <p className="max-w-xs text-xs leading-5 text-neutral-600">
        The site may refuse embedding, or the request timed out.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 items-center rounded-md bg-neutral-900 px-3 text-xs font-medium text-white transition-colors hover:bg-neutral-800"
        >
          Retry
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400"
        >
          Open in new tab
          <Icon name="external" size={12} />
        </a>
      </div>
    </div>
  );
}
