// Upgrade Scanner — public entry point.
//
// This module is the trust foundation for PlanMySaaS Upgrade Mode. It:
//
//   1. Reads ONLY high-level metadata from connected providers (GitHub,
//      and optionally a sandboxed URL probe of the user's live product)
//      via allowlisted paths and explicit API surfaces.
//   2. Routes every read through `isPathBlocked` and field-level
//      redaction; secrets, env values, logs, and source code never
//      cross this module's boundary.
//   3. Records every read/skip/redact decision in a structured
//      ScanLogEntry array that the user can inspect live and after.
//
// 2026-05-16 — Vercel provider removed. PlanMySaaS migrated off Vercel to
// Coolify (2026-05-05); the Vercel OAuth surface is stale legacy. Deploy /
// hosting facts that used to come from Vercel are now derived from GitHub
// (Dockerfile / CI config / framework detection) and an optional URL probe.
// Pre-removal artifacts archived at _local-archive/vercel-removal-2026-05-16/.
//
// This file (and the entire `upgrade-scanner/` directory) is intended
// to be open-sourced as a stand-alone npm package so that anyone can
// audit the security boundary. NEVER import private app code here.

import { scanGitHub } from "./providers/github"
import { probeUrl, type UrlProbeInput } from "./providers/url-probe"
import { summariseLog } from "./scan-log"
import type {
  GitHubClient,
  ProviderFact,
  ScanLogEntry,
  ScanResult,
  ScanStatus,
} from "./types"

export * from "./types"
export { isPathBlocked, isFieldBlocked, BLOCKED_PATH_PATTERNS, BLOCKED_FIELD_PATTERNS } from "./denylist"
export { redact, redactWithCount } from "./redact"
export { summariseLog } from "./scan-log"
export { probeUrl } from "./providers/url-probe"

export interface ScanInput {
  github?: GitHubClient
  // Optional live-product URL probe (Stage G.3, added 2026-05-16). Cheap
  // single HTTP request; reads only headers + first 64KB of HTML. See
  // providers/url-probe.ts for the precise surface limits.
  urlProbe?: UrlProbeInput
}

export async function runScan(input: ScanInput): Promise<ScanResult> {
  const log:    ScanLogEntry[] = []
  const facts:  ProviderFact[] = []
  const errors: string[]       = []
  const startedAt = new Date().toISOString()

  if (input.github) {
    try {
      const f = await scanGitHub(input.github, log)
      if (f) facts.push({ provider: "github", facts: f })
      else errors.push("GitHub scan returned no facts")
    } catch (e: any) {
      errors.push(`GitHub scan threw: ${sanitiseErrorMessage(e?.message)}`)
    }
  }

  if (input.urlProbe) {
    try {
      const f = await probeUrl(input.urlProbe, log)
      if (f) facts.push({ provider: "url-probe", facts: f })
      // probeUrl logs its own error reason when it returns null, so we
      // don't double-emit here. URL probe failures should not poison the
      // overall scan status when GitHub succeeded — keep them informational.
    } catch (e: any) {
      errors.push(`URL probe threw: ${sanitiseErrorMessage(e?.message)}`)
    }
  }

  const counts = summariseLog(log)
  const status: ScanStatus =
    facts.length === 0 ? "failed" :
    counts.error > 0 || errors.length > 0 ? "partial" :
    "ok"

  return {
    status,
    facts,
    log,
    errors,
    startedAt,
    finishedAt: new Date().toISOString(),
  }
}

// Defensive: error messages from upstream APIs occasionally echo back
// request URLs that include access tokens (e.g. ?access_token=...). We
// strip anything that looks like a query string to prevent it from
// leaking into stored ScanResult.errors.
function sanitiseErrorMessage(msg: string | undefined): string {
  if (!msg) return "unknown error"
  return msg
    .replace(/\?[^\s]+/g, "?[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [redacted]")
    .replace(/(?:token|key|secret)[=:]\s*[A-Za-z0-9._\-]+/gi, "[redacted]")
    .slice(0, 500)
}
