export type ValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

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

export function validateUrl(input: string): ValidationResult {
  const trimmed = input.trim();

  if (!trimmed) {
    return { ok: false, error: "Please enter a URL." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "That doesn't look like a valid URL. Try https://example.com",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Only http:// and https:// URLs are supported.",
    };
  }

  // URL.hostname returns IPv6 wrapped in brackets, e.g. "[::1]"
  const rawHost = parsed.hostname.toLowerCase();
  const hostname =
    rawHost.startsWith("[") && rawHost.endsWith("]")
      ? rawHost.slice(1, -1)
      : rawHost;

  if (EXACT_PRIVATE_HOSTS.includes(hostname)) {
    return {
      ok: false,
      error:
        "Localhost and loopback addresses can't be previewed. Use a public URL.",
    };
  }

  if (hostname.endsWith(".local")) {
    return {
      ok: false,
      error: ".local domains can't be previewed. Use a public URL.",
    };
  }

  if (RFC1918_PATTERNS.some((re) => re.test(hostname))) {
    return {
      ok: false,
      error:
        "Private network addresses can't be previewed. Use a public URL.",
    };
  }

  return { ok: true, url: parsed.toString() };
}
