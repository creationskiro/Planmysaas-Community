// Helpers for building structured ScanLogEntry arrays. Centralised so
// every provider scanner emits log entries in the same shape — which is
// what lets the user-facing audit log be a single sortable, filterable
// table.

import type { ProviderId, ScanAction, ScanLogEntry } from "./types"

export function logRead(
  log:      ScanLogEntry[],
  provider: ProviderId,
  target:   string,
): void {
  log.push({ ts: new Date().toISOString(), provider, target, action: "read" })
}

export function logSkip(
  log:      ScanLogEntry[],
  provider: ProviderId,
  target:   string,
  reason:   string,
): void {
  log.push({ ts: new Date().toISOString(), provider, target, action: "skip", reason })
}

export function logError(
  log:      ScanLogEntry[],
  provider: ProviderId,
  target:   string,
  reason:   string,
): void {
  log.push({ ts: new Date().toISOString(), provider, target, action: "error", reason })
}

export function summariseLog(log: ScanLogEntry[]): Record<ScanAction, number> {
  const counts: Record<ScanAction, number> = { read: 0, skip: 0, redact: 0, error: 0 }
  for (const e of log) counts[e.action]++
  return counts
}
