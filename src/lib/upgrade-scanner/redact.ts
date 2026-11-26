// Field-level redactor. Walks any object and replaces values whose KEY
// matches the field denylist with the sentinel "[REDACTED]". Used as a
// belt-and-suspenders pass before any API response is even read into a
// derived fact — even if a provider returns an unexpected secret-shaped
// field, we never look at the value.
//
// The redactor records every redaction in a ScanLogEntry array so the
// user can see exactly what was touched.

import { isFieldBlocked } from "./denylist"
import type { ProviderId, ScanLogEntry } from "./types"

const REDACTED = "[REDACTED]"

export function redact<T = unknown>(
  value:    T,
  provider: ProviderId,
  log:      ScanLogEntry[],
  pathHint: string = "",
): T {
  return walk(value, provider, log, pathHint) as T
}

function walk(
  v:        unknown,
  provider: ProviderId,
  log:      ScanLogEntry[],
  path:     string,
): unknown {
  if (v === null || v === undefined) return v
  if (typeof v !== "object") return v
  if (Array.isArray(v)) {
    return v.map((item, i) => walk(item, provider, log, `${path}[${i}]`))
  }
  const out: Record<string, unknown> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    const childPath = path ? `${path}.${k}` : k
    const match = isFieldBlocked(k)
    if (match.blocked) {
      out[k] = REDACTED
      log.push({
        ts:       new Date().toISOString(),
        provider,
        target:   `field:${childPath}`,
        action:   "redact",
        reason:   match.rule ?? "field-name pattern",
      })
      continue
    }
    out[k] = walk(val, provider, log, childPath)
  }
  return out
}

// Convenience: redact AND return the redacted object plus a count, so
// callers can assert "the response had N secret-shaped fields and they
// were all redacted before we did anything else with it."
export function redactWithCount<T = unknown>(
  value:    T,
  provider: ProviderId,
  log:      ScanLogEntry[],
): { value: T; redactedCount: number } {
  const before = log.length
  const out = redact(value, provider, log)
  return { value: out, redactedCount: log.length - before }
}
