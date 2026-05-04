"use client";

import { useEffect, useState } from "react";
import type { Device } from "@/lib/devices";
import { LOAD_TIMEOUT_MS } from "@/lib/constants";
import { Icon } from "@/components/ui/Icon";

type DeviceFrameProps = {
  device: Device;
  url: string;
  reloadNonce: number;
  availableWidth: number;
};

type FrameState = "loading" | "loaded" | "error";

const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups";

export function DeviceFrame({
  device,
  url,
  reloadNonce,
  availableWidth,
}: DeviceFrameProps) {
  const [localNonce, setLocalNonce] = useState(0);
  const [state, setState] = useState<FrameState>("loading");

  const frameKey = `${reloadNonce}:${localNonce}:${url}`;

  // Reset state during render when the frame key changes.
  // (See https://react.dev/reference/react/useState#storing-information-from-previous-renders.)
  const [prevFrameKey, setPrevFrameKey] = useState(frameKey);
  if (prevFrameKey !== frameKey) {
    setPrevFrameKey(frameKey);
    setState("loading");
  }

  // Each new attempt arms a 10s fallback. The functional update guards
  // against late firings after the iframe already resolved.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setState((prev) => (prev === "loading" ? "error" : prev));
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timeoutId);
  }, [frameKey]);

  const onLoad = () => setState("loaded");
  const onError = () => setState("error");
  const retry = () => setLocalNonce((n) => n + 1);

  // Scale: derived purely from availableWidth + device.width.
  // While availableWidth is unmeasured (0), default to 1 so the frame is visible.
  const scale =
    availableWidth > 0 ? Math.min(1, availableWidth / device.width) : 1;
  const isScaled = scale < 1;
  const scaledWidth = Math.max(1, Math.round(device.width * scale));
  const scaledHeight = Math.max(1, Math.round(device.height * scale));

  const frameDescId = `frame-desc-${device.id}`;

  return (
    <article
      className={[
        "flex flex-col rounded-lg bg-white shadow-sm",
        isScaled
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
          {isScaled && (
            <span
              id={frameDescId}
              title="Visually scaled to fit. The site is rendered at true device width."
              className="shrink-0 rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-700"
            >
              {scale.toFixed(2)}×
            </span>
          )}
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
        </div>
      </header>

      <div
        className="relative overflow-hidden bg-white"
        style={{ width: scaledWidth, height: scaledHeight }}
        aria-describedby={isScaled ? frameDescId : undefined}
      >
        <div
          className="absolute left-0 top-0"
          style={{
            width: device.width,
            height: device.height,
            transform: `scale(${scale})`,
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

function LoadingSkeleton() {
  return (
    <div
      className="absolute inset-0 flex flex-col items-stretch justify-center gap-3 bg-neutral-50 px-6"
      aria-live="polite"
      aria-label="Loading preview"
    >
      <div className="h-2 animate-pulse rounded bg-neutral-200" style={{ width: "60%" }} />
      <div className="h-2 animate-pulse rounded bg-neutral-200" style={{ width: "80%" }} />
      <div className="h-2 animate-pulse rounded bg-neutral-200" style={{ width: "40%" }} />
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
