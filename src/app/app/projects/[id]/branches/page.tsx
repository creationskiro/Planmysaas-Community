"use client"

/**
 * Branches page (spec §24, P2.7).
 *
 * Three states wired into one page so the user never leaves it:
 *   1. List + "New branch" — shows every branch under this project,
 *      grouped by status; click "Compare" to switch into compare mode.
 *   2. Compare mode — pick A + B from the list, render their tasks
 *      side-by-side (kind ↔ kind). Each task block shows summary fields
 *      from worker output (data model count, summary text, etc.).
 *   3. New branch modal — name + structured override fields + which
 *      regenerate kinds to fork. POST /branches handles spawn.
 *
 * Data path: page polls /branches every 4s while exploring tasks are
 * still spawning. Compare detail uses /branches/[branchId] for each pick.
 */

import { useEffect, useMemo, useState } from "react"
import { useParams } from "next/navigation"
import useSWR, { useSWRConfig } from "swr"
import {
  GitBranch, Plus, Loader2, AlertTriangle, X, Trash2, GitCompare, GitMerge,
  Network, List, Code2, Layout, Milestone, Wand2, ChevronRight, ChevronDown,
  Sparkles, CheckCircle2,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { confirmAction } from "@/components/shared/confirm-dialog"

const A = "#FF7A00"
const ARCHIVED_BG = "rgba(120,120,120,0.06)"

// ─── Shared types ─────────────────────────────────────────────────────

interface BranchRow {
  id:              string
  parentSessionId: string
  name:            string
  status:          "exploring" | "winning" | "archived"
  contextOverride: { extraPrompt?: string; targetAudience?: string; excludedModules?: string[]; techConstraints?: string }
  archivedReason?: string | null
  createdAt:       string
  archivedAt?:     string | null
  taskCount:       number
  completedCount:  number
}

interface ListResponse {
  branches:  BranchRow[]
  projectId: string
}

interface CompareItem {
  taskId:     string
  kind:       string
  status:     string
  output:     unknown
  finishedAt: string | null
  costUsd:    number | null
}
interface DetailResponse { branch: BranchRow; compare: CompareItem[] }

const ALL_KINDS = [
  { kind: "architecture.regenerate", label: "Architecture",       icon: Network   },
  { kind: "features.regenerate",     label: "Features",           icon: List      },
  { kind: "phases.regenerate",       label: "Phases",             icon: Milestone },
  { kind: "tech_design.regenerate",  label: "Tech Design",        icon: Code2     },
  { kind: "prompts.regenerate",      label: "Prompts",            icon: Wand2     },
] as const
type KindMeta = (typeof ALL_KINDS)[number]

const fetcher = async (url: string) => {
  const r = await fetch(url, { cache: "no-store" })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

// ─── Page ─────────────────────────────────────────────────────────────

export default function BranchesPage() {
  const params = useParams<{ id: string }>()
  const projectId = params?.id ?? ""

  const { data, error, isLoading, mutate } = useSWR<ListResponse>(
    projectId ? `/api/nova/projects/${projectId}/branches` : null,
    fetcher,
    {
      refreshInterval: (latest) => {
        if (!latest?.branches?.length) return 0
        // Keep polling while any branch has incomplete tasks.
        const stillSpawning = latest.branches.some(b =>
          b.status === "exploring" && b.completedCount < b.taskCount,
        )
        return stillSpawning ? 4000 : 0
      },
    },
  )

  const [showNew,    setShowNew]    = useState(false)
  const [compareIds, setCompareIds] = useState<{ a?: string; b?: string }>({})

  const exploring = useMemo(
    () => (data?.branches ?? []).filter(b => b.status !== "archived"),
    [data?.branches],
  )
  const archived = useMemo(
    () => (data?.branches ?? []).filter(b => b.status === "archived"),
    [data?.branches],
  )

  const inCompareMode = !!(compareIds.a && compareIds.b)

  return (
    <div style={{ padding: 24, maxWidth: 1280, margin: "0 auto" }}>
      <PageHeader
        title="Branches"
        description="Fork a regenerate run with a different context (B2B vs B2C, payments-vs-no-payments, etc.) and compare outputs side-by-side."
        action={
          <button onClick={() => setShowNew(true)} style={btnPrimary(false)}>
            <Plus style={{ width: 14, height: 14 }} /> New branch
          </button>
        }
      />

      {error && (
        <div style={errBox}>
          <AlertTriangle style={{ width: 14, height: 14 }} /> {error.message}
        </div>
      )}

      {isLoading && (
        <div style={{ padding: 24, textAlign: "center", color: "var(--muted-fg)" }}>
          <Loader2 style={{ width: 18, height: 18, animation: "spin 1s linear infinite", display: "inline" }} /> Loading branches…
        </div>
      )}

      {!isLoading && exploring.length === 0 && archived.length === 0 && (
        <EmptyState onNew={() => setShowNew(true)} />
      )}

      {/* Active branch list */}
      {exploring.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <SectionLabel>Active ({exploring.length} of 3 max)</SectionLabel>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
            {exploring.map(b => (
              <BranchCard
                key={b.id}
                branch={b}
                projectId={projectId}
                pickedA={compareIds.a === b.id}
                pickedB={compareIds.b === b.id}
                onPickA={() => setCompareIds(p => ({ ...p, a: b.id }))}
                onPickB={() => setCompareIds(p => ({ ...p, b: b.id }))}
                onDeleted={() => { setCompareIds({}); void mutate() }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Compare panel — appears only when both A + B picked */}
      {inCompareMode && (
        <ComparePane
          projectId={projectId}
          aId={compareIds.a!}
          bId={compareIds.b!}
          onClose={() => setCompareIds({})}
        />
      )}

      {/* Archived */}
      {archived.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <SectionLabel muted>Archived ({archived.length})</SectionLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {archived.map(b => (
              <div key={b.id} style={{
                padding: "8px 12px", borderRadius: 6,
                backgroundColor: ARCHIVED_BG, border: "1px solid var(--border)",
                display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "var(--muted-fg)",
              }}>
                <GitBranch style={{ width: 12, height: 12 }} />
                <span style={{ fontWeight: 600 }}>{b.name}</span>
                <span>· {b.archivedReason ?? "archived"}</span>
                <span style={{ marginLeft: "auto" }}>{new Date(b.archivedAt ?? b.createdAt).toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showNew && (
        <NewBranchModal
          projectId={projectId}
          onClose={() => setShowNew(false)}
          onCreated={() => { setShowNew(false); void mutate() }}
        />
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

// ─── Empty state ──────────────────────────────────────────────────────

function EmptyState({ onNew }: { onNew: () => void }) {
  return (
    <div style={{ padding: 64, textAlign: "center", color: "var(--muted-fg)", border: "1px dashed var(--border)", borderRadius: 8, marginTop: 16 }}>
      <GitBranch style={{ width: 28, height: 28, margin: "0 auto 12px" }} />
      <p style={{ fontSize: 14, margin: "0 0 6px 0" }}>No branches yet.</p>
      <p style={{ fontSize: 12, margin: "0 0 16px 0", maxWidth: 480, marginInline: "auto" }}>
        Branches let you regenerate the same stage with different overrides — e.g. <i>B2B vs B2C target audience</i> — then compare outputs side-by-side and cherry-pick.
      </p>
      <button onClick={onNew} style={btnPrimary(false)}>
        <Plus style={{ width: 14, height: 14 }} /> Create your first branch
      </button>
    </div>
  )
}

function SectionLabel({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <p style={{
      fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase",
      color: muted ? "var(--muted-fg)" : "var(--fg)", margin: "0 0 8px 0",
    }}>{children}</p>
  )
}

// ─── Branch card ──────────────────────────────────────────────────────

function BranchCard({ branch, projectId, pickedA, pickedB, onPickA, onPickB, onDeleted }: {
  branch:    BranchRow
  projectId: string
  pickedA:   boolean
  pickedB:   boolean
  onPickA:   () => void
  onPickB:   () => void
  onDeleted: () => void
}) {
  const [busy, setBusy] = useState(false)
  const isPicked = pickedA || pickedB

  async function archive() {
    const { confirmed } = await confirmAction({
      title: `Archive branch "${branch.name}"?`,
      description: "It leaves the active list but keeps its history.",
      confirmLabel: "Archive branch",
      recoveryNote: "Archived branches can be reopened.",
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await fetch(`/api/nova/projects/${projectId}/branches/${branch.id}`, { method: "DELETE" })
      onDeleted()
    } finally { setBusy(false) }
  }

  const o = branch.contextOverride
  const overrideLines: string[] = []
  if (o.targetAudience)  overrideLines.push(`Audience: ${o.targetAudience}`)
  if (o.techConstraints) overrideLines.push(`Tech: ${o.techConstraints}`)
  if (o.excludedModules?.length) overrideLines.push(`Exclude: ${o.excludedModules.join(", ")}`)

  return (
    <div style={{
      padding: 12, borderRadius: 10,
      border: `1px solid ${isPicked ? A : "var(--border)"}`,
      backgroundColor: "var(--card)",
      display: "flex", flexDirection: "column", gap: 8,
      boxShadow: isPicked ? `0 0 0 2px ${A}25` : "none",
      transition: "all 0.15s",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <GitBranch style={{ width: 14, height: 14, color: A }} />
        <span style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
          {branch.name}
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--muted-fg)" }}>
        {branch.completedCount}/{branch.taskCount} tasks
        {branch.completedCount < branch.taskCount && (
          <Loader2 style={{ width: 11, height: 11, animation: "spin 1s linear infinite" }} />
        )}
      </div>

      {overrideLines.length > 0 && (
        <div style={{ fontSize: 11, color: "var(--muted-fg)", lineHeight: 1.4 }}>
          {overrideLines.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}

      <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
        <button
          onClick={onPickA}
          style={{ ...btnSmallSelectable(pickedA), flex: 1 }}
        >
          {pickedA ? "✓ A" : "Pick as A"}
        </button>
        <button
          onClick={onPickB}
          style={{ ...btnSmallSelectable(pickedB), flex: 1 }}
        >
          {pickedB ? "✓ B" : "Pick as B"}
        </button>
        <button onClick={archive} disabled={busy} style={btnGhost(busy)} aria-label="Archive">
          <Trash2 style={{ width: 12, height: 12 }} />
        </button>
      </div>
    </div>
  )
}

// ─── Compare pane ─────────────────────────────────────────────────────

function ComparePane({ projectId, aId, bId, onClose }: {
  projectId: string; aId: string; bId: string; onClose: () => void
}) {
  const a = useSWR<DetailResponse>(`/api/nova/projects/${projectId}/branches/${aId}`, fetcher)
  const b = useSWR<DetailResponse>(`/api/nova/projects/${projectId}/branches/${bId}`, fetcher)

  // Per-kind cherry-pick state. Key = kind, value = "a" | "b" | undefined.
  const [picks, setPicks] = useState<Record<string, "a" | "b">>({})
  const [merging, setMerging] = useState(false)
  const [mergeMsg, setMergeMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null)
  const { mutate: mutateAll } = useSWRConfig()

  if (a.error || b.error) {
    return (
      <div style={{ ...errBox, marginTop: 16 }}>
        <AlertTriangle style={{ width: 14, height: 14 }} /> Failed to load compare detail.
      </div>
    )
  }
  if (!a.data || !b.data) {
    return (
      <div style={{ padding: 24, textAlign: "center", color: "var(--muted-fg)", marginTop: 16 }}>
        <Loader2 style={{ width: 16, height: 16, animation: "spin 1s linear infinite", display: "inline" }} /> Loading compare…
      </div>
    )
  }

  const aMap = new Map(a.data.compare.map(c => [c.kind, c]))
  const bMap = new Map(b.data.compare.map(c => [c.kind, c]))
  const allKinds = ALL_KINDS.filter(k => aMap.has(k.kind) || bMap.has(k.kind))

  function pickKind(kind: string, side: "a" | "b") {
    setPicks(prev => {
      const next = { ...prev }
      if (next[kind] === side) delete next[kind]   // toggle off when re-clicking same side
      else                     next[kind] = side
      return next
    })
  }

  const pickCount = Object.keys(picks).length

  async function merge() {
    if (pickCount === 0) return
    const { confirmed } = await confirmAction({
      title: `Merge ${pickCount} pick${pickCount === 1 ? "" : "s"}?`,
      description: "The picks are written into the project.",
      details: ["Sibling exploring branches in this session are archived."],
      confirmLabel: "Merge picks",
    })
    if (!confirmed) return
    setMerging(true); setMergeMsg(null)
    try {
      const payload = {
        picks: Object.entries(picks).map(([kind, side]) => ({
          branchId: side === "a" ? aId : bId,
          kind,
        })),
      }
      const res = await fetch(`/api/nova/projects/${projectId}/branches/merge`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMergeMsg({ kind: "err", text: data?.error ?? `HTTP ${res.status}` })
        return
      }
      setMergeMsg({ kind: "ok", text: `Merged ${data.winners?.length ?? 0} pick(s); archived ${data.archived?.length ?? 0} sibling branch(es).` })
      void mutateAll(`/api/nova/projects/${projectId}/branches`)
      void mutateAll(`/api/nova/projects/${projectId}/branches/${aId}`)
      void mutateAll(`/api/nova/projects/${projectId}/branches/${bId}`)
      setPicks({})
    } catch (e) {
      setMergeMsg({ kind: "err", text: e instanceof Error ? e.message : "Network error" })
    } finally { setMerging(false) }
  }

  return (
    <div style={{ marginTop: 24 }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 10, padding: "10px 14px",
        backgroundColor: "var(--card)", border: `1px solid ${A}`, borderRadius: 8,
        position: "sticky", top: 0, zIndex: 5, flexWrap: "wrap",
      }}>
        <GitCompare style={{ width: 16, height: 16, color: A }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>
          Comparing <span style={{ color: A }}>{a.data.branch.name}</span> vs <span style={{ color: A }}>{b.data.branch.name}</span>
        </span>
        {pickCount > 0 && (
          <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>
            · {pickCount} pick{pickCount === 1 ? "" : "s"} selected
          </span>
        )}
        <div style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}>
          <button
            onClick={merge}
            disabled={pickCount === 0 || merging}
            style={btnPrimary(pickCount === 0 || merging)}
          >
            {merging
              ? <Loader2 style={{ width: 13, height: 13, animation: "spin 1s linear infinite" }} />
              : <GitMerge style={{ width: 13, height: 13 }} />}
            Merge {pickCount > 0 ? pickCount : ""} pick{pickCount === 1 ? "" : "s"}
          </button>
          <button onClick={onClose} style={btnGhost(false)} aria-label="Close compare">
            <X style={{ width: 14, height: 14 }} />
          </button>
        </div>
      </div>

      {mergeMsg && (
        <div style={{
          marginTop: 8, padding: 10, borderRadius: 6, fontSize: 12,
          display: "flex", alignItems: "center", gap: 6,
          backgroundColor: mergeMsg.kind === "ok" ? "rgba(22,163,74,0.08)" : "rgba(239,68,68,0.08)",
          color: mergeMsg.kind === "ok" ? "#16a34a" : "#dc2626",
          border: `1px solid ${mergeMsg.kind === "ok" ? "#16a34a" : "#ef4444"}`,
        }}>
          {mergeMsg.kind === "ok"
            ? <CheckCircle2 style={{ width: 14, height: 14 }} />
            : <AlertTriangle style={{ width: 14, height: 14 }} />}
          {mergeMsg.text}
        </div>
      )}

      {allKinds.length === 0 ? (
        <div style={{ padding: 32, textAlign: "center", color: "var(--muted-fg)" }}>
          Both branches have no completed tasks yet — wait a moment and refresh.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
          {allKinds.map(k => (
            <CompareRow
              key={k.kind}
              meta={k}
              a={aMap.get(k.kind)}
              b={bMap.get(k.kind)}
              picked={picks[k.kind]}
              onPick={(side) => pickKind(k.kind, side)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function CompareRow({ meta, a, b, picked, onPick }: {
  meta:    KindMeta
  a?:      CompareItem
  b?:      CompareItem
  picked?: "a" | "b"
  onPick:  (side: "a" | "b") => void
}) {
  const [open, setOpen] = useState(true)
  const Icon = meta.icon
  // Only allow a pick on this row if at least one side has a complete task.
  const aPickable = a?.status === "complete"
  const bPickable = b?.status === "complete"
  return (
    <div style={{
      border: `1px solid ${picked ? A : "var(--border)"}`, borderRadius: 10,
      backgroundColor: "var(--card)", overflow: "hidden",
      boxShadow: picked ? `0 0 0 2px ${A}25` : "none",
    }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 8, padding: "10px 14px",
        backgroundColor: "var(--bg)", borderBottom: open ? "1px solid var(--border)" : "none",
        cursor: "pointer",
      }} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown style={{ width: 14, height: 14 }} /> : <ChevronRight style={{ width: 14, height: 14 }} />}
        <Icon style={{ width: 14, height: 14, color: A }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>{meta.label}</span>
        {picked && (
          <span style={{
            marginLeft: "auto", padding: "1px 8px", borderRadius: 4,
            fontSize: 10, fontWeight: 700, backgroundColor: `${A}15`, color: A, textTransform: "uppercase",
          }}>
            picked: {picked.toUpperCase()}
          </span>
        )}
      </div>
      {open && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0 }}>
          <CompareCell side="A" item={a} picked={picked === "a"} pickable={aPickable} onPick={() => onPick("a")} />
          <CompareCell side="B" item={b} picked={picked === "b"} pickable={bPickable} onPick={() => onPick("b")} />
        </div>
      )}
    </div>
  )
}

function CompareCell({ side, item, picked, pickable, onPick }: {
  side:     "A" | "B"
  item?:    CompareItem
  picked?:  boolean
  pickable?: boolean
  onPick?:  () => void
}) {
  const borderLeft = side === "B" ? "1px solid var(--border)" : "none"
  if (!item) {
    return (
      <div style={{ padding: 14, borderLeft, color: "var(--muted-fg)", fontSize: 12, fontStyle: "italic" }}>
        Branch {side} did not run this kind.
      </div>
    )
  }

  const isComplete = item.status === "complete"
  const summary = summarizeOutput(item.output)

  return (
    <div style={{
      padding: 14, borderLeft,
      backgroundColor: picked ? `${A}08` : "transparent",
      transition: "background-color 0.15s",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <span style={{
          padding: "1px 8px", borderRadius: 4, fontSize: 10, fontWeight: 700,
          backgroundColor: isComplete ? "rgba(22,163,74,0.12)" : "rgba(245,158,11,0.12)",
          color: isComplete ? "#16a34a" : "#f59e0b",
          textTransform: "uppercase",
        }}>
          {item.status}
        </span>
        {item.costUsd != null && (
          <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>${item.costUsd.toFixed(4)}</span>
        )}
        {pickable && onPick && (
          <button
            onClick={onPick}
            title={picked ? "Click again to unpick" : `Pick branch ${side} for this kind`}
            style={{
              marginLeft: "auto",
              padding: "3px 10px", borderRadius: 4, fontSize: 11, fontWeight: 700,
              border: `1px solid ${picked ? A : "var(--border)"}`,
              backgroundColor: picked ? A : "var(--card)",
              color: picked ? "white" : "var(--fg)",
              cursor: "pointer",
            }}
          >
            {picked ? "✓ Picked" : `Pick ${side}`}
          </button>
        )}
      </div>
      {summary.headline && (
        <p style={{ fontSize: 12, color: "var(--fg)", margin: "0 0 8px 0", lineHeight: 1.5 }}>
          {summary.headline}
        </p>
      )}
      {summary.metrics.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {summary.metrics.map((m, i) => (
            <span key={i} style={{
              padding: "2px 8px", borderRadius: 4, fontSize: 11,
              backgroundColor: "var(--bg)", border: "1px solid var(--border)",
              color: "var(--muted-fg)",
            }}>
              <b style={{ color: "var(--fg)" }}>{m.value}</b> {m.label}
            </span>
          ))}
        </div>
      )}
      {summary.fullText && (
        <details style={{ marginTop: 6 }}>
          <summary style={{ fontSize: 11, color: "var(--muted-fg)", cursor: "pointer" }}>
            Raw output
          </summary>
          <pre style={{
            marginTop: 6, padding: 8, borderRadius: 6,
            backgroundColor: "var(--bg)", border: "1px solid var(--border)",
            fontSize: 11, fontFamily: "ui-monospace, monospace",
            overflowX: "auto", maxHeight: 240, whiteSpace: "pre-wrap",
          }}>{summary.fullText}</pre>
        </details>
      )}
    </div>
  )
}

// ─── New branch modal ─────────────────────────────────────────────────

function NewBranchModal({ projectId, onClose, onCreated }: {
  projectId: string; onClose: () => void; onCreated: () => void
}) {
  const [parentSessionId, setParentSessionId] = useState("")
  const [name, setName]                        = useState("")
  const [targetAudience, setTargetAudience]    = useState("")
  const [excluded, setExcluded]                = useState("")
  const [techConstraints, setTechConstraints]  = useState("")
  const [extraPrompt, setExtraPrompt]          = useState("")
  const [kinds, setKinds]                      = useState<Set<string>>(() => new Set(["features.regenerate"]))
  const [busy, setBusy]                        = useState(false)
  // Rich error: text + optional reason code so we can render an upgrade
  // CTA when the API returns 402 paid-tier-required / insufficient-credits.
  const [err, setErr]                          = useState<{ text: string; reason?: string; details?: string } | null>(null)
  const { mutate } = useSWRConfig()

  useEffect(() => {
    // Defensive cleanup — see comment in nova/hooks/page.tsx.
    let orig = ""
    try { orig = document.body.style.overflow; document.body.style.overflow = "hidden" } catch { /* body unavailable */ }
    return () => { try { if (document?.body?.style) document.body.style.overflow = orig } catch { /* unmount race */ } }
  }, [])

  function toggleKind(k: string) {
    setKinds(prev => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k); else next.add(k)
      return next
    })
  }

  async function submit() {
    setBusy(true); setErr(null)
    try {
      const res = await fetch(`/api/nova/projects/${projectId}/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentSessionId: parentSessionId.trim(),
          name: name.trim(),
          contextOverride: {
            ...(extraPrompt.trim()     ? { extraPrompt: extraPrompt.trim() } : {}),
            ...(targetAudience.trim()  ? { targetAudience: targetAudience.trim() } : {}),
            ...(techConstraints.trim() ? { techConstraints: techConstraints.trim() } : {}),
            ...(excluded.trim()        ? { excludedModules: excluded.split(",").map(s => s.trim()).filter(Boolean) } : {}),
          },
          kinds: Array.from(kinds),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const reason = typeof data?.error === "string" ? data.error : undefined
        const text   = reason ?? `HTTP ${res.status}`
        setErr({ text, reason, details: data?.details })
        return
      }
      void mutate(`/api/nova/projects/${projectId}/branches`)
      onCreated()
    } catch (e) {
      setErr({ text: e instanceof Error ? e.message : "Network error" })
    } finally { setBusy(false) }
  }

  const canSubmit = parentSessionId.trim() && name.trim() && kinds.size > 0 && !busy

  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={modalBackdrop}>
      <div onClick={e => e.stopPropagation()} style={modalCard}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Sparkles style={{ width: 18, height: 18, color: A }} />
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", margin: 0 }}>New branch</h2>
          <button onClick={onClose} style={iconBtn} aria-label="Close">
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "0 0 12px 0" }}>
          Forks a chat session into a parallel branch. The override below is appended to every
          regenerate prompt this branch runs. Up to 3 active branches per session.
        </p>

        <Field label="Parent session ID" hint="From the Nova chat panel — open dev tools → look for X-Nova-Session-Id header, or paste an existing session id">
          <input value={parentSessionId} onChange={e => setParentSessionId(e.target.value)} placeholder="ses_…" style={inputSx} />
        </Field>
        <Field label="Branch name">
          <input value={name} onChange={e => setName(e.target.value.slice(0, 80))} placeholder="e.g. B2B variant" style={inputSx} />
        </Field>

        <Field label="Target audience override" hint="Replaces the project's default audience for this branch only">
          <input value={targetAudience} onChange={e => setTargetAudience(e.target.value.slice(0, 200))} placeholder="e.g. Indian SMBs, 10-50 employees" style={inputSx} />
        </Field>
        <Field label="Tech constraints">
          <input value={techConstraints} onChange={e => setTechConstraints(e.target.value.slice(0, 400))} placeholder="e.g. must use Postgres, no Redis" style={inputSx} />
        </Field>
        <Field label="Exclude these modules" hint="Comma-separated">
          <input value={excluded} onChange={e => setExcluded(e.target.value)} placeholder="payments, analytics" style={inputSx} />
        </Field>
        <Field label="Extra prompt (optional)" hint="Free text appended verbatim to each regenerate's context">
          <textarea value={extraPrompt} onChange={e => setExtraPrompt(e.target.value.slice(0, 1000))} rows={3} style={inputSx} placeholder="Anything else you want this branch to follow…" />
        </Field>

        <Field label="Run these regenerate kinds">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {ALL_KINDS.map(k => {
              const Icon = k.icon
              const active = kinds.has(k.kind)
              return (
                <button
                  key={k.kind}
                  onClick={() => toggleKind(k.kind)}
                  style={{
                    padding: "6px 10px", borderRadius: 6, fontSize: 12, fontWeight: 600,
                    border: `1px solid ${active ? A : "var(--border)"}`,
                    backgroundColor: active ? `${A}15` : "var(--card)",
                    color: active ? A : "var(--fg)", cursor: "pointer",
                    display: "flex", alignItems: "center", gap: 6,
                  }}>
                  <Icon style={{ width: 12, height: 12 }} /> {k.label}
                </button>
              )
            })}
          </div>
        </Field>

        {err && (
          <ErrorWithCta err={err} />
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={onClose} disabled={busy} style={btnSecondary(busy)}>Cancel</button>
          <button onClick={submit} disabled={!canSubmit} style={btnPrimary(!canSubmit)}>
            {busy
              ? <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
              : <Plus style={{ width: 14, height: 14 }} />}
            Create + spawn
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 12 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)" }}>
        {label}
        {hint && <span style={{ color: "var(--muted-fg)", fontWeight: 400 }}> · {hint}</span>}
      </span>
      {children}
    </label>
  )
}

function ErrorWithCta({ err }: { err: { text: string; reason?: string; details?: string } }) {
  return (
    <div style={{ ...errBox, marginTop: 8, alignItems: "flex-start", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <AlertTriangle style={{ width: 14, height: 14 }} />
        <span style={{ fontWeight: 600 }}>{err.text}</span>
      </div>
      {err.details && (
        <p style={{ margin: 0, fontSize: 11, color: "var(--muted-fg)", lineHeight: 1.5 }}>{err.details}</p>
      )}
    </div>
  )
}

// ─── Output summarisation ─────────────────────────────────────────────

function summarizeOutput(out: unknown): { headline: string; metrics: Array<{ label: string; value: string | number }>; fullText: string } {
  if (!out || typeof out !== "object") {
    return { headline: "(no output yet)", metrics: [], fullText: "" }
  }
  const o = out as Record<string, unknown>
  const headline = typeof o.summary === "string" ? o.summary.slice(0, 240) : ""

  const metrics: Array<{ label: string; value: string | number }> = []
  for (const k of ["dataModelCount", "serviceCount", "apiGroupCount", "jobCount", "phaseCount", "itemCount", "totalTimeline"]) {
    if (typeof o[k] === "number" || typeof o[k] === "string") {
      metrics.push({ label: k, value: o[k] as string | number })
    }
  }
  let fullText = ""
  try { fullText = JSON.stringify(out, null, 2).slice(0, 4000) } catch {}
  return { headline, metrics, fullText }
}

// ─── Style helpers ────────────────────────────────────────────────────

const errBox: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 6,
  padding: 10, borderRadius: 6,
  border: "1px solid #ef4444", color: "#dc2626",
  backgroundColor: "rgba(239,68,68,0.04)", fontSize: 12, marginBottom: 8,
}

const inputSx: React.CSSProperties = {
  width: "100%", padding: 8, borderRadius: 6,
  border: "1px solid var(--border)", backgroundColor: "var(--card)",
  color: "var(--fg)", fontSize: 13, fontFamily: "inherit", resize: "vertical",
}

const modalBackdrop: React.CSSProperties = {
  position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)",
  display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 16,
}
const modalCard: React.CSSProperties = {
  backgroundColor: "var(--bg)", borderRadius: 12, padding: 20,
  maxWidth: 640, width: "100%", border: "1px solid var(--border)",
  maxHeight: "90vh", overflowY: "auto",
}
const iconBtn: React.CSSProperties = {
  marginLeft: "auto", background: "transparent", border: "none",
  color: "var(--muted-fg)", cursor: "pointer", padding: 4,
}

function btnPrimary(disabled: boolean): React.CSSProperties {
  return {
    padding: "8px 14px", borderRadius: 6, border: "none",
    backgroundColor: disabled ? "var(--muted)" : A, color: "white",
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600,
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
    cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
    display: "flex", alignItems: "center", justifyContent: "center",
  }
}
function btnSmallSelectable(active: boolean): React.CSSProperties {
  return {
    padding: "5px 8px", borderRadius: 5, fontSize: 11, fontWeight: 600,
    border: `1px solid ${active ? A : "var(--border)"}`,
    backgroundColor: active ? `${A}15` : "var(--card)",
    color: active ? A : "var(--fg)", cursor: "pointer",
  }
}
void Layout
