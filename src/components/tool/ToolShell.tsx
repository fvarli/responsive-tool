"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  BUILTIN_DEVICES,
  DEFAULT_ACTIVE_DEVICE_IDS,
  type Device,
} from "@/lib/devices";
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
import {
  buildShareState,
  buildShareUrl,
  MAX_SHARE_URL_BYTES,
  readShareStateFromUrl,
  shareUrlByteLength,
} from "@/lib/shareState";
import { validateUrlForCurrentEnvironment } from "@/lib/urlValidation";
import { useCaptureOrchestrator } from "@/lib/captureOrchestrator";
import { CaptureAllButton } from "./CaptureAllButton";
import type { CopyShareLinkResult } from "./CopyShareLinkButton";
import { DeviceToolbar } from "./DeviceToolbar";
import { PreviewWorkspace } from "./PreviewWorkspace";
import { UrlInput } from "./UrlInput";

const CAPTURE_ENABLED = process.env.NEXT_PUBLIC_CAPTURE_ENABLED === "true";

export function ToolShell() {
  const [draftUrl, setDraftUrl] = useState("");
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [activeDeviceIds, setActiveDeviceIds] = useState<Set<string>>(
    () => new Set(DEFAULT_ACTIVE_DEVICE_IDS),
  );
  const [reloadNonce, setReloadNonce] = useState(0);

  const [guestCustomDevices, setGuestCustomDevices] = useState<Device[]>([]);
  const [initialZoomScalesByDeviceId, setInitialZoomScalesByDeviceId] =
    useState<Map<string, number>>(() => new Map());
  const [zoomScalesByDeviceId, setZoomScalesByDeviceId] = useState<
    Map<string, number | null>
  >(() => new Map());
  const [hasHydratedShareState, setHasHydratedShareState] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const customDevices = useSyncExternalStore(
    subscribeCustomDevices,
    getCustomDevicesSnapshot,
    getCustomDevicesServerSnapshot,
  );

  const allDevices = useMemo(() => {
    const persistedIds = new Set(customDevices.map((d) => d.id));
    const guestsToDisplay = guestCustomDevices.filter(
      (g) => !persistedIds.has(g.id),
    );
    return [...BUILTIN_DEVICES, ...customDevices, ...guestsToDisplay];
  }, [customDevices, guestCustomDevices]);

  const guestDeviceIds = useMemo(() => {
    const persistedIds = new Set(customDevices.map((d) => d.id));
    return new Set(
      guestCustomDevices
        .filter((g) => !persistedIds.has(g.id))
        .map((g) => g.id),
    );
  }, [customDevices, guestCustomDevices]);

  // Client-only one-shot hydration from a share link, per Phase 2D plan.
  // SSR-perfect share state is not required for /app; useSyncExternalStore
  // was rejected in favour of this simpler, easier-to-reason-about flow.
  useEffect(() => {
    if (hasHydratedShareState) return;

    /* eslint-disable react-hooks/set-state-in-effect --
       One-shot client hydration from window.location. The
       hasHydratedShareState flag guarantees this body runs only once.
       Setting state directly is intentional; no external system to
       subscribe to here. */
    const shareState = readShareStateFromUrl();

    if (!shareState) {
      setHasHydratedShareState(true);
      return;
    }

    // Reconstruct guest customs.
    const guests: Device[] = (shareState.c ?? []).map(
      ([id, name, w, h, cat]) => ({
        id,
        name,
        width: w,
        height: h,
        category: cat,
        orientation: h > w ? "portrait" : "landscape",
        source: "custom" as const,
      }),
    );

    const persistedIds = new Set(customDevices.map((d) => d.id));
    const guestsToAdd = guests.filter((g) => !persistedIds.has(g.id));
    if (guestsToAdd.length > 0) {
      setGuestCustomDevices(guestsToAdd);
    }

    const allKnownIds = new Set<string>([
      ...BUILTIN_DEVICES.map((d) => d.id),
      ...customDevices.map((d) => d.id),
      ...guests.map((g) => g.id),
    ]);

    if (shareState.d && shareState.d.length > 0) {
      const filtered = shareState.d.filter((id) => allKnownIds.has(id));
      if (filtered.length > 0) {
        setActiveDeviceIds(new Set(filtered));
        if (filtered.length < shareState.d.length) {
          setShareNotice(
            "Some devices from the shared link are no longer available.",
          );
        }
      } else {
        setShareNotice(
          "Some devices from the shared link are no longer available.",
        );
      }
    }

    if (shareState.z) {
      const scales = new Map<string, number>();
      for (const [id, percent] of Object.entries(shareState.z)) {
        if (allKnownIds.has(id)) {
          scales.set(id, percent / 100);
        }
      }
      if (scales.size > 0) {
        setInitialZoomScalesByDeviceId(scales);
        // Mirror initial zooms into the live aggregator so a Copy
        // immediately after hydration round-trips.
        const live = new Map<string, number | null>();
        for (const [id, scale] of scales) live.set(id, scale);
        setZoomScalesByDeviceId(live);
      }
    }

    if (shareState.u) {
      setDraftUrl(shareState.u);
      const result = validateUrlForCurrentEnvironment(shareState.u);
      if (result.ok) {
        setCurrentUrl(result.url);
        setReloadNonce((n) => n + 1);
        recordRecentUrl(result.url);
      } else {
        setValidationError(result.error);
      }
    }

    setHasHydratedShareState(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [hasHydratedShareState, customDevices]);

  const handleDraftChange = (value: string) => {
    setDraftUrl(value);
    if (validationError !== null) setValidationError(null);
    if (shareNotice !== null) setShareNotice(null);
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
    setReloadNonce((n) => n + 1);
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
      setActiveDeviceIds((prev) => {
        const next = new Set(prev);
        next.add(result.device.id);
        return next;
      });
    }
    return result;
  };

  const handleDeleteCustomDevice = (id: string) => {
    // Atomic delete transition (see ARCHITECTURE §3, Phase 2B contract).
    storeDeleteCustomDevice(id);
    setActiveDeviceIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      if (next.size === 0) {
        return new Set(DEFAULT_ACTIVE_DEVICE_IDS);
      }
      return next;
    });
    // Also drop any zoom override for the deleted ID.
    setZoomScalesByDeviceId((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  };

  const handleZoomChange = useCallback(
    (deviceId: string, scale: number | null) => {
      setZoomScalesByDeviceId((prev) => {
        const next = new Map(prev);
        if (scale === null) {
          next.delete(deviceId);
        } else {
          next.set(deviceId, scale);
        }
        return next;
      });
    },
    [],
  );

  const orchestrator = useCaptureOrchestrator({
    url: currentUrl,
    zoomScalesByDeviceId,
  });

  const activeDevices = useMemo(
    () => allDevices.filter((d) => activeDeviceIds.has(d.id)),
    [allDevices, activeDeviceIds],
  );

  const handleStartCaptureAll = useCallback(() => {
    orchestrator.startBatch(activeDevices);
  }, [orchestrator, activeDevices]);

  const handleStartSingleCapture = useCallback(
    (device: Device) => {
      orchestrator.startBatch([device]);
    },
    [orchestrator],
  );

  const handleCopyShareLink =
    useCallback(async (): Promise<CopyShareLinkResult> => {
      if (typeof window === "undefined") {
        return { ok: false, error: "Share links work in the browser only." };
      }
      const state = buildShareState({
        url: currentUrl,
        activeDeviceIds,
        customDevices: allDevices.filter((d) => d.source === "custom"),
        zoomScalesByDeviceId,
      });
      const url = buildShareUrl(state, window.location.origin);
      if (shareUrlByteLength(url) > MAX_SHARE_URL_BYTES) {
        return {
          ok: false,
          error:
            "This session is too large to share as a link. Try fewer custom devices.",
        };
      }
      try {
        await navigator.clipboard.writeText(url);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error:
            "Couldn't access the clipboard. Copy the URL from the address bar.",
        };
      }
    }, [currentUrl, activeDeviceIds, allDevices, zoomScalesByDeviceId]);

  return (
    <main className="flex flex-1 flex-col">
      <div className="border-b border-neutral-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <UrlInput
          draftUrl={draftUrl}
          onDraftChange={handleDraftChange}
          onSubmit={handleSubmit}
          validationError={validationError}
          shareNotice={shareNotice}
          onDismissShareNotice={() => setShareNotice(null)}
        />
        <DeviceToolbar
          allDevices={allDevices}
          guestDeviceIds={guestDeviceIds}
          activeDeviceIds={activeDeviceIds}
          onToggle={handleToggleDevice}
          onReset={handleResetDevices}
          onAddCustomDevice={handleAddCustomDevice}
          onDeleteCustomDevice={handleDeleteCustomDevice}
          canShare={currentUrl !== null}
          onCopyShareLink={handleCopyShareLink}
          captureSlot={
            CAPTURE_ENABLED ? (
              <CaptureAllButton
                canStart={orchestrator.canStart}
                isAnyInFlight={orchestrator.isAnyInFlight}
                hasActiveBatch={orchestrator.activeBatchDeviceIds !== null}
                summary={orchestrator.summary}
                activeDeviceCount={activeDevices.length}
                hasUrl={currentUrl !== null}
                onStart={handleStartCaptureAll}
                onCancel={orchestrator.cancelAll}
                onRetryFailed={orchestrator.retryFailed}
                onDismissSummary={orchestrator.dismissSummary}
              />
            ) : undefined
          }
        />
      </div>
      <PreviewWorkspace
        url={currentUrl}
        allDevices={allDevices}
        activeDeviceIds={activeDeviceIds}
        reloadNonce={reloadNonce}
        initialZoomScalesByDeviceId={initialZoomScalesByDeviceId}
        onZoomChange={handleZoomChange}
        captureEnabled={CAPTURE_ENABLED}
        captureStatesByDeviceId={orchestrator.statesByDeviceId}
        isAnyCaptureInFlight={orchestrator.isAnyInFlight}
        onStartCapture={handleStartSingleCapture}
        onDismissCapture={orchestrator.dismissDevice}
        onCheckNow={orchestrator.checkNow}
      />
    </main>
  );
}
