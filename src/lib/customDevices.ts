import type { Device, DeviceCategory } from "./devices";

export const MAX_CUSTOM_DEVICES = 20;

export type CustomDeviceInput = {
  name: string;
  width: number;
  height: number;
  category: DeviceCategory;
};

export type FieldErrors = Partial<
  Record<keyof CustomDeviceInput | "_total", string>
>;

export type AddCustomDeviceResult =
  | { ok: true; device: Device }
  | { ok: false; errors: FieldErrors };

const STORAGE_KEY = "responsive-tool:custom-devices:v1";
const NAME_MIN = 1;
const NAME_MAX = 40;
const DIM_MIN = 100;
const DIM_MAX = 4000;
const VALID_CATEGORIES: readonly DeviceCategory[] = [
  "mobile",
  "tablet",
  "desktop",
];

type Listener = () => void;
type StoredState = {
  version: 1;
  devices: Device[];
};

const EMPTY: readonly Device[] = Object.freeze([]);

const listeners = new Set<Listener>();
let snapshot: readonly Device[] = EMPTY;
let initialized = false;

function readFromStorage(): readonly Device[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      (parsed as { version?: unknown }).version !== 1 ||
      !Array.isArray((parsed as { devices?: unknown }).devices)
    ) {
      return EMPTY;
    }
    const rawDevices = (parsed as { devices: unknown[] }).devices;
    const devices: Device[] = [];
    for (const d of rawDevices) {
      if (
        typeof d === "object" &&
        d !== null &&
        typeof (d as Device).id === "string" &&
        typeof (d as Device).name === "string" &&
        typeof (d as Device).width === "number" &&
        typeof (d as Device).height === "number" &&
        VALID_CATEGORIES.includes((d as Device).category) &&
        ((d as Device).orientation === "portrait" ||
          (d as Device).orientation === "landscape") &&
        (d as Device).source === "custom"
      ) {
        devices.push({
          id: (d as Device).id,
          name: (d as Device).name,
          width: (d as Device).width,
          height: (d as Device).height,
          category: (d as Device).category,
          orientation: (d as Device).orientation,
          source: "custom",
        });
        if (devices.length >= MAX_CUSTOM_DEVICES) break;
      }
    }
    return Object.freeze(devices);
  } catch {
    return EMPTY;
  }
}

function writeToStorage(devices: readonly Device[]): void {
  if (typeof window === "undefined") return;
  try {
    const state: StoredState = {
      version: 1,
      devices: [...devices],
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota or storage disabled — silent fallback.
  }
}

function ensureInitialized(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  snapshot = readFromStorage();
}

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribeCustomDevices(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCustomDevicesSnapshot(): readonly Device[] {
  ensureInitialized();
  return snapshot;
}

export function getCustomDevicesServerSnapshot(): readonly Device[] {
  return EMPTY;
}

function generateCustomId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `custom:${crypto.randomUUID()}`;
  }
  return `custom:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function validateCustomDeviceInput(
  input: CustomDeviceInput,
  allExisting: readonly Device[],
  customCount: number,
): FieldErrors {
  const errors: FieldErrors = {};

  const trimmedName = input.name.trim();
  if (trimmedName.length < NAME_MIN) {
    errors.name = "Name is required.";
  } else if (trimmedName.length > NAME_MAX) {
    errors.name = "Name must be 40 characters or fewer.";
  } else {
    const nameLower = trimmedName.toLowerCase();
    const collides = allExisting.some(
      (d) => d.name.trim().toLowerCase() === nameLower,
    );
    if (collides) {
      errors.name = "A device with that name already exists.";
    }
  }

  if (
    !Number.isInteger(input.width) ||
    input.width < DIM_MIN ||
    input.width > DIM_MAX
  ) {
    errors.width = `Width must be an integer between ${DIM_MIN} and ${DIM_MAX}.`;
  }
  if (
    !Number.isInteger(input.height) ||
    input.height < DIM_MIN ||
    input.height > DIM_MAX
  ) {
    errors.height = `Height must be an integer between ${DIM_MIN} and ${DIM_MAX}.`;
  }

  if (!VALID_CATEGORIES.includes(input.category)) {
    errors.category = "Pick a category.";
  }

  if (customCount >= MAX_CUSTOM_DEVICES) {
    errors._total = `Maximum ${MAX_CUSTOM_DEVICES} custom devices reached. Delete one to add another.`;
  }

  return errors;
}

export function addCustomDevice(
  input: CustomDeviceInput,
  builtins: readonly Device[],
): AddCustomDeviceResult {
  ensureInitialized();
  const allExisting = [...builtins, ...snapshot];
  const errors = validateCustomDeviceInput(input, allExisting, snapshot.length);
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const trimmedName = input.name.trim();
  const device: Device = {
    id: generateCustomId(),
    name: trimmedName,
    width: input.width,
    height: input.height,
    category: input.category,
    orientation: input.height > input.width ? "portrait" : "landscape",
    source: "custom",
  };

  snapshot = Object.freeze([...snapshot, device]);
  writeToStorage(snapshot);
  notify();
  return { ok: true, device };
}

export function deleteCustomDevice(id: string): void {
  ensureInitialized();
  if (!snapshot.some((d) => d.id === id)) return;
  snapshot = Object.freeze(snapshot.filter((d) => d.id !== id));
  writeToStorage(snapshot);
  notify();
}
