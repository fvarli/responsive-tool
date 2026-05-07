// Frontend URL validation. The pure validation core lives in
// `shared/urlValidation.core.ts` so the worker (Phase 3B) and the browser can
// both run the same SSRF rejection list. This file re-exports the core and
// adds the browser-only helpers that depend on `window`.

export type {
  ValidationResult,
  ValidationOptions,
} from "@shared/urlValidation.core";

import {
  validateUrl,
  type ValidationResult,
} from "@shared/urlValidation.core";

export { validateUrl };

export function isToolRunningLocally(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h.endsWith(".local");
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
