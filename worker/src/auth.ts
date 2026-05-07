// HMAC verification for gateway -> worker requests.
//
// Canonical string format (must match docs/PHASE_3B_NOTES.md verbatim):
//
//   <METHOD>\n<PATH>\n<TIMESTAMP_MS>\n<BODY_SHA256_HEX>
//
// - METHOD: uppercase ASCII (POST | GET | DELETE)
// - PATH: leading slash, no query string, no fragment
// - TIMESTAMP_MS: decimal unix milliseconds as string
// - BODY_SHA256_HEX: lowercase hex SHA-256 of the raw request body bytes
//   (empty body uses SHA-256 of zero bytes)
//
// Skew tolerance: 60 s in either direction.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import type { Result } from "./types";

export const SKEW_TOLERANCE_MS = 60_000;

export const EMPTY_BODY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

export type AuthError = {
  code:
    | "missing_authorization"
    | "missing_timestamp"
    | "missing_signature"
    | "bad_timestamp"
    | "stale_timestamp"
    | "bad_signature";
  message: string;
};

export type AuthInputs = {
  method: string;
  path: string;
  authorizationHeader: string | undefined;
  timestampHeader: string | undefined;
  signatureHeader: string | undefined;
  rawBody: Buffer;
  sharedSecret: string;
  nowMs?: number;
};

export function buildCanonicalString(
  method: string,
  path: string,
  timestampMs: string,
  bodySha256Hex: string,
): string {
  return [method.toUpperCase(), path, timestampMs, bodySha256Hex].join("\n");
}

export function sha256Hex(buffer: Buffer): string {
  if (buffer.length === 0) return EMPTY_BODY_SHA256;
  return createHash("sha256").update(buffer).digest("hex");
}

export function signRequest(
  secret: string,
  method: string,
  path: string,
  timestampMs: string,
  rawBody: Buffer,
): string {
  const canonical = buildCanonicalString(
    method,
    path,
    timestampMs,
    sha256Hex(rawBody),
  );
  return createHmac("sha256", secret).update(canonical).digest("hex");
}

export function verifyRequest(
  inputs: AuthInputs,
): Result<true, AuthError> {
  const auth = inputs.authorizationHeader;
  if (!auth || !auth.toLowerCase().startsWith("bearer ")) {
    return {
      ok: false,
      error: {
        code: "missing_authorization",
        message: "Authorization: Bearer header required.",
      },
    };
  }
  const presentedSecret = auth.slice("bearer ".length).trim();
  if (
    presentedSecret.length !== inputs.sharedSecret.length ||
    !timingSafeEqual(
      Buffer.from(presentedSecret),
      Buffer.from(inputs.sharedSecret),
    )
  ) {
    return {
      ok: false,
      error: {
        code: "bad_signature",
        message: "Bearer secret does not match.",
      },
    };
  }

  const ts = inputs.timestampHeader;
  if (!ts) {
    return {
      ok: false,
      error: {
        code: "missing_timestamp",
        message: "X-Timestamp header required.",
      },
    };
  }
  const tsMs = Number.parseInt(ts, 10);
  if (!Number.isFinite(tsMs) || String(tsMs) !== ts.trim()) {
    return {
      ok: false,
      error: {
        code: "bad_timestamp",
        message: "X-Timestamp must be unix milliseconds.",
      },
    };
  }

  const now = inputs.nowMs ?? Date.now();
  if (Math.abs(now - tsMs) > SKEW_TOLERANCE_MS) {
    return {
      ok: false,
      error: {
        code: "stale_timestamp",
        message: `Timestamp skew exceeds ${SKEW_TOLERANCE_MS}ms.`,
      },
    };
  }

  const sig = inputs.signatureHeader;
  if (!sig) {
    return {
      ok: false,
      error: {
        code: "missing_signature",
        message: "X-Signature header required.",
      },
    };
  }

  const expected = signRequest(
    inputs.sharedSecret,
    inputs.method,
    inputs.path,
    ts,
    inputs.rawBody,
  );

  if (
    expected.length !== sig.length ||
    !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sig, "hex"))
  ) {
    return {
      ok: false,
      error: {
        code: "bad_signature",
        message: "X-Signature does not match canonical string.",
      },
    };
  }

  return { ok: true, value: true };
}
