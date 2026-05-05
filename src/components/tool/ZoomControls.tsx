"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { ZOOM_MAX, ZOOM_MIN, ZOOM_PRESETS } from "@/lib/constants";

type ZoomControlsProps = {
  effectiveScale: number;
  isManual: boolean;
  isAutoScaledDown: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoom: (zoom: number) => void;
  onResetZoom: () => void;
};

export function ZoomControls({
  effectiveScale,
  isManual,
  isAutoScaledDown,
  onZoomIn,
  onZoomOut,
  onSetZoom,
  onResetZoom,
}: ZoomControlsProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);

  const atMin = effectiveScale <= ZOOM_MIN + 0.001;
  const atMax = effectiveScale >= ZOOM_MAX - 0.001;

  const pillLabel = isManual
    ? `${Math.round(effectiveScale * 100)}%`
    : isAutoScaledDown
      ? `${effectiveScale.toFixed(2)}×`
      : "100%";

  const pillClass = isManual
    ? "bg-neutral-900 text-white hover:bg-neutral-800"
    : isAutoScaledDown
      ? "bg-neutral-200 text-neutral-700 hover:bg-neutral-300"
      : "bg-transparent text-neutral-400 hover:bg-neutral-200/60";

  const pillTitle = isManual
    ? `Manual zoom locked at ${Math.round(effectiveScale * 100)}%. Click to change or press Ctrl/Cmd 0 to reset.`
    : isAutoScaledDown
      ? "Auto-fit (visually scaled). Click to set a manual zoom."
      : "Auto-fit at 100%. Click to set a manual zoom.";

  useEffect(() => {
    if (!popoverOpen) return;
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [popoverOpen]);

  useEffect(() => {
    if (!popoverOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPopoverOpen(false);
        pillRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [popoverOpen]);

  const handleSetZoom = (n: number) => {
    onSetZoom(n);
    setPopoverOpen(false);
    pillRef.current?.focus();
  };

  const handleResetZoom = () => {
    onResetZoom();
    setPopoverOpen(false);
    pillRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-0.5">
      <button
        type="button"
        onClick={onZoomOut}
        disabled={atMin}
        aria-label="Zoom out"
        title={
          atMin
            ? `Minimum zoom (${Math.round(ZOOM_MIN * 100)}%)`
            : "Zoom out (Ctrl/Cmd −)"
        }
        className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
      >
        <Icon name="minus" size={14} />
      </button>
      <button
        ref={pillRef}
        type="button"
        onClick={() => setPopoverOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={popoverOpen}
        title={pillTitle}
        className={`inline-flex h-6 min-w-12 items-center justify-center rounded px-2 text-[11px] font-medium transition-colors ${pillClass}`}
      >
        {pillLabel}
      </button>
      <button
        type="button"
        onClick={onZoomIn}
        disabled={atMax}
        aria-label="Zoom in"
        title={
          atMax
            ? `Maximum zoom (${Math.round(ZOOM_MAX * 100)}%)`
            : "Zoom in (Ctrl/Cmd +)"
        }
        className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
      >
        <Icon name="plus" size={14} />
      </button>

      {popoverOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1 w-32 rounded-md border border-neutral-200 bg-white p-1 shadow-lg"
        >
          {ZOOM_PRESETS.map((p) => {
            const isActive =
              isManual && Math.abs(effectiveScale - p) < 0.001;
            return (
              <button
                key={p}
                type="button"
                role="menuitem"
                onClick={() => handleSetZoom(p)}
                className={[
                  "block w-full rounded px-2 py-1 text-left text-xs",
                  isActive
                    ? "bg-neutral-100 font-semibold text-neutral-900"
                    : "text-neutral-700 hover:bg-neutral-50",
                ].join(" ")}
              >
                {Math.round(p * 100)}%
              </button>
            );
          })}
          <hr className="my-1 border-neutral-200" />
          <button
            type="button"
            role="menuitem"
            onClick={handleResetZoom}
            className={[
              "block w-full rounded px-2 py-1 text-left text-xs",
              !isManual
                ? "bg-neutral-100 font-semibold text-neutral-900"
                : "text-neutral-700 hover:bg-neutral-50",
            ].join(" ")}
          >
            Fit
          </button>
        </div>
      )}
    </div>
  );
}
