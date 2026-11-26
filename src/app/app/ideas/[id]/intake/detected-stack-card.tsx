"use client"

/**
 * DetectedStackCard — premium "what we found" preview rendered in the
 * upgrade intake right after the founder connects a repo.
 * ───────────────────────────────────────────────────────────────────────────
 * Lives below the "Connect your repo" block. Polls `GET /api/ideas/[id]/
 * upgrade/scan` and renders a concrete evidence block when a scan exists:
 *
 *   ✓ Detected stack — Next.js 16 · Prisma · TypeScript
 *     12 models · 47 deps · 23 dev deps · committed 2d ago
 *     [list of prisma models, top folders, ci providers]
 *
 * Two purposes:
 *   1. Trust signal — founder sees the scanner actually ran and pulled
 *      real facts, not vibes. Increases confidence in the validation.
 *   2. UI debugging — if the scan returns weird data (wrong framework,
 *      missing prisma) the founder catches it BEFORE the AI run wastes
 *      credits on bad analysis.
 *
 * Rendering:
 *   - No scan yet → renders nothing (silently hides — the connect block
 *     above tells the user to connect)
 *   - Scan in progress → renders a subtle "Running scan…" pill
 *   - Scan complete → renders the full evidence card
 *   - Scan failed → renders a small "Scan didn't complete" hint with retry
 */

import { useEffect, useState } from "react"
import {
  CheckCircle2, Loader2, Code2, Layers, Boxes, GitCommit, FileCode, Database,
  RefreshCw,
} from "lucide-react"

const ACCENT = "#FF7A00"

interface DetectedStackResponse {
  scannedAt: string
  staleDays: number
  isStale: boolean
  status: "ok" | "partial" | "failed"
  github: {
    repoFullName: string
    defaultBranch: string
    framework: string | null
    primaryLanguage: string | null
    packageManager: "npm" | "pnpm" | "yarn" | "bun" | null
    hasTypescript: boolean
    hasPrisma: boolean
    hasTailwind: boolean
    dependencyCount: number
    devDependencyCount: number
    prismaModelNames: string[]
    topLevelFolders: string[]
    ciProviders: string[]
    commitCadenceDays: number | null
  } | null
}

interface DetectedStackCardProps {
  ideaId: string
  /** When true, parent has an active connection — polling can begin. */
  hasConnection: boolean
  /** Optional trigger that re-fetches the latest scan (e.g. after manual scan). */
  refreshKey?: number
}

export function DetectedStackCard({ ideaId, hasConnection, refreshKey = 0 }: DetectedStackCardProps) {
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "ok"; data: DetectedStackResponse }
    | { kind: "none" }
    | { kind: "error"; message: string }
  >({ kind: "idle" })

  useEffect(() => {
    if (!hasConnection) {
      setState({ kind: "idle" })
      return
    }
    let cancelled = false
    setState({ kind: "loading" })
    fetch(`/api/ideas/${ideaId}/upgrade/scan`)
      .then(async (res) => {
        if (cancelled) return
        if (res.status === 404) {
          setState({ kind: "none" })
          return
        }
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          setState({ kind: "error", message: body?.error ?? `HTTP ${res.status}` })
          return
        }
        const data = (await res.json()) as DetectedStackResponse
        setState({ kind: "ok", data })
      })
      .catch((e) => {
        if (cancelled) return
        setState({ kind: "error", message: (e as Error)?.message ?? "Network error" })
      })
    return () => { cancelled = true }
  }, [ideaId, hasConnection, refreshKey])

  if (!hasConnection || state.kind === "idle") return null

  if (state.kind === "loading") {
    return (
      <div style={cardBase()}>
        <span style={eyebrow()}>Reading your repo</span>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--muted-fg)" }}>
          <Loader2 size={13} className="iv-stack-spin" />
          Scanning manifest files…
          <style>{`@keyframes iv-stack-spin { to { transform: rotate(360deg); } } .iv-stack-spin { animation: iv-stack-spin 1s linear infinite; }`}</style>
        </div>
      </div>
    )
  }

  if (state.kind === "none") {
    return (
      <div style={cardBase()}>
        <span style={eyebrow()}>Detected stack</span>
        <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0, lineHeight: 1.5 }}>
          No scan available yet. The first scan runs when you click <strong>Validate idea</strong>.
        </p>
      </div>
    )
  }

  if (state.kind === "error") {
    return (
      <div style={cardBase("rgba(224,122,122,0.30)")}>
        <span style={eyebrow("#e07a7a")}>Scan didn&apos;t complete</span>
        <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: "4px 0 0", lineHeight: 1.5 }}>
          {state.message}. Try disconnecting and reconnecting the repo, or run validation — the orchestrator will retry.
        </p>
      </div>
    )
  }

  const { data } = state
  const g = data.github
  if (!g) {
    return (
      <div style={cardBase()}>
        <span style={eyebrow()}>Detected stack</span>
        <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0, lineHeight: 1.5 }}>
          Scan ran but no GitHub facts were extracted — repo may be empty or non-standard.
        </p>
      </div>
    )
  }

  const chips: { icon: typeof Code2; label: string }[] = []
  if (g.framework) chips.push({ icon: Code2, label: g.framework })
  if (g.primaryLanguage) chips.push({ icon: FileCode, label: g.primaryLanguage })
  if (g.packageManager) chips.push({ icon: Boxes, label: g.packageManager })
  if (g.hasTypescript) chips.push({ icon: FileCode, label: "TypeScript" })
  if (g.hasPrisma) chips.push({ icon: Database, label: "Prisma" })
  if (g.hasTailwind) chips.push({ icon: Layers, label: "Tailwind" })

  return (
    <div style={cardBase("rgba(91,184,122,0.30)")}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
        <span style={eyebrow("#5bb87a")}>
          <CheckCircle2 size={11} style={{ marginRight: 6, verticalAlign: "middle" }} />
          Detected stack
        </span>
        <span style={{ fontSize: 11, color: "var(--muted-fg)", display: "inline-flex", alignItems: "center", gap: 4 }}>
          <GitCommit size={11} />
          {g.commitCadenceDays != null
            ? `committed ${g.commitCadenceDays}d ago`
            : `scanned ${data.staleDays}d ago`}
          {data.isStale && (
            <span style={{ marginLeft: 4, color: "#d8a64a" }}>· stale</span>
          )}
        </span>
      </div>

      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", marginBottom: 4 }}>
        {g.repoFullName}
      </div>
      <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginBottom: 12 }}>
        default branch · {g.defaultBranch}
      </div>

      {/* Stack chips */}
      {chips.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
          {chips.map((c, i) => (
            <span
              key={i}
              style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                padding: "3px 9px", borderRadius: 99,
                background: "var(--muted)",
                fontSize: 11, fontWeight: 500, color: "var(--fg)",
              }}
            >
              <c.icon size={11} />
              {c.label}
            </span>
          ))}
        </div>
      )}

      {/* Numeric facts row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: 10,
          padding: "10px 0",
          borderTop: "1px solid var(--border)",
          borderBottom: "1px solid var(--border)",
          marginBottom: 10,
        }}
      >
        <NumStat label="Runtime deps" value={g.dependencyCount} />
        <NumStat label="Dev deps" value={g.devDependencyCount} />
        <NumStat label="Prisma models" value={g.prismaModelNames.length} />
        <NumStat label="Top-level folders" value={g.topLevelFolders.length} />
      </div>

      {/* Detail rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11.5, color: "var(--muted-fg)", lineHeight: 1.5 }}>
        {g.prismaModelNames.length > 0 && (
          <div>
            <strong style={{ color: "var(--fg)" }}>Models:</strong>{" "}
            {g.prismaModelNames.slice(0, 12).join(", ")}
            {g.prismaModelNames.length > 12 && ` + ${g.prismaModelNames.length - 12} more`}
          </div>
        )}
        {g.topLevelFolders.length > 0 && (
          <div>
            <strong style={{ color: "var(--fg)" }}>Folders:</strong>{" "}
            {g.topLevelFolders.slice(0, 10).join(", ")}
          </div>
        )}
        {g.ciProviders.length > 0 && (
          <div>
            <strong style={{ color: "var(--fg)" }}>CI:</strong>{" "}
            {g.ciProviders.join(", ")}
          </div>
        )}
      </div>

      <div style={{ marginTop: 12, fontSize: 11, color: "var(--muted-fg)", display: "flex", alignItems: "center", gap: 6 }}>
        <RefreshCw size={10} />
        These facts ground the upgrade analysis. Click <strong>Validate</strong> to use them.
      </div>
    </div>
  )
}

// ── Helpers ─────────────────────────────────────────────────────────────

function cardBase(borderColor = "var(--border)"): React.CSSProperties {
  return {
    padding: "14px 16px",
    borderRadius: 12,
    background: "var(--card)",
    border: `1px solid ${borderColor}`,
    boxShadow: "var(--shadow-xs)",
    marginTop: 10,
  }
}

function eyebrow(color = ACCENT): React.CSSProperties {
  return {
    fontSize: 10, fontWeight: 700, letterSpacing: "0.08em",
    textTransform: "uppercase", color,
    marginBottom: 6,
  }
}

function NumStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div style={{ fontSize: 18, fontWeight: 700, color: "var(--fg)", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
        {value}
      </div>
      <div style={{ fontSize: 10.5, color: "var(--muted-fg)", marginTop: 2 }}>
        {label}
      </div>
    </div>
  )
}
