// Per-job capture logic. Phase 3B is single-device only: we read the first
// id from shareState.d, look up its viewport (built-in or guest custom),
// drive Playwright, upload PNG to R2, and return one JobResult.

import { newContext } from "./browser";
import { findBuiltinDevice } from "./devices";
import { captureKey, type R2Client } from "./r2";
import type {
  CaptureFormat,
  GuestDeviceTuple,
  JobResult,
  ShareState,
} from "./types";

export type CaptureInputs = {
  jobId: string;
  shareState: ShareState;
  format: CaptureFormat;
  navTimeoutMs: number;
  totalTimeoutMs: number;
  r2: R2Client;
};

export type CaptureFailure = {
  code:
    | "no_url"
    | "no_device"
    | "unknown_device"
    | "navigation_timeout"
    | "navigation_failed"
    | "screenshot_failed"
    | "upload_failed";
  message: string;
};

export type CaptureOutcome =
  | { ok: true; result: JobResult }
  | { ok: false; error: CaptureFailure };

type Viewport = { id: string; width: number; height: number };

function resolveViewport(
  shareState: ShareState,
): Viewport | { error: CaptureFailure } {
  const ids = shareState.d ?? [];
  const id = ids[0];
  if (!id) {
    return {
      error: {
        code: "no_device",
        message: "shareState.d must contain at least one device id.",
      },
    };
  }
  const builtin = findBuiltinDevice(id);
  if (builtin) {
    return { id, width: builtin.width, height: builtin.height };
  }
  const guest = (shareState.c ?? []).find(
    (tuple: GuestDeviceTuple) => tuple[0] === id,
  );
  if (guest) {
    return { id, width: guest[2], height: guest[3] };
  }
  return {
    error: {
      code: "unknown_device",
      message: `Device id "${id}" is neither a built-in nor a guest custom in shareState.c.`,
    },
  };
}

export async function runCapture(
  inputs: CaptureInputs,
): Promise<CaptureOutcome> {
  const { jobId, shareState, navTimeoutMs, totalTimeoutMs, r2 } = inputs;

  const url = shareState.u;
  if (!url) {
    return {
      ok: false,
      error: { code: "no_url", message: "shareState.u is required." },
    };
  }

  const viewportOrError = resolveViewport(shareState);
  if ("error" in viewportOrError) {
    return { ok: false, error: viewportOrError.error };
  }
  const viewport = viewportOrError;

  const totalDeadline = Date.now() + totalTimeoutMs;
  const context = await newContext({
    viewport: { width: viewport.width, height: viewport.height },
  });

  try {
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(navTimeoutMs);

    try {
      await page.goto(url, { waitUntil: "load", timeout: navTimeoutMs });
    } catch (err) {
      const code = isTimeoutError(err) ? "navigation_timeout" : "navigation_failed";
      return {
        ok: false,
        error: { code, message: errorMessage(err) },
      };
    }

    if (Date.now() > totalDeadline) {
      return {
        ok: false,
        error: {
          code: "navigation_timeout",
          message: "Total job budget exceeded after navigation.",
        },
      };
    }

    const remainingMs = Math.max(1, totalDeadline - Date.now());
    const zoomPercent = (shareState.z ?? {})[viewport.id];
    if (zoomPercent && zoomPercent > 0 && zoomPercent !== 100) {
      const zoomFactor = zoomPercent / 100;
      try {
        await page.evaluate(
          (z: number) => {
            (document.documentElement.style as CSSStyleDeclaration).setProperty(
              "zoom",
              String(z),
            );
          },
          zoomFactor,
        );
      } catch {
        // Non-fatal: zoom is a visual hint, capture proceeds at viewport size.
      }
    }

    let buffer: Buffer;
    try {
      buffer = await page.screenshot({
        type: "png",
        fullPage: false,
        timeout: Math.min(remainingMs, 15_000),
      });
    } catch (err) {
      return {
        ok: false,
        error: {
          code: "screenshot_failed",
          message: errorMessage(err),
        },
      };
    }

    const key = captureKey(jobId, viewport.id);
    try {
      await r2.upload(key, buffer, "image/png");
    } catch (err) {
      return {
        ok: false,
        error: { code: "upload_failed", message: errorMessage(err) },
      };
    }

    let signedUrl: string;
    try {
      signedUrl = await r2.signUrl(key);
    } catch (err) {
      return {
        ok: false,
        error: { code: "upload_failed", message: errorMessage(err) },
      };
    }

    return {
      ok: true,
      result: {
        deviceId: viewport.id,
        width: viewport.width,
        height: viewport.height,
        signedUrl,
        sizeBytes: buffer.byteLength,
      },
    };
  } finally {
    await context.close().catch(() => {
      // Best-effort cleanup; the singleton browser stays alive.
    });
  }
}

function isTimeoutError(err: unknown): boolean {
  if (err instanceof Error) {
    return /timeout/i.test(err.message);
  }
  return false;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
