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
  onReset: () => void;
};

export function DeviceToolbar({
  activeDeviceIds,
  onToggle,
  onReset,
}: DeviceToolbarProps) {
  const grouped: Record<DeviceCategory, Device[]> = {
    mobile: [],
    tablet: [],
    desktop: [],
  };
  for (const d of DEVICES) grouped[d.category].push(d);

  const total = DEVICES.length;
  const activeCount = activeDeviceIds.size;
  const onlyOneActive = activeCount === 1;
  const allDefault = activeCount === total;

  return (
    <div className="border-t border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-6 py-3">
        <span
          className="shrink-0 text-xs font-medium text-neutral-500"
          title={
            onlyOneActive
              ? "At least one device must stay active"
              : undefined
          }
        >
          {activeCount} of {total} active
        </span>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {CATEGORY_ORDER.map((category) => {
            const devices = grouped[category];
            if (devices.length === 0) return null;
            return (
              <div
                key={category}
                className="flex items-center gap-2 [&:not(:first-child)]:border-l [&:not(:first-child)]:border-neutral-200 [&:not(:first-child)]:pl-4"
              >
                <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-400">
                  {CATEGORY_LABELS[category]}
                </span>
                {devices.map((d) => {
                  const isActive = activeDeviceIds.has(d.id);
                  const isLockedActive = isActive && onlyOneActive;
                  const className = [
                    "inline-flex h-8 items-center rounded-full px-3 text-xs font-medium transition-colors",
                    isActive
                      ? "bg-neutral-900 text-white hover:bg-neutral-800"
                      : "border border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400 hover:text-neutral-900",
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
                      <span>{d.name}</span>
                      <span className="ml-1.5 text-[10px] text-current opacity-60">
                        {d.width}×{d.height}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onReset}
          disabled={allDefault}
          title={
            allDefault
              ? "All devices are already active"
              : "Restore the default device set"
          }
          className="ml-auto inline-flex h-8 items-center rounded-md border border-neutral-300 px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
