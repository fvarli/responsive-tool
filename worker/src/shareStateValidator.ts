// Narrows `unknown` request bodies to a typed ShareState + CaptureFormat.
// Mirrors the validation in src/lib/shareState.ts but runs server-side and
// returns a Result-style discriminated union rather than throwing.

import type {
  CaptureFormat,
  DeviceCategory,
  GuestDeviceTuple,
  Result,
  ShareState,
} from "./types";

const VALID_CATEGORIES: readonly DeviceCategory[] = [
  "mobile",
  "tablet",
  "desktop",
];

const VALID_FORMATS: readonly CaptureFormat[] = ["individual"];

export type CaptureRequestBody = {
  shareState: ShareState;
  format: CaptureFormat;
};

export type CaptureRequestParseError = {
  code:
    | "invalid_body"
    | "invalid_share_state"
    | "invalid_format"
    | "too_many_frames";
  message: string;
};

export type ParseCaptureRequestOptions = {
  maxBatchFrames: number;
};

export function parseCaptureRequest(
  raw: unknown,
  options: ParseCaptureRequestOptions,
): Result<CaptureRequestBody, CaptureRequestParseError> {
  if (typeof raw !== "object" || raw === null) {
    return {
      ok: false,
      error: { code: "invalid_body", message: "Body must be a JSON object." },
    };
  }
  const obj = raw as Record<string, unknown>;

  const shareStateResult = parseShareState(obj.shareState);
  if (!shareStateResult.ok) {
    return {
      ok: false,
      error: {
        code: "invalid_share_state",
        message: shareStateResult.error,
      },
    };
  }

  const frameCount = shareStateResult.value.d?.length ?? 0;
  if (frameCount > options.maxBatchFrames) {
    return {
      ok: false,
      error: {
        code: "too_many_frames",
        message: `shareState.d contains ${frameCount} frames; max is ${options.maxBatchFrames}.`,
      },
    };
  }

  const format = parseFormat(obj.format);
  if (format === null) {
    return {
      ok: false,
      error: {
        code: "invalid_format",
        message: `format must be one of: ${VALID_FORMATS.join(", ")}`,
      },
    };
  }

  return {
    ok: true,
    value: { shareState: shareStateResult.value, format },
  };
}

function parseFormat(raw: unknown): CaptureFormat | null {
  if (typeof raw !== "string") return null;
  return VALID_FORMATS.includes(raw as CaptureFormat)
    ? (raw as CaptureFormat)
    : null;
}

function parseShareState(raw: unknown): Result<ShareState, string> {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "shareState must be an object." };
  }
  const obj = raw as Record<string, unknown>;

  if (obj.v !== 1) {
    return { ok: false, error: "shareState.v must equal 1." };
  }

  const out: ShareState = { v: 1 };

  if (obj.u !== undefined) {
    if (typeof obj.u !== "string" || obj.u.length === 0) {
      return { ok: false, error: "shareState.u must be a non-empty string." };
    }
    out.u = obj.u;
  }

  if (obj.d !== undefined) {
    if (!Array.isArray(obj.d)) {
      return { ok: false, error: "shareState.d must be an array of strings." };
    }
    const ids: string[] = [];
    for (const item of obj.d) {
      if (typeof item !== "string" || item.length === 0) {
        return {
          ok: false,
          error: "shareState.d entries must be non-empty strings.",
        };
      }
      ids.push(item);
    }
    if (ids.length > 0) out.d = ids;
  }

  if (obj.c !== undefined) {
    if (!Array.isArray(obj.c)) {
      return { ok: false, error: "shareState.c must be an array of tuples." };
    }
    const customs: GuestDeviceTuple[] = [];
    for (const item of obj.c) {
      const parsed = parseGuestTuple(item);
      if (!parsed) {
        return {
          ok: false,
          error:
            "shareState.c entries must be [id, name, width, height, category] with width/height in [100, 4000].",
        };
      }
      customs.push(parsed);
    }
    if (customs.length > 0) out.c = customs;
  }

  if (obj.z !== undefined) {
    if (typeof obj.z !== "object" || obj.z === null || Array.isArray(obj.z)) {
      return {
        ok: false,
        error: "shareState.z must be an object of integer percents.",
      };
    }
    const z: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj.z as Record<string, unknown>)) {
      if (
        typeof v !== "number" ||
        !Number.isInteger(v) ||
        v < 25 ||
        v > 200
      ) {
        return {
          ok: false,
          error:
            "shareState.z values must be integers in [25, 200] (zoom percent).",
        };
      }
      z[k] = v;
    }
    if (Object.keys(z).length > 0) out.z = z;
  }

  return { ok: true, value: out };
}

function parseGuestTuple(raw: unknown): GuestDeviceTuple | null {
  if (!Array.isArray(raw) || raw.length !== 5) return null;
  const [id, name, width, height, category] = raw;
  if (typeof id !== "string" || id.length === 0) return null;
  if (typeof name !== "string" || name.length === 0) return null;
  if (
    typeof width !== "number" ||
    !Number.isInteger(width) ||
    width < 100 ||
    width > 4000
  ) {
    return null;
  }
  if (
    typeof height !== "number" ||
    !Number.isInteger(height) ||
    height < 100 ||
    height > 4000
  ) {
    return null;
  }
  if (
    typeof category !== "string" ||
    !VALID_CATEGORIES.includes(category as DeviceCategory)
  ) {
    return null;
  }
  return [id, name, width, height, category as DeviceCategory];
}
