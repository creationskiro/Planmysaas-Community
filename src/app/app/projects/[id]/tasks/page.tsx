"use client"

/**
 * /app/projects/[id]/tasks — Task Registry UI (P1.1).
 *
 * Dedicated page showing all NovaTask rows for the project with:
 *   - Status filter chips (queued / running / complete / failed / stuck)
 *   - Kind filter (architecture.regenerate, features.regenerate, etc.)
 *   - Per-row: status badge, kind, age, duration, cost, refine count
 *   - Click row → detail modal with input + output JSON + critic decision
 *   - Live updates via the existing SSE event stream — when a
 *     nova.task.complete / failed / queued event arrives, refresh.
 *   - "Load more" pagination via the beforeMs cursor.
 *
 * Replaces "view tasks via SSE flyout" + "poll individual task IDs" with
 * a single audit-friendly history view.
 */

import { useState, useEffect, useCallback } from "react"
import { useParams } from "next/navigation"
import { Loader2, RefreshCw, X, ChevronDown, ChevronUp, Clock, Wrench, Inbox, AlertTriangle } from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"

const A = "#FF7A00"

type TaskStatus = "queued" | "running" | "complete" | "failed" | "stuck"

interface TaskRow {
  id:          string
  kind:        string
  status:      TaskStatus
  startedAt:   string | null
  finishedAt:  string | null
  createdAt:   string
  costUsd:     number | null
  tokensUsed:  number | null
  refineCount: number
  error:       string | null
}

interface ListResponse {
  tasks:      TaskRow[]
  counts:     { byStatus: Record<string, number>; total: number }
  hasMore:    boolean
  nextCursor: number | null
  projectId:  string
}

interface TaskDetail extends TaskRow {
  input:      Record<string, unknown> | null
  output:     Record<string, unknown> | null
  durationMs: number | null
}

const ALL_STATUSES: TaskStatus[] = ["queued", "running", "complete", "failed", "stuck"]

const STATUS_COLOR: Record<TaskStatus, string> = {
  queued:   "#94a3b8",
  running:  "#FF7A00",
  complete: "#16a34a",
  failed:   "#dc2626",
  stuck:    "#d97706",
}

// ─── Page ─────────────────────────────────────────────────────────────

export default function TasksPage() {
  const params    = useParams<{ id: string }>()
  const projectId = params?.id ?? ""

  const [tasks,        setTasks]        = useState<TaskRow[]>([])
  const [counts,       setCounts]       = useState<Record<string, number>>({})
  const [hasMore,      setHasMore]      = useState(false)
  const [nextCursor,   setNextCursor]   = useState<number | null>(null)
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState<string | null>(null)

  // Filters
  const [statusFilter, setStatusFilter] = useState<Set<TaskStatus>>(new Set())  // empty = all
  const [kindFilter,   setKindFilter]   = useState<string>("")                  // empty = all

  // Detail modal
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)

  const buildQuery = useCallback((cursor?: number | null): string => {
    const qs = new URLSearchParams()
    qs.set("limit", "50")
    if (statusFilter.size > 0) qs.set("status", Array.from(statusFilter).join(","))
    if (kindFilter.trim())     qs.set("kind",   kindFilter.trim())
    if (cursor)                qs.set("beforeMs", String(cursor))
    return qs.toString()
  }, [statusFilter, kindFilter])

  const fetchTasks = useCallback(async (append: boolean) => {
    if (!projectId) return
    if (!append) setLoading(true)
    try {
      const url = `/api/nova/projects/${encodeURIComponent(projectId)}/tasks?${buildQuery(append ? nextCursor : null)}`
      const res = await fetch(url, { cache: "no-store" })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json() as ListResponse
      setTasks(prev => append ? [...prev, ...data.tasks] : data.tasks)
      setCounts(data.counts.byStatus)
      setHasMore(data.hasMore)
      setNextCursor(data.nextCursor)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [projectId, buildQuery, nextCursor])

  // Initial + filter-change load
  useEffect(() => { void fetchTasks(false) /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [statusFilter, kindFilter, projectId])

  // Live SSE — when a nova.task.* event arrives, refresh the list.
  useEffect(() => {
    if (!projectId) return
    let es: EventSource | null = null
    let cancelled = false

    fetch(`/api/nova/projects/${encodeURIComponent(projectId)}/events?limit=1`, { cache: "no-store" })
      .then(probe => {
        if (cancelled || !probe.ok) return
        es = new EventSource(`/api/nova/projects/${encodeURIComponent(projectId)}/events/stream?sinceMs=${Date.now()}`, { withCredentials: true })
        const refresh = () => { if (!cancelled) void fetchTasks(false) }
        es.addEventListener("nova.task.queued",   refresh)
        es.addEventListener("nova.task.started",  refresh)
        es.addEventListener("nova.task.complete", refresh)
        es.addEventListener("nova.task.failed",   refresh)
        es.addEventListener("nova.task.stuck",    refresh)
      })
      .catch(() => { /* SSE unreachable — manual refresh button still works */ })

    return () => { cancelled = true; if (es) es.close() }
  }, [projectId, fetchTasks])

  function toggleStatus(s: TaskStatus): void {
    setStatusFilter(prev => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s); else next.add(s)
      return next
    })
  }

  return (
    <div style={{ padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader
        title="Tasks"
        description="Background AI jobs for this project — every regenerate, sub-agent spawn, and validator pass. Live updates via the event stream."
        action={
          <button
            onClick={() => fetchTasks(false)}
            style={{
              padding: "6px 12px", borderRadius: 6, border: "1px solid var(--border)",
              backgroundColor: "var(--card)", color: "var(--fg)", cursor: "pointer",
              display: "flex", alignItems: "center", gap: 6, fontSize: 12,
            }}
          >
            <RefreshCw style={{ width: 12, height: 12 }} /> Refresh
          </button>
        }
      />

      {/* ── Status filter chips ── */}
      <div style={{ display: "flex", gap: 8, marginTop: 16, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 11, color: "var(--muted-fg)", fontWeight: 600, marginRight: 4 }}>FILTER</span>
        {ALL_STATUSES.map(s => {
          const active = statusFilter.has(s)
          const count  = counts[s] ?? 0
          return (
            <button
              key={s}
              onClick={() => toggleStatus(s)}
              style={{
                padding: "4px 10px", borderRadius: 999,
                fontSize: 11, fontWeight: 700, fontFamily: "ui-monospace, monospace",
                cursor: "pointer",
                backgroundColor: active ? `${STATUS_COLOR[s]}20` : "var(--card)",
                color:           active ? STATUS_COLOR[s]        : "var(--muted-fg)",
                border:          active ? `1px solid ${STATUS_COLOR[s]}50` : "1px solid var(--border)",
              }}
            >
              {s} · {count}
            </button>
          )
        })}
        <input
          value={kindFilter}
          onChange={e => setKindFilter(e.target.value)}
          placeholder="Filter by kind (e.g. features.regenerate)…"
          style={{
            marginLeft: "auto", padding: "6px 10px", borderRadius: 6,
            border: "1px solid var(--border)", backgroundColor: "var(--bg)",
            color: "var(--fg)", fontSize: 12, minWidth: 240,
            fontFamily: "ui-monospace, monospace",
          }}
        />
      </div>

      {/* ── Loading / error / empty ── */}
      {error && (
        <div style={{ padding: 12, border: "1px solid #ef4444", borderRadius: 8, backgroundColor: "rgba(239,68,68,0.05)", color: "#dc2626", marginBottom: 12 }}>
          Failed to load: {error}
        </div>
      )}

      {loading && tasks.length === 0 && (
        <div style={{ padding: 32, textAlign: "center", color: "var(--muted-fg)" }}>
          <Loader2 style={{ width: 18, height: 18, animation: "spin 1s linear infinite", display: "inline" }} /> Loading…
        </div>
      )}

      {!loading && tasks.length === 0 && !error && (
        <div style={{ padding: 64, textAlign: "center", color: "var(--muted-fg)" }}>
          <Inbox style={{ width: 32, height: 32, margin: "0 auto 12px" }} />
          <p style={{ fontSize: 14 }}>No tasks yet. Background jobs appear here when Nova regenerates a stage or spawns a sub-agent.</p>
        </div>
      )}

      {/* ── Task table ── */}
      {tasks.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {tasks.map(task => (
            <TaskRowCard key={task.id} task={task} onOpen={() => setOpenTaskId(task.id)} />
          ))}

          {hasMore && (
            <button
              onClick={() => fetchTasks(true)}
              style={{
                padding: "8px 16px", margin: "12px auto", borderRadius: 8,
                border: "1px solid var(--border)", backgroundColor: "var(--card)",
                color: "var(--fg)", cursor: "pointer", fontSize: 12, fontWeight: 600,
              }}
            >
              Load older tasks
            </button>
          )}
        </div>
      )}

      {openTaskId && (
        <TaskDetailModal
          taskId={openTaskId}
          onClose={() => setOpenTaskId(null)}
        />
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

// ─── Row ──────────────────────────────────────────────────────────────

function TaskRowCard({ task, onOpen }: { task: TaskRow; onOpen: () => void }) {
  const color = STATUS_COLOR[task.status]
  const ageMs = Date.now() - new Date(task.createdAt).getTime()
  const duration = task.startedAt && task.finishedAt
    ? new Date(task.finishedAt).getTime() - new Date(task.startedAt).getTime()
    : task.startedAt
      ? Date.now() - new Date(task.startedAt).getTime()
      : null

  return (
    <button
      onClick={onOpen}
      style={{
        display: "grid",
        gridTemplateColumns: "auto auto 1fr auto auto auto",
        alignItems: "center", gap: 12,
        padding: "10px 14px", textAlign: "left", cursor: "pointer",
        border: "1px solid var(--border)", borderRadius: 8,
        backgroundColor: "var(--card)",
      }}
    >
      <span style={{
        padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 700,
        backgroundColor: `${color}15`, color, textTransform: "uppercase",
        fontFamily: "ui-monospace, monospace", flexShrink: 0, minWidth: 64, textAlign: "center",
      }}>
        {task.status}
      </span>
      <Wrench style={{ width: 12, height: 12, color: "var(--muted-fg)", flexShrink: 0 }} />
      <code style={{ fontSize: 12, color: "var(--fg)", fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {task.kind}
      </code>
      <span title={`Created ${new Date(task.createdAt).toISOString()}`} style={{ fontSize: 11, color: "var(--muted-fg)", display: "flex", alignItems: "center", gap: 4 }}>
        <Clock style={{ width: 10, height: 10 }} />
        {formatAge(ageMs)} ago
      </span>
      <span style={{ fontSize: 11, color: "var(--muted-fg)", minWidth: 60, textAlign: "right", fontFamily: "ui-monospace, monospace" }}>
        {duration !== null ? formatDuration(duration) : "—"}
      </span>
      <span style={{ fontSize: 11, color: "var(--muted-fg)", minWidth: 70, textAlign: "right", fontFamily: "ui-monospace, monospace" }}>
        {typeof task.tokensUsed === "number" ? `${task.tokensUsed.toLocaleString()} tok` : "—"}
      </span>
    </button>
  )
}

// ─── Detail modal ─────────────────────────────────────────────────────

function TaskDetailModal({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const [task, setTask] = useState<TaskDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showInput, setShowInput]   = useState(false)
  const [showOutput, setShowOutput] = useState(true)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/nova/tasks/${encodeURIComponent(taskId)}`, { cache: "no-store" })
      .then(r => r.ok ? r.json() as Promise<TaskDetail> : Promise.reject(`HTTP ${r.status}`))
      .then(d => { if (!cancelled) setTask(d) })
      .catch(e => { if (!cancelled) setError(String(e)) })
    return () => { cancelled = true }
  }, [taskId])

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 70,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          backgroundColor: "var(--bg)", borderRadius: 12,
          width: 720, maxWidth: "90vw", maxHeight: "85vh",
          border: "1px solid var(--border)",
          display: "flex", flexDirection: "column", overflow: "hidden",
        }}
      >
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, color: "var(--fg)" }}>
            <code>nova.task</code>{" · "}<code style={{ color: A }}>{task?.kind ?? "loading…"}</code>
          </span>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: "var(--muted-fg)", cursor: "pointer", padding: 4 }}>
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: 16, fontFamily: "ui-monospace, monospace", fontSize: 12 }}>
          {error && (
            <div style={{ color: "#dc2626" }}>
              <AlertTriangle style={{ width: 14, height: 14, display: "inline" }} /> Failed: {error}
            </div>
          )}
          {!task && !error && (
            <div style={{ color: "var(--muted-fg)" }}>
              <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite", display: "inline" }} /> Loading task…
            </div>
          )}
          {task && (
            <>
              <KeyValue k="taskId"        v={task.id} />
              <KeyValue k="status"        v={<span style={{ color: STATUS_COLOR[task.status as TaskStatus] }}>{task.status}</span>} />
              <KeyValue k="created"       v={new Date(task.createdAt).toISOString()} />
              <KeyValue k="started"       v={task.startedAt  ? new Date(task.startedAt).toISOString()  : "—"} />
              <KeyValue k="finished"      v={task.finishedAt ? new Date(task.finishedAt).toISOString() : "—"} />
              <KeyValue k="duration"      v={task.durationMs !== null ? formatDuration(task.durationMs) : "—"} />
              <KeyValue k="cost (USD)"    v={typeof task.costUsd    === "number" ? `$${task.costUsd.toFixed(4)}` : "—"} />
              <KeyValue k="tokens used"   v={typeof task.tokensUsed === "number" ? task.tokensUsed.toLocaleString() : "—"} />
              <KeyValue k="refineCount"   v={task.refineCount} />
              {task.error && (
                <div style={{ marginTop: 10, padding: 10, border: "1px solid #ef4444", borderRadius: 6, backgroundColor: "rgba(239,68,68,0.06)", color: "#dc2626", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  <strong>error:</strong> {task.error}
                </div>
              )}

              <Collapsible label="input" open={showInput} setOpen={setShowInput}>
                <pre style={preSx}>{JSON.stringify(task.input, null, 2)}</pre>
              </Collapsible>
              <Collapsible label="output" open={showOutput} setOpen={setShowOutput}>
                <pre style={preSx}>{JSON.stringify(task.output, null, 2)}</pre>
              </Collapsible>
            </>
          )}
        </div>
      </div>
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────

function KeyValue({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 8, padding: "3px 0", borderBottom: "1px dashed var(--border)" }}>
      <span style={{ color: "var(--muted-fg)" }}>{k}</span>
      <span style={{ color: "var(--fg)", wordBreak: "break-all" }}>{v}</span>
    </div>
  )
}

function Collapsible({ label, open, setOpen, children }: {
  label: string
  open: boolean
  setOpen: (v: boolean) => void
  children: React.ReactNode
}) {
  return (
    <div style={{ marginTop: 12 }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          display: "flex", alignItems: "center", gap: 4, width: "100%",
          padding: "6px 0", border: "none", background: "transparent",
          color: "var(--fg)", cursor: "pointer", textAlign: "left",
          fontFamily: "ui-monospace, monospace", fontSize: 12, fontWeight: 700,
          borderTop: "1px solid var(--border)",
        }}
      >
        {open ? <ChevronUp style={{ width: 12, height: 12 }} /> : <ChevronDown style={{ width: 12, height: 12 }} />}
        {label}
      </button>
      {open && children}
    </div>
  )
}

const preSx: React.CSSProperties = {
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 6,
  padding: 10, margin: 0, overflowX: "auto", maxHeight: 320, overflowY: "auto",
  fontSize: 11, color: "var(--fg)",
}

function formatAge(ms: number): string {
  const s = Math.floor(ms / 1000)
  if (s < 60)    return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60)    return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24)    return `${h}h`
  return `${Math.floor(h / 24)}d`
}

function formatDuration(ms: number): string {
  if (ms < 1000)   return `${ms}ms`
  if (ms < 60000)  return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`
}
