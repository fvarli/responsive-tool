import type { Device, DeviceCategory } from "./devices";

export const SHARE_STATE_VERSION = 1;
export const MAX_SHARE_URL_BYTES = 2048;

const VALID_CATEGORIES: readonly DeviceCategory[] = [
  "mobile",
  "tablet",
  "desktop",
];

// Tuple form: [id, name, width, height, category]. Orientation is auto-derived.
export type GuestDeviceTuple = [
  string,
  string,
  number,
  number,
  DeviceCategory,
];

export type ShareState = {
  v: 1;
  u?: string;
  d?: string[];
  c?: GuestDeviceTuple[];
  z?: Record<string, number>;
};

function toUrlSafeBase64(s: string): string {
  return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromUrlSafeBase64(s: string): string {
  let str = s.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4 !== 0) str += "=";
  return str;
}

export function encodeShareState(state: ShareState): string {
  const json = JSON.stringify(state);
  if (typeof btoa !== "undefined") {
    return toUrlSafeBase64(btoa(unescape(encodeURIComponent(json))));
  }
  // Node fallback (defensive; never reached in the browser).
  return toUrlSafeBase64(
    Buffer.from(json, "utf-8").toString("base64"),
  );
}

export function decodeShareState(payload: string): ShareState | null {
  if (!payload) return null;
  let json: string;
  try {
    if (typeof atob !== "undefined") {
      json = decodeURIComponent(escape(atob(fromUrlSafeBase64(payload))));
    } else {
      json = Buffer.from(fromUrlSafeBase64(payload), "base64").toString(
        "utf-8",
      );
    }
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return validateShareState(parsed);
}

function validateShareState(parsed: unknown): ShareState | null {
  if (typeof parsed !== "object" || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;
  if (obj.v !== SHARE_STATE_VERSION) return null;

  const out: ShareState = { v: SHARE_STATE_VERSION };

  if (typeof obj.u === "string" && obj.u.length > 0) {
    out.u = obj.u;
  }

  if (Array.isArray(obj.d)) {
    const ids = obj.d.filter(
      (x): x is string => typeof x === "string" && x.length > 0,
    );
    if (ids.length > 0) out.d = ids;
  }

  if (Array.isArray(obj.c)) {
    const customs: GuestDeviceTuple[] = [];
    for (const item of obj.c) {
      if (
        Array.isArray(item) &&
        item.length === 5 &&
        typeof item[0] === "string" &&
        typeof item[1] === "string" &&
        Number.isInteger(item[2]) &&
        item[2] >= 100 &&
        item[2] <= 4000 &&
        Number.isInteger(item[3]) &&
        item[3] >= 100 &&
        item[3] <= 4000 &&
        typeof item[4] === "string" &&
        VALID_CATEGORIES.includes(item[4] as DeviceCategory)
      ) {
        customs.push([
          item[0],
          item[1],
          item[2],
          item[3],
          item[4] as DeviceCategory,
        ]);
      }
    }
    if (customs.length > 0) out.c = customs;
  }

  if (
    typeof obj.z === "object" &&
    obj.z !== null &&
    !Array.isArray(obj.z)
  ) {
    const zRaw = obj.z as Record<string, unknown>;
    const z: Record<string, number> = {};
    for (const [k, v] of Object.entries(zRaw)) {
      if (
        typeof v === "number" &&
        Number.isInteger(v) &&
        v >= 25 &&
        v <= 200
      ) {
        z[k] = v;
      }
    }
    if (Object.keys(z).length > 0) out.z = z;
  }

  return out;
}

export function readShareStateFromUrl(): ShareState | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const s = params.get("s");
  if (!s) return null;
  return decodeShareState(s);
}

export type BuildShareStateInput = {
  url: string | null;
  activeDeviceIds: ReadonlySet<string>;
  // The merged custom set (persisted + guest). buildShareState only emits
  // those whose id appears in activeDeviceIds, so the recipient gets exactly
  // what they need to recreate the visible workspace.
  customDevices: readonly Device[];
  // deviceId -> scale (0.25-2.0). null/undefined entries are skipped.
  zoomScalesByDeviceId: ReadonlyMap<string, number | null>;
};

export function buildShareState(input: BuildShareStateInput): ShareState {
  const state: ShareState = { v: SHARE_STATE_VERSION };

  if (input.url) state.u = input.url;

  if (input.activeDeviceIds.size > 0) {
    state.d = Array.from(input.activeDeviceIds);
  }

  const activeCustoms = input.customDevices.filter(
    (d) =>
      d.source === "custom" &&
      d.id.startsWith("custom:") &&
      input.activeDeviceIds.has(d.id),
  );
  if (activeCustoms.length > 0) {
    state.c = activeCustoms.map((d) => [
      d.id,
      d.name,
      d.width,
      d.height,
      d.category,
    ]);
  }

  const z: Record<string, number> = {};
  for (const [id, scale] of input.zoomScalesByDeviceId) {
    if (scale === null || scale === undefined) continue;
    if (!input.activeDeviceIds.has(id)) continue;
    const percent = Math.round(scale * 100);
    if (percent >= 25 && percent <= 200) z[id] = percent;
  }
  if (Object.keys(z).length > 0) state.z = z;

  return state;
}

export function buildShareUrl(
  state: ShareState,
  baseOrigin: string,
): string {
  const payload = encodeShareState(state);
  return `${baseOrigin}/app?s=${payload}`;
}

export function shareUrlByteLength(url: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(url).length;
  }
  return url.length;
}
