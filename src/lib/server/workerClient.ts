// HMAC-signed proxy client for the API gateway -> worker leg.
//
// Canonical string format (must match docs/PHASE_3B_NOTES.md verbatim):
//
//   <METHOD>\n<PATH>\n<TIMESTAMP_MS>\n<BODY_SHA256_HEX>
//
// - METHOD: uppercase ASCII (POST | GET | DELETE)
// - PATH: leading slash, no query string, no fragment
// - TIMESTAMP_MS: decimal unix milliseconds as string
// - BODY_SHA256_HEX: lowercase hex SHA-256 of raw request body bytes
//   (empty body uses SHA-256 of zero bytes)

import { createHash, createHmac } from "node:crypto";

export const EMPTY_BODY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

export type WorkerCallResult = {
  status: number;
  body: unknown;
};

function sha256Hex(buf: Buffer): string {
  if (buf.length === 0) return EMPTY_BODY_SHA256;
  return createHash("sha256").update(buf).digest("hex");
}

function buildCanonicalString(
  method: string,
  path: string,
  timestampMs: string,
  bodySha256Hex: string,
): string {
  return [method.toUpperCase(), path, timestampMs, bodySha256Hex].join("\n");
}

function sign(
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

export type CallOptions = {
  workerApiUrl: string;
  workerSecret: string;
  method: "POST" | "GET" | "DELETE";
  path: string;
  body?: unknown;
  signal?: AbortSignal;
};

export async function callWorker(
  options: CallOptions,
): Promise<WorkerCallResult> {
  const url = new URL(options.path, options.workerApiUrl);
  const method = options.method;
  const rawBody =
    options.body === undefined
      ? Buffer.alloc(0)
      : Buffer.from(JSON.stringify(options.body), "utf8");
  const timestamp = Date.now().toString();
  const signature = sign(
    options.workerSecret,
    method,
    options.path,
    timestamp,
    rawBody,
  );

  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.workerSecret}`,
    "X-Timestamp": timestamp,
    "X-Signature": signature,
  };
  const init: RequestInit = {
    method,
    headers,
  };
  if (rawBody.length > 0) {
    headers["Content-Type"] = "application/json";
    init.body = rawBody;
  }
  if (options.signal) {
    init.signal = options.signal;
  }

  const response = await fetch(url.toString(), init);
  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed };
}
