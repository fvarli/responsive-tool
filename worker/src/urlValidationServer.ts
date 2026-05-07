// Server-side URL validation. Imports the *same* pure core that the frontend
// uses, so the SSRF rejection list cannot drift between gateway and worker.
// `allowPrivate` is always false on the worker — the worker is never the
// "running locally" environment from the user's point of view.

export {
  validateUrl,
  type ValidationOptions,
  type ValidationResult,
} from "../../shared/urlValidation.core";
