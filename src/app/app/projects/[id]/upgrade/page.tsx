"use client"

import { useEffect, useMemo, useState } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import {
  Code2, Shield, AlertCircle, CheckCircle2, Trash2,
  Play, Clock, ExternalLink, Eye, Loader2,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { confirmAction } from "@/components/shared/confirm-dialog"

// 2026-05-16 — provider narrowed from "github" | "vercel" to "github" only.
// Vercel was removed when the platform migrated to Coolify. Any historical
// rows with provider="vercel" are stale legacy and will be revoked in
// a separate cleanup migration.
interface Connection {
  id:             string
  provider:       "github"
  externalId:     string
  displayName:    string
  scopesGranted:  string
  status:         "active" | "disconnected" | "revoked" | "error"
  lastScanAt:     string | null
  createdAt:      string
  disconnectedAt: string | null
}

interface ScanRun {
  id:         string
  status:     "ok" | "partial" | "failed"
  factsJson:  any
  errors:     string[]
  logCounts:  { read?: number; skip?: number; redact?: number; error?: number }
  startedAt:  string
  finishedAt: string
  createdAt:  string
}

const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  fg: "var(--fg)", muted: "var(--muted-fg)",
  brand: "var(--brand, #FF7A00)",
  ok: "var(--success)", warn: "var(--warning)", err: "var(--destructive)",
} as const

export default function UpgradePage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const search = useSearchParams()
  const projectId = params.id

  const [conns, setConns]   = useState<Connection[] | null>(null)
  const [runs, setRuns]     = useState<ScanRun[] | null>(null)
  const [scanning, setScan] = useState(false)
  const [scanError, setErr] = useState<string | null>(null)
  const [repoChoice, setRepo] = useState<string>("")
  const [loadError, setLoadError] = useState<string | null>(null)

  const connectError = search.get("connect_error")
  const justConnected = search.get("connected")
  const isFirstTime = search.get("new") === "1"

  // Both endpoints answer an error as `{ error }` (signed out, no access).
  // That object used to be stored as the list, and `conns.find` crashed the
  // whole page (prod, 2026-10-04) — now the page says why and stays usable.
  async function loadList<T>(url: string): Promise<T[]> {
    const res = await fetch(url).catch(() => null)
    const body = await res?.json().catch(() => null)
    if (!res?.ok || !Array.isArray(body)) {
      throw new Error(body?.error ?? (res ? `Could not load this page (${res.status}).` : "Could not reach the server — check your connection."))
    }
    return body as T[]
  }

  async function refresh() {
    try {
      const [c, r] = await Promise.all([
        loadList<Connection>(`/api/projects/${projectId}/upgrade/connections`),
        loadList<ScanRun>(`/api/projects/${projectId}/upgrade/runs`),
      ])
      setConns(c)
      setRuns(r)
      setLoadError(null)
    } catch (e) {
      setConns(prev => prev ?? [])
      setRuns(prev => prev ?? [])
      setLoadError(e instanceof Error ? e.message : "Could not load this page.")
    }
  }

  useEffect(() => { void refresh() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [projectId])

  const githubConn = useMemo(() => conns?.find(c => c.provider === "github" && c.status === "active") ?? null, [conns])

  async function disconnect(connId: string) {
    const { confirmed } = await confirmAction({
      title: "Disconnect this provider?",
      description: "Stored credentials are purged immediately.",
      details: ["Past scan logs stay in your audit history.", "Reconnecting means entering the credentials again."],
      confirmLabel: "Disconnect",
      tone: "danger",
    })
    if (!confirmed) return
    await fetch(`/api/projects/${projectId}/upgrade/connections/${connId}`, { method: "DELETE" })
    await refresh()
  }

  async function runScan() {
    setErr(null)
    if (githubConn && !repoChoice) { setErr("Enter the repo full name (owner/name) before scanning."); return }
    setScan(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/upgrade/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoFullName: githubConn ? repoChoice : undefined,
        }),
      })
      const body = await res.json()
      if (!res.ok) { setErr(body?.error ?? `Scan failed (${res.status})`); return }
      await refresh()
      router.push(`/app/projects/${projectId}/upgrade/scans/${body.id}`)
    } catch (e: any) {
      setErr(e?.message ?? "Scan failed")
    } finally {
      setScan(false)
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader
        title="Upgrade Mode"
        description="Connect your existing app so PlanMySaaS can plan v2/v3 with your real stack as context. Read-only · zero secrets read · open-source scanner."
      >
        <Link
          href="/security/upgrade-mode"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: C.muted, textDecoration: "none" }}
        >
          <Shield size={13} /> View security boundary <ExternalLink size={11} />
        </Link>
      </PageHeader>

      <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16, maxWidth: 1100 }}>

        {/* ── Trust strip ───────────────────────────────────────── */}
        <div style={{ ...card(), padding: 16, display: "flex", gap: 12, alignItems: "flex-start", borderLeft: `3px solid ${C.ok}` }}>
          <Shield style={{ width: 18, height: 18, color: C.ok, flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1, fontSize: 12.5, color: C.fg, lineHeight: 1.6 }}>
            <p style={{ margin: 0, fontWeight: 700 }}>What we read · what we don&apos;t</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 8 }}>
              <div>
                <p style={{ ...labelText, color: C.ok, marginBottom: 4 }}>READ</p>
                <ul style={{ margin: 0, paddingLeft: 18, color: C.muted, fontSize: 12, lineHeight: 1.6 }}>
                  <li>Manifest files: <code>package.json</code>, <code>prisma/schema.prisma</code>, framework configs</li>
                  <li>Top-level folder names, commit timestamps</li>
                  <li><code>Dockerfile</code> + CI config (for hosting / build detection)</li>
                </ul>
              </div>
              <div>
                <p style={{ ...labelText, color: C.err, marginBottom: 4 }}>NEVER READ</p>
                <ul style={{ margin: 0, paddingLeft: 18, color: C.muted, fontSize: 12, lineHeight: 1.6 }}>
                  <li><code>.env*</code>, <code>*secret*</code>, <code>*.pem</code>, <code>*.key</code></li>
                  <li>Build / runtime logs, database dumps</li>
                  <li>Source code, issues, PRs, commit messages</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* ── First-time welcome (project just created with type=Upgrade) ── */}
        {isFirstTime && !justConnected && conns?.length === 0 && (
          <div style={{ ...card(), padding: 14, borderLeft: `3px solid ${C.brand}`, display: "flex", gap: 10, alignItems: "flex-start" }}>
            <CheckCircle2 size={16} style={{ color: C.brand, flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, color: C.fg, margin: 0 }}>Project created. Now connect your existing app.</p>
              <p style={{ fontSize: 12, color: C.muted, margin: "3px 0 0 0", lineHeight: 1.55 }}>
                Connect your GitHub repo. The scan reads only manifest-level metadata — no source code, no env vars, no logs. You can disconnect anytime.
              </p>
            </div>
          </div>
        )}

        {/* ── Status banners ────────────────────────────────────── */}
        {connectError && (
          <div style={{ ...card(), padding: 12, borderLeft: `3px solid ${C.err}`, display: "flex", gap: 10, alignItems: "center" }}>
            <AlertCircle size={16} style={{ color: C.err }} />
            <span style={{ fontSize: 13, color: C.fg }}>Connect failed: <code>{connectError}</code></span>
          </div>
        )}
        {justConnected && (
          <div style={{ ...card(), padding: 12, borderLeft: `3px solid ${C.ok}`, display: "flex", gap: 10, alignItems: "center" }}>
            <CheckCircle2 size={16} style={{ color: C.ok }} />
            <span style={{ fontSize: 13, color: C.fg }}>Connected <b>{justConnected}</b>. Ready to scan.</span>
          </div>
        )}
        {loadError && (
          <div role="alert" style={{ ...card(), padding: 12, borderLeft: `3px solid ${C.err}`, display: "flex", gap: 10, alignItems: "center" }}>
            <AlertCircle size={16} style={{ color: C.err }} />
            <span style={{ fontSize: 13, color: C.fg }}>{loadError}</span>
          </div>
        )}
        {scanError && (
          <div style={{ ...card(), padding: 12, borderLeft: `3px solid ${C.err}`, display: "flex", gap: 10, alignItems: "center" }}>
            <AlertCircle size={16} style={{ color: C.err }} />
            <span style={{ fontSize: 13, color: C.fg }}>{scanError}</span>
          </div>
        )}

        {/* ── Provider cards ──────────────────────────────────────
            2026-05-16: collapsed from a 2-col grid (GitHub + Vercel) to a
            single GitHub card. The Vercel surface was removed when the
            platform moved to Coolify; a future URL-probe provider (live
            product HEAD + 64KB GET) will live in this stack if needed. */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 14 }}>
          <ProviderCard
            icon={Code2}
            title="GitHub"
            description="Read manifest files + commit cadence. Uses a GitHub App you install — per-repo permission, no token to your account."
            connection={githubConn}
            connectHref={`/api/upgrade/github/install?projectId=${projectId}`}
            inputLabel="Repo (owner/name)"
            inputValue={repoChoice}
            onInputChange={setRepo}
            inputPlaceholder="alice/cool-app"
            onDisconnect={disconnect}
          />
        </div>

        {/* ── Scan trigger ──────────────────────────────────────── */}
        <div style={{ ...card(), padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, color: C.fg, margin: 0 }}>Run a scan</p>
            <p style={{ fontSize: 12, color: C.muted, margin: "2px 0 0 0" }}>
              {githubConn
                ? "Triggers the GitHub scan. Live audit log opens after the run completes."
                : "Connect GitHub above to enable scanning."}
            </p>
          </div>
          <PrimaryButton
            onClick={runScan}
            disabled={!githubConn}
            loading={scanning}
            loadingText="Scanning…"
          >
            <Play size={13} /> Scan now
          </PrimaryButton>
        </div>

        {/* ── Past scans ────────────────────────────────────────── */}
        <div style={{ ...card(), padding: 0 }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: C.fg, margin: 0 }}>Scan history</p>
            <span style={{ fontSize: 11, color: C.muted }}>{runs?.length ?? 0} runs</span>
          </div>
          {runs === null ? (
            <div style={{ padding: 32, textAlign: "center" }}>
              <Loader2 size={18} style={{ color: C.muted }} className="animate-spin" />
            </div>
          ) : runs.length === 0 ? (
            <EmptyState icon={Clock} title="No scans yet" description="Connect a provider, then click Scan now." />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {runs.map(r => (
                <Link
                  key={r.id}
                  href={`/app/projects/${projectId}/upgrade/scans/${r.id}`}
                  style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 12, textDecoration: "none", color: C.fg }}
                >
                  <StatusDot status={r.status} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, margin: 0, color: C.fg }}>
                      {Array.isArray(r.factsJson) ? `${r.factsJson.length} provider${r.factsJson.length === 1 ? "" : "s"} scanned` : "Scan run"}
                    </p>
                    <p style={{ fontSize: 11, color: C.muted, margin: "2px 0 0 0" }}>
                      {new Date(r.createdAt).toLocaleString()} · {r.logCounts?.read ?? 0} reads · {r.logCounts?.skip ?? 0} skips · {r.logCounts?.redact ?? 0} redactions
                    </p>
                  </div>
                  <Eye size={14} style={{ color: C.muted }} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Bits ─────────────────────────────────────────────────────────

function ProviderCard({
  icon: Icon, title, description, connection, connectHref,
  inputLabel, inputValue, onInputChange, inputPlaceholder, onDisconnect,
}: {
  icon: any; title: string; description: string
  connection: Connection | null
  connectHref: string
  inputLabel: string; inputValue: string; onInputChange: (s: string) => void; inputPlaceholder: string
  onDisconnect: (id: string) => void
}) {
  return (
    <div style={{ ...card(), padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <Icon size={18} style={{ color: C.fg }} />
        <p style={{ fontSize: 14, fontWeight: 700, color: C.fg, margin: 0 }}>{title}</p>
        {connection && (
          <span style={{ fontSize: 10, fontWeight: 700, color: C.ok, backgroundColor: `${C.ok}15`, padding: "2px 8px", borderRadius: 99, marginLeft: "auto" }}>
            CONNECTED
          </span>
        )}
      </div>
      <p style={{ fontSize: 12, color: C.muted, lineHeight: 1.5, margin: "0 0 12px 0" }}>{description}</p>

      {connection ? (
        <>
          <div style={{ padding: "8px 12px", backgroundColor: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, marginBottom: 10 }}>
            <p style={{ fontSize: 12, color: C.fg, margin: 0, fontWeight: 600 }}>{connection.displayName}</p>
            <p style={{ fontSize: 11, color: C.muted, margin: "2px 0 0 0" }}>
              Scopes: <code>{connection.scopesGranted}</code>
              {connection.lastScanAt && <> · Last scan {new Date(connection.lastScanAt).toLocaleDateString()}</>}
            </p>
          </div>
          <label style={{ ...labelText, display: "block", marginBottom: 4 }}>{inputLabel}</label>
          <input
            value={inputValue}
            onChange={e => onInputChange(e.target.value)}
            placeholder={inputPlaceholder}
            style={{
              width: "100%", padding: "8px 10px", fontSize: 13, color: C.fg,
              backgroundColor: C.bg, border: `1px solid ${C.border}`, borderRadius: 8,
              fontFamily: "ui-monospace, SFMono-Regular, monospace",
            }}
          />
          <button
            onClick={() => onDisconnect(connection.id)}
            style={{ marginTop: 10, fontSize: 11, color: C.err, background: "none", border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, padding: 0 }}
          >
            <Trash2 size={11} /> Disconnect & purge
          </button>
        </>
      ) : (
        <Link className="btn-std"
          href={connectHref}
          prefetch={false}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "8px 14px", fontSize: 12.5, fontWeight: 600,
            textDecoration: "none" }}
        >
          <Icon size={13} /> Connect {title}
        </Link>
      )}
    </div>
  )
}

function StatusDot({ status }: { status: ScanRun["status"] }) {
  const color = status === "ok" ? C.ok : status === "partial" ? C.warn : C.err
  return <span style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: color, flexShrink: 0 }} />
}

function card(extra: React.CSSProperties = {}): React.CSSProperties {
  return {
    backgroundColor: C.card, border: `1px solid ${C.border}`,
    borderRadius: 12, ...extra,
  }
}

const labelText: React.CSSProperties = {
  fontSize: 10, fontWeight: 700, letterSpacing: "0.08em",
  textTransform: "uppercase", color: C.muted, margin: 0,
}
