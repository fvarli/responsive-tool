"use client";

import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  DEVICES,
  type Device,
  type DeviceCategory,
} from "@/lib/devices";

type DeviceToolbarProps = {
  activeDeviceIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
};

export function DeviceToolbar({
  activeDeviceIds,
  onToggle,
}: DeviceToolbarProps) {
  const grouped: Record<DeviceCategory, Device[]> = {
    mobile: [],
    tablet: [],
    desktop: [],
  };
  for (const d of DEVICES) grouped[d.category].push(d);

  const onlyOneActive = activeDeviceIds.size === 1;

  return (
    <div className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 overflow-x-auto px-6 py-3">
        {CATEGORY_ORDER.map((category) => {
          const devices = grouped[category];
          if (devices.length === 0) return null;
          return (
            <div key={category} className="flex items-center gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                {CATEGORY_LABELS[category]}
              </span>
              {devices.map((d) => {
                const isActive = activeDeviceIds.has(d.id);
                const isLockedActive = isActive && onlyOneActive;
                const className = [
                  "inline-flex h-8 items-center rounded-full px-3 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-neutral-900 text-white hover:bg-neutral-800"
                    : "border border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400",
                  isLockedActive ? "cursor-not-allowed opacity-60" : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onToggle(d.id)}
                    disabled={isLockedActive}
                    aria-pressed={isActive}
                    title={
                      isLockedActive
                        ? "At least one device must stay active"
                        : `${d.name} · ${d.width} × ${d.height}`
                    }
                    className={className}
                  >
                    {d.name}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
