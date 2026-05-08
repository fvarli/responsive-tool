"use client";

import { useEffect, useRef, useState } from "react";
import type { Device } from "@/lib/devices";
import { EXAMPLE_URL, WORKSPACE_PADDING_PX } from "@/lib/constants";
import { initialCaptureState, type CaptureState } from "@/lib/captureState";
import { DeviceFrame } from "./DeviceFrame";

type PreviewWorkspaceProps = {
  url: string | null;
  allDevices: readonly Device[];
  activeDeviceIds: ReadonlySet<string>;
  reloadNonce: number;
  initialZoomScalesByDeviceId: ReadonlyMap<string, number>;
  onZoomChange: (deviceId: string, scale: number | null) => void;
  captureEnabled: boolean;
  captureStatesByDeviceId: ReadonlyMap<string, CaptureState>;
  isAnyCaptureInFlight: boolean;
  onStartCapture: (device: Device) => void;
  onDismissCapture: (deviceId: string) => void;
  onCheckNow: () => void;
};

const DOTTED_BG = {
  backgroundImage:
    "radial-gradient(circle, rgba(0,0,0,0.05) 1px, transparent 1px)",
  backgroundSize: "16px 16px",
} as const;

export function PreviewWorkspace({
  url,
  allDevices,
  activeDeviceIds,
  reloadNonce,
  initialZoomScalesByDeviceId,
  onZoomChange,
  captureEnabled,
  captureStatesByDeviceId,
  isAnyCaptureInFlight,
  onStartCapture,
  onDismissCapture,
  onCheckNow,
}: PreviewWorkspaceProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const cw = entries[0]?.contentRect.width ?? 0;
      setAvailableWidth(Math.max(0, cw - WORKSPACE_PADDING_PX));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeDevices = allDevices.filter((d) => activeDeviceIds.has(d.id));

  return (
    <div
      ref={containerRef}
      className="flex flex-1 flex-col overflow-auto bg-neutral-50"
      style={DOTTED_BG}
    >
      {url ? (
        <div className="p-6">
          <div className="flex flex-wrap items-start gap-6">
            {activeDevices.map((device) => (
              <DeviceFrame
                key={device.id}
                device={device}
                url={url}
                reloadNonce={reloadNonce}
                availableWidth={availableWidth}
                initialUserZoom={initialZoomScalesByDeviceId.get(device.id)}
                onZoomChange={onZoomChange}
                captureEnabled={captureEnabled}
                captureState={
                  captureStatesByDeviceId.get(device.id) ?? initialCaptureState
                }
                isAnyCaptureInFlight={isAnyCaptureInFlight}
                onStartCapture={onStartCapture}
                onDismissCapture={onDismissCapture}
                onCheckNow={onCheckNow}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <div className="mx-auto max-w-md px-6 py-24 text-center">
            <h2 className="text-xl font-semibold text-neutral-900">
              Preview any URL across devices
            </h2>
            <p className="mt-3 text-sm leading-6 text-neutral-600">
              Paste a public URL above to see it side-by-side on every active
              device. Try{" "}
              <code className="rounded bg-neutral-200/60 px-1.5 py-0.5 font-mono text-xs text-neutral-700">
                {EXAMPLE_URL}
              </code>{" "}
              if you want to see it in action.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
