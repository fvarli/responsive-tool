export type ValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

export type ValidationOptions = {
  allowPrivate?: boolean;
  privateRejectionSuffix?: string;
};

const RFC1918_PATTERNS: readonly RegExp[] = [
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2[0-9]|3[01])\./,
];

const EXACT_PRIVATE_HOSTS: readonly string[] = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
];

// Strip ASCII control characters (U+0000-U+001F and U+007F) that may sneak in
// from pasted text. The RegExp constructor with double-escaped unicode keeps
// the source ASCII-safe.
const CONTROL_CHARS_RE = new RegExp("[\\u0000-\\u001F\\u007F]", "g");
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

function preNormalize(input: string): string {
  let s = input.replace(CONTROL_CHARS_RE, "").trim();
  // Collapse runs of internal whitespace (defensive against pasted artifacts).
  s = s.replace(/\s+/g, "");
  if (!s) return s;
  // Auto-prepend https:// when the user types a bare hostname.
  if (!SCHEME_RE.test(s)) {
    s = `https://${s}`;
  }
  return s;
}

export function isToolRunningLocally(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h.endsWith(".local");
}

export function validateUrl(
  input: string,
  opts?: ValidationOptions,
): ValidationResult {
  const normalized = preNormalize(input);

  if (!normalized) {
    return { ok: false, error: "Enter a URL to preview." };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      ok: false,
      error:
        "That URL doesn't look right. Try something like https://example.com.",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Only http:// and https:// URLs can be previewed.",
    };
  }

  // URL.hostname returns IPv6 wrapped in brackets, e.g. "[::1]".
  const rawHost = parsed.hostname.toLowerCase();
  const hostname =
    rawHost.startsWith("[") && rawHost.endsWith("]")
      ? rawHost.slice(1, -1)
      : rawHost;

  if (!opts?.allowPrivate) {
    const privateRejection = (error: string): ValidationResult => ({
      ok: false,
      error: opts?.privateRejectionSuffix
        ? `${error} ${opts.privateRejectionSuffix}`
        : error,
    });

    if (EXACT_PRIVATE_HOSTS.includes(hostname)) {
      return privateRejection(
        "Localhost and loopback addresses can't be embedded. Deploy to a public URL first.",
      );
    }

    if (hostname.endsWith(".local")) {
      return privateRejection(
        ".local domains can't be embedded. Deploy to a public URL first.",
      );
    }

    // Link-local: IPv4 169.254.0.0/16 and IPv6 fe80::/10.
    if (/^169\.254\./.test(hostname) || hostname.startsWith("fe80:")) {
      return privateRejection(
        "Link-local addresses can't be embedded. Deploy to a public URL first.",
      );
    }

    if (RFC1918_PATTERNS.some((re) => re.test(hostname))) {
      return privateRejection(
        "Private network addresses can't be embedded. Deploy to a public URL first.",
      );
    }
  }

  return { ok: true, url: parsed.toString() };
}

export function validateUrlForCurrentEnvironment(
  input: string,
): ValidationResult {
  const allowPrivate = isToolRunningLocally();
  return validateUrl(input, {
    allowPrivate,
    privateRejectionSuffix: allowPrivate
      ? undefined
      : "To preview localhost, run Responsive Tool locally — see docs/LOCAL_DEV.md.",
  });
}
