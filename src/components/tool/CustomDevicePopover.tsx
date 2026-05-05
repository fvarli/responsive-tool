"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type DeviceCategory,
} from "@/lib/devices";
import type {
  AddCustomDeviceResult,
  CustomDeviceInput,
  FieldErrors,
} from "@/lib/customDevices";

type CustomDevicePopoverProps = {
  onSave: (input: CustomDeviceInput) => AddCustomDeviceResult;
  onClose: () => void;
};

export function CustomDevicePopover({
  onSave,
  onClose,
}: CustomDevicePopoverProps) {
  const [name, setName] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [category, setCategory] = useState<DeviceCategory>("desktop");
  const [errors, setErrors] = useState<FieldErrors>({});

  const containerRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  const titleId = useId();

  useEffect(() => {
    firstFieldRef.current?.focus();
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const widthNum = width === "" ? Number.NaN : Number(width);
    const heightNum = height === "" ? Number.NaN : Number(height);
    const input: CustomDeviceInput = {
      name,
      width: widthNum,
      height: heightNum,
      category,
    };
    const result = onSave(input);
    if (result.ok) {
      onClose();
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-labelledby={titleId}
      aria-modal="false"
      className="absolute right-0 top-full z-50 mt-2 w-72 rounded-md border border-neutral-200 bg-white p-4 shadow-lg"
    >
      <h3
        id={titleId}
        className="text-sm font-semibold text-neutral-900"
      >
        Add custom device
      </h3>
      {errors._total && (
        <p
          role="alert"
          className="mt-2 rounded bg-red-50 px-2 py-1 text-[11px] text-red-700"
        >
          {errors._total}
        </p>
      )}
      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <div>
          <label
            htmlFor={`${titleId}-name`}
            className="block text-[11px] font-medium text-neutral-700"
          >
            Name
          </label>
          <input
            id={`${titleId}-name`}
            ref={firstFieldRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. Pixel 8 Pro"
            aria-invalid={errors.name !== undefined}
            className="mt-1 h-8 w-full rounded border border-neutral-300 bg-white px-2 text-xs text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-200"
          />
          {errors.name && (
            <p className="mt-1 text-[10px] text-red-600">{errors.name}</p>
          )}
        </div>
        <div className="flex gap-3">
          <div className="flex-1">
            <label
              htmlFor={`${titleId}-width`}
              className="block text-[11px] font-medium text-neutral-700"
            >
              Width (px)
            </label>
            <input
              id={`${titleId}-width`}
              type="number"
              inputMode="numeric"
              value={width}
              onChange={(e) => setWidth(e.target.value)}
              min={100}
              max={4000}
              step={1}
              placeholder="412"
              aria-invalid={errors.width !== undefined}
              className="mt-1 h-8 w-full rounded border border-neutral-300 bg-white px-2 text-xs text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-200"
            />
            {errors.width && (
              <p className="mt-1 text-[10px] text-red-600">{errors.width}</p>
            )}
          </div>
          <div className="flex-1">
            <label
              htmlFor={`${titleId}-height`}
              className="block text-[11px] font-medium text-neutral-700"
            >
              Height (px)
            </label>
            <input
              id={`${titleId}-height`}
              type="number"
              inputMode="numeric"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              min={100}
              max={4000}
              step={1}
              placeholder="915"
              aria-invalid={errors.height !== undefined}
              className="mt-1 h-8 w-full rounded border border-neutral-300 bg-white px-2 text-xs text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-200"
            />
            {errors.height && (
              <p className="mt-1 text-[10px] text-red-600">{errors.height}</p>
            )}
          </div>
        </div>
        <div>
          <label
            htmlFor={`${titleId}-category`}
            className="block text-[11px] font-medium text-neutral-700"
          >
            Category
          </label>
          <select
            id={`${titleId}-category`}
            value={category}
            onChange={(e) => setCategory(e.target.value as DeviceCategory)}
            aria-invalid={errors.category !== undefined}
            className="mt-1 h-8 w-full rounded border border-neutral-300 bg-white px-2 text-xs text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-200"
          >
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          {errors.category && (
            <p className="mt-1 text-[10px] text-red-600">{errors.category}</p>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center rounded-md border border-neutral-300 px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:text-neutral-900"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex h-8 items-center rounded-md bg-neutral-900 px-3 text-xs font-medium text-white transition-colors hover:bg-neutral-800"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
