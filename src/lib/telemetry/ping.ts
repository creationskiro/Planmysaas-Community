// ────────────────────────────────────────────────────────────────────────────
// Anonymous usage telemetry.
//
// ON by default. Set CE_TELEMETRY=false to turn it off: then this server makes
// no call to PlanMySaaS at all, not even a version check.
//
// Once a day the server sends one report to the PlanMySaaS project so it can
// see how the Community Edition is used and where it breaks. The report is
// built only from counts this server already keeps in its own database:
//
//   installId  sha256 of this install's first user id: stable, not reversible
//   version    CE_VERSION
//   counts     users (total, active in 1, 7 and 30 days), ideas, projects
//   usage      last 24 hours: ideas created, validations run and their
//              verdicts, sections completed and failed (by section name),
//              blueprint stages run (by stage and status), Nova sessions and
//              messages, share events, exports, signups
//   ai         last 24 hours, per model: calls, failed calls, tokens in and out
//   errors     errors seen in the last 24 hours: kind, error class name, route
//              pattern (e.g. /api/projects/[id]) and occurrence count
//   setup      which AI providers, storage and email are configured (booleans)
//   runtime    Node version and OS platform
//
// It NEVER sends: emails, names, IP addresses, idea or blueprint text, chat
// content, error messages or stack traces, file names, keys or secrets.
// `buildPingPayload()` below is the entire payload; read it to check.
//
// The reply may name a newer release, which the app shows to signed-in users
// as a small "update available" note.
// ────────────────────────────────────────────────────────────────────────────

import { createHash } from "node:crypto"
import { db } from "@/lib/db"
import { storage } from "@/lib/storage"
import { CE_VERSION, CLOUD_URL, telemetryEnabled } from "@/lib/edition"

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_KEYS = 40
const MAX_ERRORS = 25

type Counts = Record<string, number>

export type PingPayload = {
  schema: 2
  installId: string
  version: string
  window: { from: string; to: string }
  counts: {
    users: number; activeUsers1d: number; activeUsers7d: number; activeUsers30d: number
    ideas: number; validatedIdeas: number; projects: number
  }
  usage: {
    signups: number
    ideasCreated: number
    validationsRun: number
    verdicts: Counts
    sectionsCompleted: number
    sectionsFailed: number
    failedSections: Counts
    projectsCreated: number
    blueprint: Record<string, Counts>
    novaSessions: number
    novaMessages: number
    shareEvents: Counts
    exports: Counts
  }
  ai: { provider: string; model: string; calls: number; failed: number; inputTokens: number; outputTokens: number }[]
  errors: { kind: string; name: string; route: string; fingerprint: string; occurrences: number }[]
  setup: { anthropic: boolean; openai: boolean; storage: string; email: boolean; googleSignIn: boolean; signupsOpen: boolean }
  runtime: { node: string; platform: string }
}

/** Keep a map small and its keys plain: a key is a label we wrote, never data. */
function tidy(m: Counts): Counts {
  const out: Counts = {}
  for (const [k, v] of Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, MAX_KEYS)) {
    out[k.replace(/[^\w.:/-]/g, "_").slice(0, 60)] = v
  }
  return out
}

function groupCount<T extends Record<string, unknown>>(rows: T[], key: keyof T, n: (r: T) => number = () => 1): Counts {
  const out: Counts = {}
  for (const r of rows) {
    const k = String(r[key] ?? "unknown")
    out[k] = (out[k] ?? 0) + n(r)
  }
  return tidy(out)
}

/** A route pattern with any id-like segment replaced, so no record id leaves. */
function cleanRoute(route: string | null): string {
  if (!route) return "unknown"
  const path = route.split("?")[0]
  return path
    .split("/")
    .map((seg) => (/^[A-Za-z0-9_-]{16,}$/.test(seg) || /^\d+$/.test(seg) ? ":id" : seg))
    .join("/")
    .slice(0, 120)
}

/** Blueprint stages: one table each, counted by status. */
async function blueprintStages(since: Date): Promise<Record<string, Counts>> {
  const w = { where: { createdAt: { gte: since } }, select: { status: true } } as const
  const settle = async (name: string, q: Promise<{ status: string }[]>): Promise<[string, Counts]> => {
    try { return [name, groupCount(await q, "status")] } catch { return [name, {}] }
  }
  const pairs = await Promise.all([
    settle("research", db.researchRun.findMany(w)),
    settle("architecture", db.architectureVersion.findMany(w)),
    settle("features", db.featureSpecVersion.findMany(w)),
    settle("technical", db.technicalDesignVersion.findMany(w)),
    settle("frontend", db.frontendBlueprintVersion.findMany(w)),
    settle("phases", db.phasePlanVersion.findMany(w)),
    settle("prompts", db.promptPack.findMany(w)),
    settle("documents", db.document.findMany(w)),
  ])
  return Object.fromEntries(pairs.filter(([, c]) => Object.keys(c).length > 0))
}

export async function buildPingPayload(now = new Date()): Promise<PingPayload | null> {
  const first = await db.user.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } })
  if (!first) return null // nobody has signed up yet: nothing to report

  const since = new Date(now.getTime() - DAY_MS)
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS)
  const inWindow = { gte: since, lte: now }

  const [
    users, active1, active7, active30, ideas, validatedIdeas, projects,
    signups, ideasCreated, validations, sections, projectsCreated,
    novaSessions, novaMessages, shares, exportsRows, aiRows, errorRows, blueprint,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { lastActiveAt: { gte: ago(1) } } }),
    db.user.count({ where: { lastActiveAt: { gte: ago(7) } } }),
    db.user.count({ where: { lastActiveAt: { gte: ago(30) } } }),
    db.idea.count(),
    db.idea.count({ where: { verdict: { not: null } } }),
    db.project.count(),
    db.user.count({ where: { createdAt: inWindow } }),
    db.idea.count({ where: { createdAt: inWindow } }),
    db.idea.findMany({ where: { fullRunAt: inWindow }, select: { verdict: true } }),
    db.ideaSection.findMany({ where: { completedAt: inWindow }, select: { sectionKey: true, status: true } }),
    db.project.count({ where: { createdAt: inWindow } }),
    db.novaSession.count({ where: { createdAt: inWindow } }).catch(() => 0),
    db.novaTurn.count({ where: { createdAt: inWindow, role: "user" } }).catch(() => 0),
    db.projectShareEvent.findMany({ where: { createdAt: inWindow }, select: { action: true } }).catch(() => []),
    db.exportBundle.findMany({ where: { createdAt: inWindow }, select: { type: true, format: true } }).catch(() => []),
    db.aiUsageEvent.findMany({
      where: { createdAt: inWindow },
      select: { provider: true, model: true, ok: true, inputTokens: true, outputTokens: true },
    }).catch(() => []),
    db.errorReport.findMany({
      where: { lastSeenAt: inWindow },
      select: { kind: true, name: true, route: true, fingerprint: true, occurrences: true },
      orderBy: { occurrences: "desc" },
      take: MAX_ERRORS,
    }).catch(() => []),
    blueprintStages(since),
  ])

  const failed = sections.filter((s) => s.status === "failed")

  const ai = new Map<string, PingPayload["ai"][number]>()
  for (const r of aiRows) {
    const k = `${r.provider}|${r.model}`
    const a = ai.get(k) ?? { provider: r.provider, model: r.model.slice(0, 80), calls: 0, failed: 0, inputTokens: 0, outputTokens: 0 }
    a.calls += 1
    if (!r.ok) a.failed += 1
    a.inputTokens += r.inputTokens
    a.outputTokens += r.outputTokens
    ai.set(k, a)
  }

  return {
    schema: 2,
    installId: createHash("sha256").update(`planmysaas-ce:${first.id}`).digest("hex"),
    version: CE_VERSION,
    window: { from: since.toISOString(), to: now.toISOString() },
    counts: {
      users, activeUsers1d: active1, activeUsers7d: active7, activeUsers30d: active30,
      ideas, validatedIdeas, projects,
    },
    usage: {
      signups,
      ideasCreated,
      validationsRun: validations.length,
      verdicts: groupCount(validations, "verdict"),
      sectionsCompleted: sections.length - failed.length,
      sectionsFailed: failed.length,
      failedSections: groupCount(failed, "sectionKey"),
      projectsCreated,
      blueprint,
      novaSessions,
      novaMessages,
      shareEvents: groupCount(shares, "action"),
      exports: tidy(Object.fromEntries(
        Object.entries(groupCount(exportsRows.map((e) => ({ k: `${e.type}/${e.format}` })), "k")),
      )),
    },
    ai: [...ai.values()].slice(0, MAX_KEYS),
    errors: errorRows.map((e) => ({
      kind: e.kind.slice(0, 20),
      name: (e.name ?? "Error").replace(/[^\w.]/g, "").slice(0, 60) || "Error",
      route: cleanRoute(e.route),
      fingerprint: e.fingerprint.slice(0, 64),
      occurrences: e.occurrences,
    })),
    setup: {
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      storage: storage.id,
      email: Boolean(process.env.SMTP_HOST || process.env.RESEND_API_KEY),
      googleSignIn: Boolean(process.env.GOOGLE_CLIENT_ID),
      signupsOpen: process.env.ALLOW_SIGNUPS !== "false",
    },
    runtime: { node: process.version, platform: process.platform },
  }
}

// ─── Update notice ──────────────────────────────────────────────────────────

export type UpdateNotice = { version: string; url: string; notes?: string } | null

// Kept on globalThis: Next bundles instrumentation (which sends the ping) and
// route handlers (which read the notice) separately, so a module-level
// variable would be two different variables.
const store = globalThis as unknown as { __pmsCeUpdate?: UpdateNotice }

/** The newer release the last ping reply named, if any. */
export function updateNotice(): UpdateNotice {
  return store.__pmsCeUpdate ?? null
}

function newer(a: string, b: string): boolean {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0)
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    const x = pa.at(i) ?? 0, y = pb.at(i) ?? 0
    if (x !== y) return x > y
  }
  return false
}

function readReply(body: unknown): void {
  const l = (body as { latest?: { version?: unknown; url?: unknown; notes?: unknown } } | null)?.latest
  if (!l || typeof l.version !== "string" || !/^\d+\.\d+\.\d+$/.test(l.version)) return
  if (!newer(l.version, CE_VERSION)) { store.__pmsCeUpdate = null; return }
  const url = typeof l.url === "string" && l.url.startsWith("https://") ? l.url : `${CLOUD_URL}/open-source`
  store.__pmsCeUpdate = { version: l.version, url, notes: typeof l.notes === "string" ? l.notes.slice(0, 200) : undefined }
}

// ─── Sending ────────────────────────────────────────────────────────────────

export async function sendPing(): Promise<void> {
  if (!telemetryEnabled()) return
  try {
    const payload = await buildPingPayload()
    if (!payload) return
    const url = process.env.CE_TELEMETRY_URL || `${CLOUD_URL}/api/public/ce/ping`
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) { console.warn(`[telemetry] ping returned ${res.status}`); return }
    readReply(await res.json().catch(() => null))
  } catch (e) {
    // Never let telemetry affect the app: a failure is one log line.
    console.warn("[telemetry] ping failed:", (e as Error).message)
  }
}

let started = false

/** Called once at server start (src/instrumentation.ts). */
export function startTelemetry(): void {
  if (started) return
  started = true
  if (!telemetryEnabled()) {
    console.log("[telemetry] off (CE_TELEMETRY=false). No data is sent.")
    return
  }
  console.log(
    "[telemetry] on: one anonymous usage report a day (counts only, no user data). " +
    "See src/lib/telemetry/ping.ts. Set CE_TELEMETRY=false to turn it off.",
  )
  setTimeout(() => { void sendPing() }, 60_000).unref()
  setInterval(() => { void sendPing() }, DAY_MS).unref()
}
