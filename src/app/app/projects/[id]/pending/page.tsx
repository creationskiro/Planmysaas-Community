"use client"

/**
 * Pending Changes review page (spec §29.4 — P1.8 full diff UI).
 *
 * Upgrades on top of the P0.7 MVP:
 *   - Group by targetTable with collapsible section headers
 *   - Per-row checkbox + sticky "Apply / Reject N selected" toolbar
 *   - Field-level diff renderer (only changed fields shown,
 *     unchanged fields collapsed behind a "+ N unchanged" toggle)
 *   - Per-table "Accept all in <table>" shortcut
 *
 * API + behaviour unchanged: still POST /pending-changes with
 * { action, changeIds[], reason? }.
 */

import { useMemo, useState } from "react"
import { useParams } from "next/navigation"
import useSWR from "swr"
import {
  CheckCircle2, XCircle, Loader2, RefreshCw,
  AlertTriangle, Inbox, ChevronDown, ChevronRight,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { alertDialog } from "@/components/shared/confirm-dialog"

const A = "#FF7A00"
const GREEN = "#16a34a"
const RED   = "#dc2626"

// ─── Types matching the API ───────────────────────────────────────────

interface PendingChange {
  id:           string
  sessionId:    string
  taskId?:      string | null
  branchId?:    string | null
  targetTable:  string
  targetId?:    string | null
  op:           "create" | "update" | "delete"
  oldValue?:    Record<string, unknown> | null
  newValue?:    Record<string, unknown> | null
  appliedAt?:   string | null
  rejectedAt?:  string | null
  rejectReason?: string | null
  createdAt:    string
}

interface ListResponse {
  changes:  PendingChange[]
  pending:  PendingChange[]
  applied:  PendingChange[]
  rejected: PendingChange[]
  counts:   { total: number; pending: number; applied: number; rejected: number }
}

type BusyKey = string | "selected" | "all" | null
type RejectTarget = string | "selected" | "all" | null

// ─── Fetcher ──────────────────────────────────────────────────────────

const fetcher = async (url: string) => {
  const r = await fetch(url, { cache: "no-store" })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json() as Promise<ListResponse>
}

// ─── Page ─────────────────────────────────────────────────────────────

export default function PendingChangesPage() {
  const params = useParams<{ id: string }>()
  const projectId = params?.id ?? ""

  const { data, error, mutate, isLoading } = useSWR<ListResponse>(
    projectId ? `/api/nova/projects/${projectId}/pending-changes` : null,
    fetcher,
    { refreshInterval: 5000 },
  )

  const [busy, setBusy]                       = useState<BusyKey>(null)
  const [bulkReason, setBulkReason]           = useState("")
  const [rejectTarget, setRejectTarget]       = useState<RejectTarget>(null)
  const [selectedIds, setSelectedIds]         = useState<Set<string>>(new Set())
  const [collapsedTables, setCollapsedTables] = useState<Set<string>>(new Set())

  // Group pending changes by targetTable, preserving createdAt ordering inside each.
  const grouped = useMemo(() => {
    const m = new Map<string, PendingChange[]>()
    for (const c of data?.pending ?? []) {
      const arr = m.get(c.targetTable) ?? []
      arr.push(c)
      m.set(c.targetTable, arr)
    }
    return Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [data?.pending])

  // Stable, sorted list of selected IDs that are *still* pending — guards
  // against acting on rows that already got applied/rejected by SWR refresh.
  const selectedPendingIds = useMemo(() => {
    const pendingSet = new Set((data?.pending ?? []).map(c => c.id))
    return Array.from(selectedIds).filter(id => pendingSet.has(id))
  }, [selectedIds, data?.pending])

  function toggleSelect(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  function toggleSelectGroup(ids: string[]) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      const allSelected = ids.every(id => next.has(id))
      if (allSelected) for (const id of ids) next.delete(id)
      else             for (const id of ids) next.add(id)
      return next
    })
  }

  function toggleCollapseTable(table: string) {
    setCollapsedTables(prev => {
      const next = new Set(prev)
      if (next.has(table)) next.delete(table); else next.add(table)
      return next
    })
  }

  async function act(ids: string[], action: "apply" | "reject", reason?: string, busyKey?: BusyKey) {
    if (ids.length === 0) return
    setBusy(busyKey ?? (ids.length === 1 ? ids[0] : "all"))
    try {
      const res = await fetch(`/api/nova/projects/${projectId}/pending-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, changeIds: ids, reason }),
      })
      if (!res.ok && res.status !== 207) {
        const body = await res.json().catch(() => ({}))
        await alertDialog({ title: "That did not go through", description: body.error ?? res.statusText, tone: "danger" })
      }
      // Drop acted-on ids from selection to keep the toolbar count accurate.
      setSelectedIds(prev => {
        const next = new Set(prev)
        for (const id of ids) next.delete(id)
        return next
      })
      await mutate()
    } finally {
      setBusy(null)
      setRejectTarget(null)
      setBulkReason("")
    }
  }

  function resolveRejectIds(target: RejectTarget): string[] {
    if (!target || !data) return []
    if (target === "all")      return data.pending.map(c => c.id)
    if (target === "selected") return selectedPendingIds
    return [target]
  }

  return (
    <div style={{ padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader
        title="Pending changes"
        description="Changes Nova has staged for your project. Nothing is committed until you accept here."
        action={
          <button
            onClick={() => mutate()}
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

      {/* Counts row */}
      <div style={{ display: "flex", gap: 12, margin: "16px 0", fontSize: 13, color: "var(--muted-fg)" }}>
        <Chip label="pending"  count={data?.counts.pending  ?? 0} color={A}     />
        <Chip label="applied"  count={data?.counts.applied  ?? 0} color={GREEN} />
        <Chip label="rejected" count={data?.counts.rejected ?? 0} color={RED}   />
      </div>

      {error && (
        <div style={{ padding: 12, border: `1px solid ${RED}`, borderRadius: 8, backgroundColor: "rgba(239,68,68,0.04)", color: RED }}>
          Failed to load pending changes: {error.message}
        </div>
      )}

      {isLoading && (
        <div style={{ padding: 24, textAlign: "center", color: "var(--muted-fg)" }}>
          <Loader2 style={{ width: 18, height: 18, animation: "spin 1s linear infinite", display: "inline" }} /> Loading…
        </div>
      )}

      {data && data.pending.length === 0 && !isLoading && <EmptyState />}

      {data && data.pending.length > 0 && (
        <>
          {/* Sticky bulk toolbar */}
          <div style={{
            position: "sticky", top: 0, zIndex: 10,
            display: "flex", gap: 8, padding: 12, marginBottom: 12,
            border: "1px solid var(--border)", borderRadius: 8, backgroundColor: "var(--card)",
            alignItems: "center",
          }}>
            <span style={{ fontSize: 13, color: "var(--muted-fg)" }}>
              {selectedPendingIds.length > 0
                ? `${selectedPendingIds.length} of ${data.pending.length} selected`
                : `${data.pending.length} pending`}
            </span>

            {selectedPendingIds.length > 0 && (
              <button
                onClick={() => setSelectedIds(new Set())}
                disabled={!!busy}
                style={btnLink(!!busy)}
              >
                Clear
              </button>
            )}

            <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
              {selectedPendingIds.length > 0 ? (
                <>
                  <button
                    onClick={() => setRejectTarget("selected")}
                    disabled={!!busy}
                    style={btnSecondary(!!busy)}
                  >
                    <XCircle style={{ width: 14, height: 14 }} /> Reject {selectedPendingIds.length}
                  </button>
                  <button
                    onClick={() => act(selectedPendingIds, "apply", undefined, "selected")}
                    disabled={!!busy}
                    style={btnPrimary(!!busy)}
                  >
                    {busy === "selected"
                      ? <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
                      : <CheckCircle2 style={{ width: 14, height: 14 }} />}
                    Apply {selectedPendingIds.length} selected
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => setRejectTarget("all")}
                    disabled={!!busy}
                    style={btnSecondary(!!busy)}
                  >
                    <XCircle style={{ width: 14, height: 14 }} /> Reject all
                  </button>
                  <button
                    onClick={() => act(data.pending.map(c => c.id), "apply", undefined, "all")}
                    disabled={!!busy}
                    style={btnPrimary(!!busy)}
                  >
                    {busy === "all"
                      ? <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
                      : <CheckCircle2 style={{ width: 14, height: 14 }} />}
                    Accept all
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Grouped list */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {grouped.map(([table, items]) => {
              const collapsed   = collapsedTables.has(table)
              const groupIds    = items.map(c => c.id)
              const allSelected = groupIds.every(id => selectedIds.has(id))
              const someSelected = !allSelected && groupIds.some(id => selectedIds.has(id))

              return (
                <div key={table} style={{
                  border: "1px solid var(--border)", borderRadius: 10,
                  backgroundColor: "var(--card)", overflow: "hidden",
                }}>
                  {/* Group header */}
                  <div style={{
                    display: "flex", alignItems: "center", gap: 10,
                    padding: "10px 12px", borderBottom: collapsed ? "none" : "1px solid var(--border)",
                    backgroundColor: "var(--bg)",
                  }}>
                    <button
                      onClick={() => toggleCollapseTable(table)}
                      style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--fg)", display: "flex", alignItems: "center", padding: 2 }}
                      aria-label={collapsed ? "Expand group" : "Collapse group"}
                    >
                      {collapsed
                        ? <ChevronRight style={{ width: 14, height: 14 }} />
                        : <ChevronDown  style={{ width: 14, height: 14 }} />}
                    </button>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      ref={el => { if (el) el.indeterminate = someSelected }}
                      onChange={() => toggleSelectGroup(groupIds)}
                      style={{ cursor: "pointer", accentColor: A }}
                      aria-label={`Select all ${items.length} ${table} changes`}
                    />
                    <code style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", fontFamily: "ui-monospace, monospace" }}>
                      {table}
                    </code>
                    <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>
                      ({items.length} change{items.length === 1 ? "" : "s"})
                    </span>
                    <button
                      onClick={() => act(groupIds, "apply", undefined, `group:${table}`)}
                      disabled={!!busy}
                      style={{ ...btnLink(!!busy), marginLeft: "auto", color: A, fontWeight: 600 }}
                    >
                      Accept all in {table}
                    </button>
                  </div>

                  {/* Group rows */}
                  {!collapsed && (
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      {items.map((c, i) => (
                        <ChangeRow
                          key={c.id}
                          change={c}
                          selected={selectedIds.has(c.id)}
                          onToggleSelect={() => toggleSelect(c.id)}
                          busy={busy === c.id || busy === "all" || busy === "selected" || busy === `group:${table}`}
                          onAccept={() => act([c.id], "apply")}
                          onReject={() => setRejectTarget(c.id)}
                          showDivider={i < items.length - 1}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Reject dialog (single / selected / all) */}
      {rejectTarget && (
        <RejectDialog
          onCancel={() => { setRejectTarget(null); setBulkReason("") }}
          onConfirm={async () => {
            const ids = resolveRejectIds(rejectTarget)
            const busyKey: BusyKey = rejectTarget === "all"      ? "all"
                                  : rejectTarget === "selected" ? "selected"
                                  : rejectTarget
            await act(ids, "reject", bulkReason || undefined, busyKey)
          }}
          reason={bulkReason}
          setReason={setBulkReason}
          count={resolveRejectIds(rejectTarget).length}
        />
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

// ─── Subcomponents ────────────────────────────────────────────────────

function Chip({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <span style={{
      padding: "4px 10px", borderRadius: 999,
      backgroundColor: `${color}15`, color, fontWeight: 600, fontSize: 12,
    }}>
      {count} {label}
    </span>
  )
}

function EmptyState() {
  return (
    <div style={{ padding: 64, textAlign: "center", color: "var(--muted-fg)" }}>
      <Inbox style={{ width: 32, height: 32, margin: "0 auto 12px" }} />
      <p style={{ fontSize: 14 }}>No pending changes. Nova will stage proposals here when you ask it to update something.</p>
    </div>
  )
}

function ChangeRow({ change, selected, onToggleSelect, busy, onAccept, onReject, showDivider }: {
  change:         PendingChange
  selected:       boolean
  onToggleSelect: () => void
  busy:           boolean
  onAccept:       () => void
  onReject:       () => void
  showDivider:    boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const opColor = change.op === "create" ? GREEN : change.op === "delete" ? RED : A

  return (
    <div style={{
      padding: "10px 12px",
      borderBottom: showDivider ? "1px solid var(--border)" : "none",
      backgroundColor: selected ? `${A}08` : "transparent",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          style={{ cursor: "pointer", accentColor: A }}
          aria-label={`Select ${change.targetTable} ${change.op}`}
        />
        <span style={{
          padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 700,
          backgroundColor: `${opColor}15`, color: opColor, textTransform: "uppercase",
        }}>
          {change.op}
        </span>
        {change.targetId && (
          <code style={{ fontSize: 11, fontFamily: "ui-monospace, monospace", color: "var(--muted-fg)" }}>
            #{change.targetId.slice(-6)}
          </code>
        )}
        <span style={{ fontSize: 11, color: "var(--muted-fg)", marginLeft: "auto" }}>
          {new Date(change.createdAt).toLocaleString()}
        </span>
        <button
          onClick={() => setExpanded(!expanded)}
          style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 4, background: "transparent", color: "var(--fg)", cursor: "pointer", fontSize: 11 }}
        >
          {expanded ? "Hide diff" : "Show diff"}
        </button>
        <button
          onClick={onReject}
          disabled={busy}
          style={btnGhost(busy)}
          aria-label="Reject change"
        >
          <XCircle style={{ width: 14, height: 14 }} />
        </button>
        <button
          onClick={onAccept}
          disabled={busy}
          style={btnPrimary(busy)}
          aria-label="Accept change"
        >
          {busy
            ? <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
            : <CheckCircle2 style={{ width: 14, height: 14 }} />}
          Accept
        </button>
      </div>

      {expanded && (
        <div style={{ marginTop: 10 }}>
          <DiffView op={change.op} oldValue={change.oldValue ?? null} newValue={change.newValue ?? null} />
        </div>
      )}
    </div>
  )
}

function RejectDialog({ onCancel, onConfirm, reason, setReason, count }: {
  onCancel:  () => void
  onConfirm: () => void
  reason:    string
  setReason: (s: string) => void
  count:     number
}) {
  return (
    <div style={{
      position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)",
      display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50,
    }}>
      <div style={{
        backgroundColor: "var(--bg)", padding: 24, borderRadius: 12,
        maxWidth: 420, width: "90%", border: "1px solid var(--border)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <AlertTriangle style={{ width: 18, height: 18, color: RED }} />
          <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
            Reject {count} change{count === 1 ? "" : "s"}?
          </h3>
        </div>
        <p style={{ fontSize: 13, color: "var(--muted-fg)", marginBottom: 12 }}>
          The change won&apos;t be applied. You can capture a reason so Nova learns from this.
        </p>
        <textarea
          value={reason}
          onChange={e => setReason(e.target.value.slice(0, 500))}
          placeholder="Why reject? (optional, ≤500 chars)"
          rows={3}
          style={{
            width: "100%", padding: 10, borderRadius: 6,
            border: "1px solid var(--border)", backgroundColor: "var(--card)",
            color: "var(--fg)", fontSize: 13, fontFamily: "inherit", resize: "vertical",
          }}
        />
        <div style={{ display: "flex", gap: 8, marginTop: 12, justifyContent: "flex-end" }}>
          <button onClick={onCancel} style={btnSecondary(false)}>Cancel</button>
          <button onClick={onConfirm} style={{ ...btnPrimary(false), backgroundColor: RED }}>
            Reject
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Diff renderer ────────────────────────────────────────────────────

/**
 * Renders a smart diff:
 *  - create → all newValue fields shown as additions
 *  - delete → all oldValue fields shown as removals
 *  - update → only changed fields shown side-by-side; unchanged collapsed
 */
function DiffView({ op, oldValue, newValue }: {
  op:       "create" | "update" | "delete"
  oldValue: Record<string, unknown> | null
  newValue: Record<string, unknown> | null
}) {
  if (op === "create") {
    if (!newValue || Object.keys(newValue).length === 0) {
      return <EmptyDiff label="Create with no payload." />
    }
    return (
      <div style={{ border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" }}>
        {Object.entries(newValue).map(([k, v]) => (
          <FieldRow key={k} field={k} side="add" value={v} />
        ))}
      </div>
    )
  }

  if (op === "delete") {
    if (!oldValue || Object.keys(oldValue).length === 0) {
      return <EmptyDiff label="Deletes a record (no snapshot captured)." />
    }
    return (
      <div style={{ border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" }}>
        {Object.entries(oldValue).map(([k, v]) => (
          <FieldRow key={k} field={k} side="remove" value={v} />
        ))}
      </div>
    )
  }

  // op === "update"
  const oldObj = oldValue ?? {}
  const newObj = newValue ?? {}
  const allFields = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).sort()

  const changed: string[]   = []
  const unchanged: string[] = []
  for (const f of allFields) {
    if (deepEqual(oldObj[f], newObj[f])) unchanged.push(f)
    else                                 changed.push(f)
  }

  if (changed.length === 0) {
    return <EmptyDiff label="No field-level differences detected." />
  }

  return (
    <div>
      <div style={{ border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" }}>
        {changed.map(f => (
          <UpdateFieldRow
            key={f}
            field={f}
            oldVal={oldObj[f]}
            newVal={newObj[f]}
          />
        ))}
      </div>
      {unchanged.length > 0 && (
        <UnchangedToggle fields={unchanged} obj={newObj} />
      )}
    </div>
  )
}

function FieldRow({ field, side, value }: {
  field: string
  side:  "add" | "remove"
  value: unknown
}) {
  const color = side === "add" ? GREEN : RED
  const sign  = side === "add" ? "+" : "-"
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "20px 160px 1fr", gap: 8,
      padding: "6px 10px", borderTop: "1px solid var(--border)",
      backgroundColor: `${color}08`, fontSize: 12, fontFamily: "ui-monospace, monospace",
    }}>
      <span style={{ color, fontWeight: 700 }}>{sign}</span>
      <span style={{ color: "var(--muted-fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{field}</span>
      <span style={{ color, wordBreak: "break-word" }}>{formatValue(value)}</span>
    </div>
  )
}

function UpdateFieldRow({ field, oldVal, newVal }: {
  field: string; oldVal: unknown; newVal: unknown
}) {
  return (
    <div style={{ borderTop: "1px solid var(--border)" }}>
      <div style={{
        padding: "4px 10px", fontSize: 11, fontWeight: 700, color: "var(--muted-fg)",
        backgroundColor: "var(--bg)", fontFamily: "ui-monospace, monospace",
      }}>
        {field}
      </div>
      <div style={{
        display: "grid", gridTemplateColumns: "20px 1fr", gap: 8,
        padding: "4px 10px", backgroundColor: `${RED}08`,
        fontSize: 12, fontFamily: "ui-monospace, monospace",
      }}>
        <span style={{ color: RED, fontWeight: 700 }}>−</span>
        <span style={{ color: RED, wordBreak: "break-word", whiteSpace: "pre-wrap" }}>{formatValue(oldVal)}</span>
      </div>
      <div style={{
        display: "grid", gridTemplateColumns: "20px 1fr", gap: 8,
        padding: "4px 10px", backgroundColor: `${GREEN}08`,
        fontSize: 12, fontFamily: "ui-monospace, monospace",
      }}>
        <span style={{ color: GREEN, fontWeight: 700 }}>+</span>
        <span style={{ color: GREEN, wordBreak: "break-word", whiteSpace: "pre-wrap" }}>{formatValue(newVal)}</span>
      </div>
    </div>
  )
}

function UnchangedToggle({ fields, obj }: { fields: string[]; obj: Record<string, unknown> }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ marginTop: 6 }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          background: "transparent", border: "none", cursor: "pointer",
          color: "var(--muted-fg)", fontSize: 11, padding: 0,
          display: "flex", alignItems: "center", gap: 4,
        }}
      >
        {open ? <ChevronDown style={{ width: 12, height: 12 }} /> : <ChevronRight style={{ width: 12, height: 12 }} />}
        {fields.length} unchanged field{fields.length === 1 ? "" : "s"}
      </button>
      {open && (
        <div style={{ marginTop: 4, border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" }}>
          {fields.map(f => (
            <div key={f} style={{
              display: "grid", gridTemplateColumns: "160px 1fr", gap: 8,
              padding: "4px 10px", borderTop: "1px solid var(--border)",
              fontSize: 12, fontFamily: "ui-monospace, monospace", color: "var(--muted-fg)",
            }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f}</span>
              <span style={{ wordBreak: "break-word" }}>{formatValue(obj[f])}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function EmptyDiff({ label }: { label: string }) {
  return (
    <div style={{
      padding: 10, fontSize: 12, color: "var(--muted-fg)",
      border: "1px dashed var(--border)", borderRadius: 6, textAlign: "center",
    }}>
      {label}
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────

/** Stable JSON-based comparison — fine for the small JSON blobs Nova stages. */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null) return false
  if (typeof a !== "object" || typeof b !== "object") return false
  try { return JSON.stringify(a) === JSON.stringify(b) }
  catch { return false }
}

/** Render a single field value for the diff. Truncates long blobs. */
function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "—"
  if (typeof v === "string") return v.length > 400 ? v.slice(0, 400) + "…" : v
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  try {
    const s = JSON.stringify(v, null, 2)
    return s.length > 800 ? s.slice(0, 800) + "…" : s
  } catch { return String(v) }
}

// ─── Style helpers ────────────────────────────────────────────────────

function btnPrimary(disabled: boolean): React.CSSProperties {
  return {
    padding: "6px 12px", borderRadius: 6, border: "none",
    backgroundColor: disabled ? "var(--muted)" : A, color: "white",
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600,
  }
}

function btnSecondary(disabled: boolean): React.CSSProperties {
  return {
    padding: "6px 12px", borderRadius: 6, border: "1px solid var(--border)",
    backgroundColor: "var(--card)", color: "var(--fg)",
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600,
  }
}

function btnGhost(disabled: boolean): React.CSSProperties {
  return {
    padding: "6px 8px", borderRadius: 6, border: "1px solid var(--border)",
    backgroundColor: "transparent", color: "var(--fg)",
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex", alignItems: "center", justifyContent: "center",
    opacity: disabled ? 0.5 : 1,
  }
}

function btnLink(disabled: boolean): React.CSSProperties {
  return {
    padding: "4px 8px", borderRadius: 4, border: "none", background: "transparent",
    color: "var(--muted-fg)", fontSize: 11, fontWeight: 500,
    cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
  }
}
