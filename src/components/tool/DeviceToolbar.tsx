"use client";

import { useState, type ReactNode } from "react";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type Device,
  type DeviceCategory,
} from "@/lib/devices";
import {
  MAX_CUSTOM_DEVICES,
  type AddCustomDeviceResult,
  type CustomDeviceInput,
} from "@/lib/customDevices";
import { Icon } from "@/components/ui/Icon";
import {
  CopyShareLinkButton,
  type CopyShareLinkResult,
} from "./CopyShareLinkButton";
import { CustomDevicePopover } from "./CustomDevicePopover";

type DeviceToolbarProps = {
  allDevices: readonly Device[];
  guestDeviceIds: ReadonlySet<string>;
  activeDeviceIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onReset: () => void;
  onAddCustomDevice: (input: CustomDeviceInput) => AddCustomDeviceResult;
  onDeleteCustomDevice: (id: string) => void;
  canShare: boolean;
  onCopyShareLink: () => Promise<CopyShareLinkResult>;
  captureSlot?: ReactNode;
};

export function DeviceToolbar({
  allDevices,
  guestDeviceIds,
  activeDeviceIds,
  onToggle,
  onReset,
  onAddCustomDevice,
  onDeleteCustomDevice,
  canShare,
  onCopyShareLink,
  captureSlot,
}: DeviceToolbarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);

  const grouped: Record<DeviceCategory, Device[]> = {
    mobile: [],
    tablet: [],
    desktop: [],
  };
  for (const d of allDevices) grouped[d.category].push(d);

  const total = allDevices.length;
  const activeCount = activeDeviceIds.size;
  const onlyOneActive = activeCount === 1;
  const builtinTotal = allDevices.filter((d) => d.source === "builtin").length;
  // Cap counts only the user's persisted customs; guest customs don't count.
  const ownedCustomCount = allDevices.filter(
    (d) => d.source === "custom" && !guestDeviceIds.has(d.id),
  ).length;
  const allDefault =
    activeCount === builtinTotal &&
    [...activeDeviceIds].every((id) =>
      allDevices.some((d) => d.id === id && d.source === "builtin"),
    );
  const atCustomCap = ownedCustomCount >= MAX_CUSTOM_DEVICES;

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
                  const isGuest = guestDeviceIds.has(d.id);
                  return (
                    <DeviceChip
                      key={d.id}
                      device={d}
                      isActive={isActive}
                      isLockedActive={isLockedActive}
                      isGuest={isGuest}
                      onToggle={onToggle}
                      onDeleteCustom={onDeleteCustomDevice}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setPopoverOpen((v) => !v)}
            disabled={atCustomCap}
            aria-expanded={popoverOpen}
            aria-haspopup="dialog"
            title={
              atCustomCap
                ? `Maximum ${MAX_CUSTOM_DEVICES} custom devices reached`
                : "Add a custom device"
            }
            className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="plus" size={12} />
            Custom
          </button>
          {popoverOpen && (
            <CustomDevicePopover
              onSave={onAddCustomDevice}
              onClose={() => setPopoverOpen(false)}
            />
          )}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            disabled={allDefault}
            title={
              allDefault
                ? "Built-in defaults are already active"
                : "Restore the default device set"
            }
            className="inline-flex h-8 items-center rounded-md border border-neutral-300 px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Reset
          </button>
          {captureSlot}
          <CopyShareLinkButton
            disabled={!canShare}
            onCopy={onCopyShareLink}
          />
        </div>
      </div>
    </div>
  );
}

type DeviceChipProps = {
  device: Device;
  isActive: boolean;
  isLockedActive: boolean;
  isGuest: boolean;
  onToggle: (id: string) => void;
  onDeleteCustom: (id: string) => void;
};

function DeviceChip({
  device,
  isActive,
  isLockedActive,
  isGuest,
  onToggle,
  onDeleteCustom,
}: DeviceChipProps) {
  const isCustom = device.source === "custom";
  const baseStateClass = isActive
    ? "bg-neutral-900 text-white"
    : "border border-neutral-300 bg-white text-neutral-700";
  const lockedClass = isLockedActive ? "cursor-not-allowed opacity-60" : "";
  const dimsLabel = `${device.width}×${device.height}`;

  if (!isCustom) {
    return (
      <button
        type="button"
        onClick={() => onToggle(device.id)}
        disabled={isLockedActive}
        aria-pressed={isActive}
        title={
          isLockedActive
            ? "At least one device must stay active"
            : `${device.name} · ${dimsLabel}`
        }
        className={[
          "inline-flex h-8 items-center rounded-full px-3 text-xs font-medium transition-colors",
          baseStateClass,
          lockedClass,
          isActive
            ? "hover:bg-neutral-800"
            : "hover:border-neutral-400 hover:text-neutral-900",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span>{device.name}</span>
        <span className="ml-1.5 text-[10px] opacity-60">{dimsLabel}</span>
      </button>
    );
  }

  // Guest custom: read-only chip; toggle still works but no delete affordance.
  if (isGuest) {
    return (
      <button
        type="button"
        onClick={() => onToggle(device.id)}
        disabled={isLockedActive}
        aria-pressed={isActive}
        title={
          isLockedActive
            ? "At least one device must stay active"
            : `${device.name} (from shared link) · ${dimsLabel}`
        }
        className={[
          "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
          baseStateClass,
          lockedClass,
          isActive
            ? "hover:bg-neutral-800"
            : "hover:border-neutral-400 hover:text-neutral-900",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span>{device.name}</span>
        <span
          className={[
            "rounded px-1 text-[9px] font-medium uppercase tracking-wide",
            isActive
              ? "bg-white/20 text-white"
              : "bg-neutral-100 text-neutral-600",
          ].join(" ")}
        >
          Custom
        </span>
        <span
          className={[
            "rounded px-1 text-[9px] font-medium uppercase tracking-wide",
            isActive
              ? "bg-amber-300/30 text-amber-100"
              : "bg-amber-50 text-amber-700",
          ].join(" ")}
        >
          Guest
        </span>
        <span className="text-[10px] opacity-60">{dimsLabel}</span>
      </button>
    );
  }

  // Persisted custom: split chip with toggle + delete
  const dividerClass = isActive ? "bg-white/20" : "bg-neutral-200";
  return (
    <span
      className={[
        "inline-flex h-8 items-stretch overflow-hidden rounded-full text-xs font-medium",
        baseStateClass,
        lockedClass,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <button
        type="button"
        onClick={() => onToggle(device.id)}
        disabled={isLockedActive}
        aria-pressed={isActive}
        title={
          isLockedActive
            ? "At least one device must stay active"
            : `${device.name} · ${dimsLabel}`
        }
        className={[
          "inline-flex items-center gap-1.5 px-3 transition-colors",
          isActive ? "hover:bg-neutral-800" : "hover:bg-neutral-50",
          isLockedActive ? "cursor-not-allowed" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span>{device.name}</span>
        <span
          className={[
            "rounded px-1 text-[9px] font-medium uppercase tracking-wide",
            isActive
              ? "bg-white/20 text-white"
              : "bg-neutral-100 text-neutral-600",
          ].join(" ")}
        >
          Custom
        </span>
        <span className="text-[10px] opacity-60">{dimsLabel}</span>
      </button>
      <span className={`w-px ${dividerClass}`} aria-hidden="true" />
      <button
        type="button"
        onClick={() => onDeleteCustom(device.id)}
        aria-label={`Delete ${device.name}`}
        title="Delete custom device"
        className={[
          "inline-flex items-center px-2 transition-colors",
          isActive
            ? "text-white/80 hover:bg-red-500/30 hover:text-white"
            : "text-neutral-400 hover:bg-red-50 hover:text-red-600",
        ].join(" ")}
      >
        <Icon name="x" size={12} />
      </button>
    </span>
  );
}
