// ────────────────────────────────────────────────────────────────────────────
// Storage entry point — selects the active backend at module load time.
// Single line for the rest of the codebase:
//
//   import { storage } from "@/lib/storage"
//   const result = await storage.put({ path, data })
//
// Selection:
//   1. R2 / any S3-compatible bucket if R2_* env vars are present
//   2. Local disk under STORAGE_DIR (the Community Edition default)
//   3. None, only when STORAGE_DRIVER=none
// ────────────────────────────────────────────────────────────────────────────

import type { StorageBackend } from "./types"
import { r2Backend }   from "./r2-backend"
import { localBackend } from "./local-backend"

const NONE_BACKEND: StorageBackend = {
  id: "none",
  configured: () => false,
  put: async () => null,
  get: async () => null,
}

function pickBackend(): StorageBackend {
  if (r2Backend.configured()) return r2Backend
  if (localBackend.configured()) return localBackend
  return NONE_BACKEND
}

/**
 * The active storage backend, chosen per call rather than at module load.
 *
 * This used to be `export const storage = pickBackend()`, which froze the
 * choice the first time anything imported this file. That was never what broke
 * UI Screens in production — under Docker the environment is complete before
 * any module loads, so the frozen value was the right one. The real cause was
 * plainer: the bucket was spelled R2_BUCKET_NAME and this backend only read
 * R2_BUCKET (see ./r2-env).
 *
 * It is still resolved per call, because a frozen `configured() === false` is
 * a bad failure mode whatever puts it there: it cannot recover, and it reports
 * a configuration problem that may no longer exist. Resolving on each access
 * costs a handful of property reads; the S3 client underneath is still built
 * once and cached (see r2-backend getClient).
 */
export const storage: StorageBackend = {
  get id() { return pickBackend().id },
  configured: () => pickBackend().configured(),
  put: (opts) => pickBackend().put(opts),
  get: (path) => pickBackend().get(path),
}

// Re-export shared types so callers can `import type { ... } from "@/lib/storage"`.
export type { StorageBackend, PutOptions, PutResult, StorageData } from "./types"

/** Which R2 requirements are unmet, by name, and the full names-only report.
 *  Lets a route tell the operator what to set — and lets the admin health page
 *  show which spelling of the bucket this deployment actually has. */
export { missingR2Env, r2EnvReport, r2Bucket } from "./r2-backend"
export type { R2EnvRow } from "./r2-env"
