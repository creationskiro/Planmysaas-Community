"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import {
  ArrowLeft, Shield, CheckCircle2, AlertTriangle, XCircle,
  Code2, Globe, Loader2,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"

type ScanAction = "read" | "skip" | "redact" | "error"

interface LogEntry {
  id:        string
  ts:        string
  provider:  "github" | "vercel"
  target:    string
  action:    ScanAction
  reason:    string | null
}

interface Run {
  id:         string
  status:     "ok" | "partial" | "failed"
  factsJson:  any[]
  errors:     string[]
  logCounts:  Record<ScanAction, number>
  startedAt:  string
  finishedAt: string
  createdAt:  string
  logEntries: LogEntry[]
  connections: Array<{ id: string; provider: string; displayName: string }>
}

const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  fg: "var(--fg)", muted: "var(--muted-fg)",
  ok: "var(--success)", warn: "var(--warning)", err: "var(--destructive)",
  info: "var(--info)",
} as const

const ACTION_META: Record<ScanAction, { label: string; color: string; icon: any }> = {
  read:   { label: "Read",   color: C.info,  icon: CheckCircle2 },
  skip:   { label: "Skip",   color: C.muted, icon: Shield },
  redact: { label: "Redact", color: C.warn,  icon: AlertTriangle },
  error:  { label: "Error",  color: C.err,   icon: XCircle },
}

export default function ScanDetailPage() {
  const params = useParams<{ id: string; runId: string }>()
  const [run, setRun] = useState<Run | null>(null)
  const [filter, setFilter] = useState<ScanAction | "all">("all")

  useEffect(() => {
    fetch(`/api/projects/${params.id}/upgrade/runs/${params.runId}`)
      .then(r => r.json())
      .then(setRun)
  }, [params.id, params.runId])

  if (!run) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
        <Loader2 size={20} style={{ color: C.muted }} className="animate-spin" />
      </div>
    )
  }

  const filtered = filter === "all" ? run.logEntries : run.logEntries.filter(e => e.action === filter)
  const githubFacts = run.factsJson?.find((f: any) => f.provider === "github")?.facts
  const vercelFacts = run.factsJson?.find((f: any) => f.provider === "vercel")?.facts

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader
        title={`Scan run · ${new Date(run.createdAt).toLocaleString()}`}
        description={`Status: ${run.status} · ${run.logEntries.length} audit-log entries`}
      >
        <Link
          href={`/app/projects/${params.id}/upgrade`}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: C.muted, textDecoration: "none" }}
        >
          <ArrowLeft size={13} /> Back to Upgrade
        </Link>
      </PageHeader>

      <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16, maxWidth: 1100 }}>

        {/* ── Counters strip ────────────────────────────────────── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
          {(["read", "skip", "redact", "error"] as ScanAction[]).map(a => {
            const meta = ACTION_META[a]
            const Icon = meta.icon
            const n = run.logCounts?.[a] ?? 0
            return (
              <button
                key={a}
                onClick={() => setFilter(filter === a ? "all" : a)}
                style={{
                  ...card(), padding: 14, textAlign: "left", cursor: "pointer",
                  borderColor: filter === a ? meta.color : C.border,
                  borderWidth: filter === a ? 2 : 1,
                  borderStyle: "solid",
                }}
              >
                <Icon size={14} style={{ color: meta.color, marginBottom: 6 }} />
                <p style={{ fontSize: 22, fontWeight: 700, color: C.fg, margin: 0 }}>{n}</p>
                <p style={{ fontSize: 11, color: C.muted, margin: "2px 0 0 0", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600 }}>{meta.label}</p>
              </button>
            )
          })}
        </div>

        {/* ── Derived facts ─────────────────────────────────────── */}
        {githubFacts && (
          <FactCard icon={Code2} title="GitHub facts">
            <KV label="Repo"            value={githubFacts.repoFullName} />
            <KV label="Default branch"  value={githubFacts.defaultBranch} />
            <KV label="Framework"       value={githubFacts.framework ?? "—"} />
            <KV label="Package manager" value={githubFacts.packageManager ?? "—"} />
            <KV label="TypeScript"      value={githubFacts.hasTypescript ? "yes" : "no"} />
            <KV label="Prisma"          value={githubFacts.hasPrisma ? "yes" : "no"} />
            <KV label="Tailwind"        value={githubFacts.hasTailwind ? "yes" : "no"} />
            <KV label="Deps · dev"      value={`${githubFacts.dependencyCount} · ${githubFacts.devDependencyCount}`} />
            <KV label="CI providers"    value={(githubFacts.ciProviders ?? []).join(", ") || "—"} />
            <KV label="Commit cadence"  value={githubFacts.commitCadenceDays != null ? `${githubFacts.commitCadenceDays} d / commit` : "—"} />
            {githubFacts.prismaModelNames?.length > 0 && (
              <KV label="Prisma models" value={githubFacts.prismaModelNames.join(", ")} />
            )}
          </FactCard>
        )}

        {vercelFacts && (
          <FactCard icon={Globe} title="Vercel facts">
            <KV label="Project"          value={vercelFacts.projectName} />
            <KV label="Framework"        value={vercelFacts.framework ?? "—"} />
            <KV label="Primary domain"   value={vercelFacts.primaryDomain ?? "—"} />
            <KV label="Domains"          value={String(vercelFacts.domainCount ?? 0)} />
            <KV label="Production branch" value={vercelFacts.productionBranch ?? "—"} />
            <KV label="Build command"    value={vercelFacts.buildCommand ?? "—"} />
            <KV label="Output dir"       value={vercelFacts.outputDirectory ?? "—"} />
            <KV label="Node"             value={vercelFacts.nodeVersion ?? "—"} />
            <KV label="Deploy cadence"   value={vercelFacts.deploymentCadenceDays != null ? `${vercelFacts.deploymentCadenceDays} d / deploy` : "—"} />
          </FactCard>
        )}

        {/* ── Errors ────────────────────────────────────────────── */}
        {run.errors?.length > 0 && (
          <div style={{ ...card(), padding: 14, borderLeft: `3px solid ${C.err}` }}>
            <p style={{ fontSize: 12.5, fontWeight: 700, color: C.err, margin: "0 0 8px 0" }}>
              Errors ({run.errors.length})
            </p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
              {run.errors.map((e, i) => <li key={i}><code>{e}</code></li>)}
            </ul>
          </div>
        )}

        {/* ── Audit log ─────────────────────────────────────────── */}
        <div style={{ ...card(), padding: 0 }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: C.fg, margin: 0 }}>
              Audit log {filter !== "all" && <span style={{ fontWeight: 500, color: C.muted, fontSize: 12 }}>· filtered to {filter}</span>}
            </p>
            <span style={{ fontSize: 11, color: C.muted }}>{filtered.length} of {run.logEntries.length}</span>
          </div>
          <div style={{ maxHeight: 480, overflow: "auto" }}>
            {filtered.length === 0 ? (
              <p style={{ padding: 24, color: C.muted, fontSize: 12, textAlign: "center" }}>No entries match this filter.</p>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ backgroundColor: C.bg }}>
                    <Th>Time</Th>
                    <Th>Provider</Th>
                    <Th>Action</Th>
                    <Th>Target</Th>
                    <Th>Reason</Th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(e => {
                    const meta = ACTION_META[e.action]
                    return (
                      <tr key={e.id} style={{ borderTop: `1px solid ${C.border}` }}>
                        <Td>{new Date(e.ts).toLocaleTimeString([], { hour12: false })}</Td>
                        <Td><code>{e.provider}</code></Td>
                        <Td>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", fontSize: 10, fontWeight: 700, borderRadius: 99, color: meta.color, backgroundColor: `${meta.color}15` }}>
                            {meta.label.toUpperCase()}
                          </span>
                        </Td>
                        <Td><code style={{ fontSize: 11 }}>{e.target}</code></Td>
                        <Td style={{ color: C.muted, fontSize: 11 }}>{e.reason ?? ""}</Td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}

// ─── Bits ─────────────────────────────────────────────────────────

function FactCard({ icon: Icon, title, children }: { icon: any; title: string; children: React.ReactNode }) {
  return (
    <div style={{ ...card(), padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <Icon size={16} style={{ color: C.fg }} />
        <p style={{ fontSize: 13, fontWeight: 700, color: C.fg, margin: 0 }}>{title}</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px 16px" }}>
        {children}
      </div>
    </div>
  )
}

function KV({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: C.muted, margin: 0 }}>{label}</p>
      <p style={{ fontSize: 12.5, color: C.fg, margin: "2px 0 0 0", fontFamily: "ui-monospace, SFMono-Regular, monospace" }}>{value}</p>
    </div>
  )
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th style={{ textAlign: "left", padding: "8px 16px", fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: C.muted }}>
      {children}
    </th>
  )
}

function Td({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <td style={{ padding: "8px 16px", color: C.fg, ...style }}>{children}</td>
}

function card(extra: React.CSSProperties = {}): React.CSSProperties {
  return {
    backgroundColor: C.card, border: `1px solid ${C.border}`,
    borderRadius: 12, ...extra,
  }
}
