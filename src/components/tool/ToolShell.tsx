"use client";

import { useState } from "react";
import { DEFAULT_ACTIVE_DEVICE_IDS } from "@/lib/devices";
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
          activeDeviceIds={activeDeviceIds}
          onToggle={handleToggleDevice}
          onReset={handleResetDevices}
        />
      </div>
      <PreviewWorkspace
        url={currentUrl}
        activeDeviceIds={activeDeviceIds}
        reloadNonce={reloadNonce}
      />
    </main>
  );
}
