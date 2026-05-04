"use client";

import { useEffect, useRef, useState } from "react";
import { DEVICES } from "@/lib/devices";
import { DeviceFrame } from "./DeviceFrame";

type PreviewWorkspaceProps = {
  url: string | null;
  activeDeviceIds: ReadonlySet<string>;
  reloadNonce: number;
};

const WORKSPACE_PADDING_PX = 48; // 24px each side (3 × 8px)

export function PreviewWorkspace({
  url,
  activeDeviceIds,
  reloadNonce,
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

  if (!url) {
    return (
      <div
        ref={containerRef}
        className="flex flex-1 items-center justify-center bg-neutral-50"
      >
        <div className="mx-auto max-w-md px-6 py-24 text-center">
          <h2 className="text-xl font-semibold text-neutral-900">
            Preview any URL across devices
          </h2>
          <p className="mt-3 text-sm leading-6 text-neutral-600">
            Paste a public URL above to see it side-by-side on every active
            device.
          </p>
        </div>
      </div>
    );
  }

  const activeDevices = DEVICES.filter((d) => activeDeviceIds.has(d.id));

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-auto bg-neutral-100"
    >
      <div className="p-6">
        <div className="flex flex-wrap items-start gap-6">
          {activeDevices.map((device) => (
            <DeviceFrame
              key={device.id}
              device={device}
              url={url}
              reloadNonce={reloadNonce}
              availableWidth={availableWidth}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
