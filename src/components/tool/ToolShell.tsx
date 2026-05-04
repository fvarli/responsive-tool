"use client";

import { useState } from "react";
import { DEFAULT_ACTIVE_DEVICE_IDS } from "@/lib/devices";
import { validateUrl } from "@/lib/urlValidation";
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

  const handleSubmit = () => {
    const result = validateUrl(draftUrl);
    if (!result.ok) {
      setValidationError(result.error);
      return;
    }
    setValidationError(null);
    setCurrentUrl(result.url);
    // Bump nonce so resubmitting the same URL still triggers a reload.
    setReloadNonce((n) => n + 1);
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

  return (
    <main className="flex flex-1 flex-col">
      <UrlInput
        draftUrl={draftUrl}
        onDraftChange={handleDraftChange}
        onSubmit={handleSubmit}
        validationError={validationError}
      />
      <DeviceToolbar
        activeDeviceIds={activeDeviceIds}
        onToggle={handleToggleDevice}
      />
      <PreviewWorkspace
        url={currentUrl}
        activeDeviceIds={activeDeviceIds}
        reloadNonce={reloadNonce}
      />
    </main>
  );
}
