"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { BUILTIN_DEVICES, DEFAULT_ACTIVE_DEVICE_IDS } from "@/lib/devices";
import {
  addCustomDevice as storeAddCustomDevice,
  deleteCustomDevice as storeDeleteCustomDevice,
  getCustomDevicesServerSnapshot,
  getCustomDevicesSnapshot,
  subscribeCustomDevices,
  type AddCustomDeviceResult,
  type CustomDeviceInput,
} from "@/lib/customDevices";
import { recordRecentUrl } from "@/lib/recentUrls";
import { validateUrlForCurrentEnvironment } from "@/lib/urlValidation";
import { DeviceToolbar } from "./DeviceToolbar";
import { PreviewWorkspace } from "./PreviewWorkspace";
import { UrlInput } from "./UrlInput";

export function ToolShell() {
  const [draftUrl, setDraftUrl] = useState("");
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [activeDeviceIds, setActiveDeviceIds] = useState<Set<string>>(
    () => new Set(DEFAULT_ACTIVE_DEVICE_IDS),
  );
  const [reloadNonce, setReloadNonce] = useState(0);

  const customDevices = useSyncExternalStore(
    subscribeCustomDevices,
    getCustomDevicesSnapshot,
    getCustomDevicesServerSnapshot,
  );

  const allDevices = useMemo(
    () => [...BUILTIN_DEVICES, ...customDevices],
    [customDevices],
  );

  const handleDraftChange = (value: string) => {
    setDraftUrl(value);
    if (validationError !== null) {
      setValidationError(null);
    }
  };

  const handleSubmit = (override?: string) => {
    const candidate = override ?? draftUrl;
    const result = validateUrlForCurrentEnvironment(candidate);
    if (!result.ok) {
      setValidationError(result.error);
      return;
    }
    setValidationError(null);
    setCurrentUrl(result.url);
    if (override !== undefined && override !== draftUrl) {
      setDraftUrl(override);
    }
    // Bump nonce so resubmitting the same URL still triggers a reload.
    setReloadNonce((n) => n + 1);
    // Persist; the dropdown reads localStorage fresh each time it opens.
    recordRecentUrl(result.url);
  };

  const handleToggleDevice = (id: string) => {
    setActiveDeviceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size === 1) return prev;
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleResetDevices = () => {
    setActiveDeviceIds(new Set(DEFAULT_ACTIVE_DEVICE_IDS));
  };

  const handleAddCustomDevice = (
    input: CustomDeviceInput,
  ): AddCustomDeviceResult => {
    const result = storeAddCustomDevice(input, BUILTIN_DEVICES);
    if (result.ok) {
      // Auto-activate the new device so the user sees it immediately.
      setActiveDeviceIds((prev) => {
        const next = new Set(prev);
        next.add(result.device.id);
        return next;
      });
    }
    return result;
  };

  const handleDeleteCustomDevice = (id: string) => {
    // Atomic delete transition (see ARCHITECTURE §3, Phase 2B contract):
    // 1. Remove from localStorage (and the module store; listeners notify).
    storeDeleteCustomDevice(id);
    // 2. The merged list updates automatically via useSyncExternalStore.
    // 3. Remove from activeDeviceIds.
    // 4. The "N of M active" counter is derived; updates on the same render.
    // 5. If removing the last active device emptied the set, fall back to
    //    the default built-ins so the workspace never shows zero frames.
    setActiveDeviceIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      if (next.size === 0) {
        return new Set(DEFAULT_ACTIVE_DEVICE_IDS);
      }
      return next;
    });
  };

  return (
    <main className="flex flex-1 flex-col">
      <div className="border-b border-neutral-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <UrlInput
          draftUrl={draftUrl}
          onDraftChange={handleDraftChange}
          onSubmit={handleSubmit}
          validationError={validationError}
        />
        <DeviceToolbar
          allDevices={allDevices}
          activeDeviceIds={activeDeviceIds}
          onToggle={handleToggleDevice}
          onReset={handleResetDevices}
          onAddCustomDevice={handleAddCustomDevice}
          onDeleteCustomDevice={handleDeleteCustomDevice}
        />
      </div>
      <PreviewWorkspace
        url={currentUrl}
        allDevices={allDevices}
        activeDeviceIds={activeDeviceIds}
        reloadNonce={reloadNonce}
      />
    </main>
  );
}
