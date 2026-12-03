"use client"

import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { IdeaAttachments, type IdeaAttachment } from "@/components/shared/idea-attachments"
import { useForm } from "react-hook-form"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  Loader2, Check, ChevronDown, ChevronRight,
  Lightbulb, Target, DollarSign, Layers, Shield,
  Zap, Globe, Compass, Palette, StickyNote, Users,
  Link2, Swords, Box, Trophy, Ban, Sparkles, AlertCircle,
  ArrowRight, ArrowUpCircle,
  History, Eraser, Wand2, X,
} from "lucide-react"
import Link from "next/link"
import { PageHeader } from "@/components/layout/page-header"
import { NovaButton } from "@/components/ui/nova-button"
import { confirmAction, alertDialog } from "@/components/shared/confirm-dialog"
import { ProductSurfacePicker } from "@/components/shared/product-surface-picker"
import { BuildContextFields } from "@/components/project-brief/fields"
import type { ProjectBrief } from "@/lib/project-brief/brief"

// ── Constants ────────────────────────────────────────────────────────────────
const A = "#FF7A00"
const SAVE_DEBOUNCE_MS = 1500

// Field metadata used for validation, weights, char hints
type FieldKey =
  | "oneLineSummary" | "problemStatement" | "targetAudience" | "businessModel"
  | "keyFeaturesText" | "founderRules"
  | "productGoal" | "mainUserAction" | "geoMarket" | "constraints" | "designDirection"
  | "userRoles" | "integrations" | "competitors" | "existingAssets"
  | "successCriteria" | "antiGoals" | "notes" | "techPrefs"

const REQUIRED_FIELDS: FieldKey[] = [
  "oneLineSummary", "problemStatement", "targetAudience", "businessModel", "keyFeaturesText",
]

const FIELD_LABEL: Record<FieldKey, string> = {
  oneLineSummary: "One-line summary",
  problemStatement: "Problem statement",
  targetAudience: "Primary audience",
  businessModel: "Business model",
  keyFeaturesText: "Core features",
  founderRules: "Founder instructions",
  productGoal: "Product goal",
  mainUserAction: "Main user action",
  geoMarket: "Geographic market",
  constraints: "Constraints",
  designDirection: "Design direction",
  userRoles: "User roles",
  integrations: "Integrations",
  competitors: "Competitors",
  existingAssets: "Existing assets",
  successCriteria: "Success criteria",
  antiGoals: "Anti-goals",
  notes: "Notes",
  techPrefs: "Tech preferences",
}

// Templates used to live here — moved to the creation wizard
// (src/features/projects/data/idea-templates.ts). See comment in the
// PageHeader render below.

// ── Styles ───────────────────────────────────────────────────────────────────
const labelStyle: React.CSSProperties = {
  fontSize: 12, fontWeight: 600, color: "var(--fg)",
  display: "flex", alignItems: "center", gap: 6, marginBottom: 6,
}
const helpStyle: React.CSSProperties = {
  fontSize: 11, color: "var(--muted-fg)", lineHeight: 1.5, marginTop: 4,
}
const inputBase: React.CSSProperties = {
  width: "100%", padding: "10px 14px", backgroundColor: "var(--bg)",
  border: "1px solid var(--border)", borderRadius: 10,
  fontSize: 14, color: "var(--fg)", outline: "none",
  fontFamily: "inherit", lineHeight: "1.6",
  transition: "border-color 0.15s, box-shadow 0.15s",
}
const optionalBadge: React.CSSProperties = {
  fontSize: 9, fontWeight: 600, color: "var(--muted-fg)",
  padding: "1px 6px", borderRadius: 4,
  backgroundColor: "var(--muted)", letterSpacing: "0.03em",
}

function SectionDivider({ label, icon: Icon, color }: { label: string; icon: any; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}>
      <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${color}10`, border: `1px solid ${color}20`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon style={{ width: 13, height: 13, color }} />
      </div>
      <div style={{ flex: 1, height: 1, backgroundColor: "var(--border)" }} />
      <span style={{ fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</span>
    </div>
  )
}

function FieldGroup({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: 4, ...style }}>{children}</div>
}

// ── Required marker (clear "*" + ARIA label, replaces the cosmetic dot) ─────
function ReqMark() {
  return <span aria-label="required" title="Required" style={{ color: A, fontWeight: 700, marginRight: 2 }}>*</span>
}

// ── Save status pill ────────────────────────────────────────────────────────
type SaveState = "idle" | "saving" | "saved" | "error"
function SaveStatus({ state }: { state: SaveState }) {
  if (state === "idle") return null
  const map = {
    saving: { label: "Saving…", color: "var(--muted-fg)", Icon: Loader2, spin: true },
    saved:  { label: "Saved",   color: "var(--success)",   Icon: Check,   spin: false },
    error:  { label: "Save failed — retry", color: "#dc2626", Icon: AlertCircle, spin: false },
  }[state]
  const Icon = map.Icon
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      fontSize: 11, fontWeight: 600, color: map.color,
      transition: "opacity 0.2s",
    }}>
      <Icon style={{ width: 12, height: 12, animation: map.spin ? "spin 1s linear infinite" : undefined }} />
      {map.label}
    </span>
  )
}

// ── Improve button — inline AI rewrite for any field ────────────────────────
function ImproveButton({
  field, value, context, onApply, disabled,
}: {
  field: FieldKey
  value: string
  context: () => Record<string, any>
  onApply: (improved: string) => void
  disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const params = useParams()
  const projectId = params?.id as string

  const click = async (e: React.MouseEvent) => {
    e.preventDefault()
    if (busy || disabled) return
    if (!value?.trim()) {
      setErr("Add some text first")
      setTimeout(() => setErr(null), 1800)
      return
    }
    setBusy(true); setErr(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/idea/improve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, value, context: context() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error ?? "Improve failed")
      onApply(data.improved)
      if (typeof data.balance === "number") {
        window.dispatchEvent(new CustomEvent("credits-changed", { detail: { balance: data.balance } }))
      }
      setDone(true)
      setTimeout(() => setDone(false), 1500)
    } catch (e: any) {
      setErr(e.message ?? "Failed")
      setTimeout(() => setErr(null), 2400)
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={click}
      disabled={disabled || busy}
      title={err ?? (done ? "Updated" : "Rewrite this field with AI for clarity and specificity")}
      style={{
        display: "inline-flex", alignItems: "center", gap: 4,
        padding: "3px 8px", borderRadius: 6,
        border: `1px solid ${err ? "#dc2626" : done ? "var(--success)" : "var(--border)"}`,
        background: err ? "#dc262610" : done ? "var(--success-muted)" : "var(--card)",
        color: err ? "#dc2626" : done ? "var(--success)" : A,
        fontSize: 10.5, fontWeight: 600, cursor: busy || disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        transition: "all 0.15s",
      }}
    >
      {busy
        ? <><Loader2 style={{ width: 10, height: 10, animation: "spin 1s linear infinite" }} /> Improving…</>
        : done
          ? <><Check style={{ width: 10, height: 10 }} /> Updated</>
          : err
            ? <><AlertCircle style={{ width: 10, height: 10 }} /> {err}</>
            : <><Sparkles style={{ width: 10, height: 10 }} /> Improve</>
      }
    </button>
  )
}

// ── Subtle char-count hint under textareas / inputs ─────────────────────────
function CharHint({ value, ideal }: { value: string; ideal: [number, number] }) {
  const len = (value ?? "").trim().length
  const [min, max] = ideal
  const color = len === 0 ? "var(--muted-fg)"
    : len < min ? "var(--warning)"
    : len > max ? "var(--warning)"
    : "var(--success)"
  const label = len === 0
    ? `aim for ${min}–${max} chars`
    : len < min ? `${len} chars — add ${min - len} more for best output`
    : len > max ? `${len} chars — trim ~${len - max} for clarity`
    : `${len} chars — sweet spot`
  return (
    <span style={{ fontSize: 10.5, color, marginLeft: "auto", fontWeight: 500 }}>{label}</span>
  )
}

// ── Field-label row with optional AI improve button ─────────────────────────
function LabelRow({
  children, improve,
}: { children: React.ReactNode; improve?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
      <div style={{ ...labelStyle, marginBottom: 0, flex: 1, minWidth: 0 }}>{children}</div>
      {improve}
    </div>
  )
}

// ── Main page ───────────────────────────────────────────────────────────────
export default function IdeaCaptureClient({ workspaceId }: { workspaceId: string }) {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const projectId = params?.id as string

  // Auto-refresh on Nova task complete — Nova chat can update idea fields.
  useNovaTaskEvents(projectId, [], { onComplete: () => router.refresh() })

  // ?new=1 means user just landed here from project-creation wizard or
  // onboarding — show a welcome banner explaining the Improve-with-AI
  // affordances and the Start Research CTA, then clear the flag so a
  // refresh doesn't re-show it.
  // ?upgrade=1 means the project type is "Upgrade / V2" — show a sticky
  // "next step: connect your existing app" CTA at the top so the user
  // knows the wizard is two halves (idea + connect) and where to go next.
  const [showNewBanner, setShowNewBanner] = useState(false)
  const [showUpgradeCallout, setShowUpgradeCallout] = useState(false)
  useEffect(() => {
    let stripped = false
    if (searchParams?.get("new") === "1") {
      setShowNewBanner(true)
      stripped = true
    }
    if (searchParams?.get("upgrade") === "1") {
      setShowUpgradeCallout(true)
      stripped = true
    }
    if (stripped && typeof window !== "undefined") {
      const url = new URL(window.location.href)
      url.searchParams.delete("new")
      url.searchParams.delete("upgrade")
      window.history.replaceState({}, "", url.toString())
    }
  }, [searchParams])

  const [loading, setLoading] = useState(true)
  const [isMobile, setIsMobile] = useState(false)
  const [projectName, setProjectName] = useState("")
  const [showLayer2, setShowLayer2] = useState(false)
  const [showLayer3, setShowLayer3] = useState(false)
  const [completeness, setCompleteness] = useState(0)
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [attachments, setAttachments] = useState<IdeaAttachment[]>([])
  const [showRequiredErrors, setShowRequiredErrors] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [snapshots, setSnapshots] = useState<{ id: string; label: string; createdAt: string; projectName?: string }[]>([])
  const [snapshotBusy, setSnapshotBusy] = useState(false)
  const [smartTags, setSmartTags] = useState<string[]>([
    "Keep MVP lean", "Mobile-first", "Revenue-focused", "One market first", "No unnecessary AI in v1", "Solo founder",
  ])
  const [tagsLoading, setTagsLoading] = useState(false)
  const [gapsOpen, setGapsOpen] = useState(false)
  const [gaps, setGaps] = useState<{ field: string; title: string; message: string; severity: string }[]>([])
  const [gapsLoading, setGapsLoading] = useState(false)
  const [gapsError, setGapsError] = useState<string | null>(null)
  // One-click undo state — populated after destructive actions (template apply, clear)
  const [lastUndo, setLastUndo] = useState<{ id: string; label: string; expiresAt: number } | null>(null)
  const lastSavedJsonRef = useRef<string>("")
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null)
  const saveAbortRef = useRef<AbortController | null>(null)
  const tagsLastFetchRef = useRef<number>(0)

  const { register, handleSubmit, reset, watch, setValue, getValues } = useForm()
  const watchedFields = watch()
  // The product-type chips set this list directly (no input element), so it is
  // registered by hand to be part of the form values the autosave sends.
  useEffect(() => { register("targetPlatform"); register("brief") }, [register])

  // ── Mobile detection ─────────────────────────────────────────────────────
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  // ── Initial load ─────────────────────────────────────────────────────────
  // Sentry fingerprint 01036bf9 — `AbortError: signal is aborted without reason`
  // bubbled as `unhandledrejection` here when the user navigated away mid-load.
  // Three things keep us clean:
  //   1. AbortController scoped to the effect — aborts in-flight fetches on unmount
  //   2. Promise.allSettled — both rejections surface, no orphan rejection
  //   3. Bail-out checks after every await so we don't setState on an unmounted tree
  useEffect(() => {
    const ctrl = new AbortController()
    const load = async () => {
      try {
        const settled = await Promise.allSettled([
          fetch(`/api/projects/${projectId}/idea`, { signal: ctrl.signal }),
          fetch(`/api/projects/${projectId}`,       { signal: ctrl.signal }),
        ])
        if (ctrl.signal.aborted) return
        const [ideaSettled, projSettled] = settled
        if (ideaSettled.status === "fulfilled" && ideaSettled.value.ok) {
          const d = await ideaSettled.value.json()
          if (ctrl.signal.aborted) return
          if (Array.isArray(d.keyFeatures) && d.keyFeatures.length > 0) {
            d.keyFeaturesText = d.keyFeatures.join("\n")
          }
          reset(d)
          if (d.productGoal || d.mainUserAction || d.constraints || d.designDirection) setShowLayer2(true)
          if (d.userRoles || d.integrations || d.competitors || d.existingAssets || d.successCriteria || d.antiGoals) setShowLayer3(true)
          lastSavedJsonRef.current = JSON.stringify(d)
        }
        if (projSettled.status === "fulfilled" && projSettled.value.ok) {
          const p = await projSettled.value.json()
          if (ctrl.signal.aborted) return
          setProjectName(p.name ?? "")
        }
      } catch (e) {
        // allSettled prevents most paths reaching here, but a JSON-parse on a
        // truncated response (network blip mid-body) can still throw. Swallow
        // when the fetches were torn down by unmount; surface real errors.
        if (!ctrl.signal.aborted) {
          console.warn("[project idea page] initial load failed:", e)
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => ctrl.abort()
  }, [projectId, reset])

  // ── Completeness (kept in sync with server formula) ──────────────────────
  useEffect(() => {
    let score = 0
    if (projectName.trim()) score += 5
    if (watchedFields.oneLineSummary?.trim()) score += 15
    if (watchedFields.problemStatement?.trim()) score += 20
    if (watchedFields.targetAudience?.trim()) score += 15
    if (watchedFields.businessModel?.trim()) score += 15
    if (watchedFields.keyFeaturesText?.trim()) score += 15
    if (watchedFields.founderRules?.trim()) score += 10
    if (watchedFields.productGoal?.trim()) score += 5
    setCompleteness(Math.min(100, score))
  }, [watchedFields, projectName])

  // ── Required-field error map ─────────────────────────────────────────────
  const missingRequired = useMemo(() => {
    return REQUIRED_FIELDS.filter(k => !((watchedFields as any)[k] ?? "").toString().trim())
  }, [watchedFields])

  // ── Autosave (debounced, abortable) ──────────────────────────────────────
  // Sentry fingerprint 01036bf9 part 2 — when the user typed fast, the prior
  // persist's controller would abort. With `Promise.all` + 2 fetches sharing
  // one signal, only ONE rejection surfaced to the await; the second became
  // an unhandled `AbortError`. allSettled guarantees both are observed.
  const persist = useCallback(async (data: Record<string, any>, name: string) => {
    if (saveAbortRef.current) saveAbortRef.current.abort()
    const ctrl = new AbortController()
    saveAbortRef.current = ctrl
    setSaveState("saving")
    const tasks: Promise<Response>[] = [
      fetch(`/api/projects/${projectId}/idea`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data), signal: ctrl.signal,
      }),
    ]
    if (name.trim()) {
      tasks.push(fetch(`/api/projects/${projectId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }), signal: ctrl.signal,
      }))
    }
    const settled = await Promise.allSettled(tasks)
    // Aborted by a newer save — bail silently. The newer save owns state now.
    if (ctrl.signal.aborted) return
    const ideaSettled = settled[0]
    if (ideaSettled.status === "rejected") {
      // Non-abort failure — surface it. Aborts are bailed above.
      if (ideaSettled.reason?.name !== "AbortError") setSaveState("error")
      return
    }
    if (!ideaSettled.value.ok) {
      setSaveState("error")
      return
    }
    // Optional name save — log but don't mark the whole save as failed
    // (the idea body already persisted and that's the user's actual content).
    const nameSettled = settled[1]
    if (nameSettled?.status === "rejected" && nameSettled.reason?.name !== "AbortError") {
      console.warn("[project idea page] name save failed:", nameSettled.reason)
    }
    lastSavedJsonRef.current = JSON.stringify(data)
    setSaveState("saved")
    window.setTimeout(() => setSaveState(s => s === "saved" ? "idle" : s), 1800)
  }, [projectId])

  // Debounced trigger on every field change
  useEffect(() => {
    if (loading) return
    const data = getValues()
    if (JSON.stringify(data) === lastSavedJsonRef.current) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => persist(data, projectName), SAVE_DEBOUNCE_MS)
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current) }
  }, [watchedFields, projectName, persist, getValues, loading])

  // Cmd/Ctrl + S → flush save now
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault()
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
        persist(getValues(), projectName)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [persist, getValues, projectName])

  // ── Snapshot helpers ─────────────────────────────────────────────────────
  // Returns the new snapshot's id on success so callers can wire one-click undo.
  const snapshotNow = useCallback(async (label: string): Promise<string | null> => {
    try {
      // Flush the autosave queue first so the snapshot includes the latest typing
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      await persist(getValues(), projectName)
      const res = await fetch(`/api/projects/${projectId}/idea/snapshots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      })
      if (!res.ok) return null
      const data = await res.json()
      return data?.id ?? null
    } catch {
      return null
    }
  }, [projectId, persist, getValues, projectName])

  const fetchSnapshots = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/idea/snapshots`)
      if (!res.ok) return
      const data = await res.json()
      setSnapshots(data.snapshots ?? [])
    } catch { /* ignore */ }
  }, [projectId])

  const restoreSnapshot = async (snapshotId: string, label: string) => {
    const { confirmed } = await confirmAction({
      title: `Restore "${label}"?`,
      description: "The page goes back to how it looked in that snapshot.",
      confirmLabel: "Restore snapshot",
      recoveryNote: "Your current edits are snapshotted first, so this is undoable.",
    })
    if (!confirmed) return
    setSnapshotBusy(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/idea/snapshots/${snapshotId}/restore`, { method: "POST" })
      if (!res.ok) throw new Error("Restore failed")
      // Re-fetch idea + project name
      const [ideaRes, projRes] = await Promise.all([
        fetch(`/api/projects/${projectId}/idea`),
        fetch(`/api/projects/${projectId}`),
      ])
      if (ideaRes.ok) {
        const d = await ideaRes.json()
        if (Array.isArray(d.keyFeatures) && d.keyFeatures.length > 0) d.keyFeaturesText = d.keyFeatures.join("\n")
        reset(d)
        lastSavedJsonRef.current = JSON.stringify(d)
      }
      if (projRes.ok) { const p = await projRes.json(); setProjectName(p.name ?? "") }
      await fetchSnapshots()
      setHistoryOpen(false)
    } catch (e: any) {
      await alertDialog({ title: "Restore failed", description: e?.message ?? "Nothing was changed. Try again in a moment.", tone: "danger" })
    } finally { setSnapshotBusy(false) }
  }

  // Hide the undo banner automatically after 2 minutes — plenty for "oops I
  // just clicked the wrong thing" but not long enough to become clutter.
  const armUndo = useCallback((id: string | null, label: string) => {
    if (!id) return
    setLastUndo({ id, label, expiresAt: Date.now() + 120_000 })
  }, [])

  useEffect(() => {
    if (!lastUndo) return
    const ms = lastUndo.expiresAt - Date.now()
    if (ms <= 0) { setLastUndo(null); return }
    const t = setTimeout(() => setLastUndo(null), ms)
    return () => clearTimeout(t)
  }, [lastUndo])

  // ── Clear all (with safety snapshot + one-click undo) ───────────────────
  const clearAll = async () => {
    const hasAnyData = Object.values(getValues()).some(v => typeof v === "string" && v.trim().length > 0)
    if (!hasAnyData) return // nothing to clear
    const { confirmed } = await confirmAction({
      title: "Clear every field on this page?",
      description: "Every answer you have written here is emptied.",
      confirmLabel: "Clear all fields",
      tone: "danger",
      recoveryNote: "A snapshot is saved first — undo from the banner or History.",
    })
    if (!confirmed) return
    const snapId = await snapshotNow("Before clearing all fields")
    const all: Record<string, any> = {}
    for (const k of Object.keys(FIELD_LABEL)) all[k] = ""
    reset(all)
    setProjectName("")
    setShowLayer2(false); setShowLayer3(false)
    if (snapId) armUndo(snapId, "All fields cleared")
  }

  // One-click undo — restore the last safety snapshot without confirmation.
  const undoLast = async () => {
    if (!lastUndo) return
    setSnapshotBusy(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/idea/snapshots/${lastUndo.id}/restore`, { method: "POST" })
      if (!res.ok) throw new Error("Undo failed")
      const [ideaRes, projRes] = await Promise.all([
        fetch(`/api/projects/${projectId}/idea`),
        fetch(`/api/projects/${projectId}`),
      ])
      if (ideaRes.ok) {
        const d = await ideaRes.json()
        if (Array.isArray(d.keyFeatures) && d.keyFeatures.length > 0) d.keyFeaturesText = d.keyFeatures.join("\n")
        reset(d)
        lastSavedJsonRef.current = JSON.stringify(d)
      }
      if (projRes.ok) { const p = await projRes.json(); setProjectName(p.name ?? "") }
      setLastUndo(null)
    } catch (e: any) {
      await alertDialog({ title: "Undo failed", description: e?.message ?? "Your idea is unchanged. Try again in a moment.", tone: "danger" })
    } finally { setSnapshotBusy(false) }
  }

  // ── Tag click — proper react-hook-form append ────────────────────────────
  const appendToFounderRules = (tag: string) => {
    const cur = (getValues("founderRules") ?? "").toString().trim()
    if (cur.includes(tag)) return // dedupe
    const next = cur ? `${cur}\n${tag}` : tag
    setValue("founderRules", next, { shouldDirty: true, shouldTouch: true })
  }

  // ── Smart-tag refresh — debounced + lazy ─────────────────────────────────
  const refreshSmartTags = useCallback(async () => {
    setTagsLoading(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/idea/suggest-tags`, { method: "POST" })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data.tags) && data.tags.length) setSmartTags(data.tags)
        if (typeof data.balance === "number") {
          window.dispatchEvent(new CustomEvent("credits-changed", { detail: { balance: data.balance } }))
        }
      }
    } catch { /* ignore */ } finally { setTagsLoading(false) }
  }, [projectId])

  // Auto-refresh tags when key signal fields change (debounced 8s)
  useEffect(() => {
    if (loading) return
    const t = setTimeout(() => {
      const now = Date.now()
      if (now - tagsLastFetchRef.current < 8000) return
      tagsLastFetchRef.current = now
      refreshSmartTags()
    }, 8000)
    return () => clearTimeout(t)
  }, [watchedFields.oneLineSummary, watchedFields.targetAudience, watchedFields.businessModel, watchedFields.geoMarket, refreshSmartTags, loading])

  // ── Detect gaps ──────────────────────────────────────────────────────────
  const detectGaps = async () => {
    setGapsLoading(true); setGapsError(null); setGapsOpen(true)
    try {
      // Flush save first so the analysis sees latest text
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      await persist(getValues(), projectName)
      const res = await fetch(`/api/projects/${projectId}/idea/detect-gaps`, { method: "POST" })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error ?? "Detection failed")
      setGaps(Array.isArray(data.gaps) ? data.gaps : [])
      if (typeof data.balance === "number") {
        window.dispatchEvent(new CustomEvent("credits-changed", { detail: { balance: data.balance } }))
      }
    } catch (e: any) {
      setGapsError(e?.message ?? "Failed")
    } finally { setGapsLoading(false) }
  }

  // ── Field focus styling ──────────────────────────────────────────────────
  const focusField = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    e.target.style.borderColor = A
    e.target.style.boxShadow = `0 0 0 3px ${A}15`
  }
  const blurField = (fieldKey?: FieldKey) => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const isMissingRequired = !!fieldKey && REQUIRED_FIELDS.includes(fieldKey) && !e.target.value?.trim()
    if (showRequiredErrors && isMissingRequired) {
      e.target.style.borderColor = "#dc2626"
      e.target.style.boxShadow = `0 0 0 3px #dc262615`
    } else {
      e.target.style.borderColor = "var(--border)"
      e.target.style.boxShadow = "none"
    }
  }

  const inputFor = (fieldKey: FieldKey): React.CSSProperties => {
    const missing = showRequiredErrors && REQUIRED_FIELDS.includes(fieldKey) && !((watchedFields as any)[fieldKey] ?? "").toString().trim()
    return missing
      ? { ...inputBase, borderColor: "#dc2626", boxShadow: `0 0 0 3px #dc262610` }
      : inputBase
  }
  const textareaFor = (fieldKey: FieldKey): React.CSSProperties => ({
    ...inputFor(fieldKey), resize: "vertical" as const, minHeight: 80,
  })

  // ── Continue → Research handler ──────────────────────────────────────────
  const proceedToResearch = async () => {
    if (missingRequired.length > 0) {
      setShowRequiredErrors(true)
      const first = document.querySelector<HTMLElement>(`[name="${missingRequired[0]}"]`)
      first?.scrollIntoView({ behavior: "smooth", block: "center" })
      first?.focus()
      return
    }
    // Flush pending save
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    await persist(getValues(), projectName)
    // Via the checkpoint, not straight into Research. Research costs 60
    // credits and everything after it is built on the same reading of this
    // form, so the founder sees that reading first.
    router.push(`/app/projects/${projectId}/understanding`)
  }

  if (loading) {
    // Skeleton — matches the real form so the layout doesn't jump on load.
    const bar = (w: string, h = 14): React.CSSProperties => ({
      height: h, width: w, borderRadius: 6,
      background: "linear-gradient(90deg, var(--muted) 0%, var(--border) 50%, var(--muted) 100%)",
      backgroundSize: "200% 100%",
      animation: "shimmer 1.6s ease-in-out infinite",
    })
    const field = (rows = 1) => (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={bar("120px", 11)} />
        <div style={bar("100%", 40 + (rows - 1) * 22)} />
      </div>
    )
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", backgroundColor: "var(--bg)" }}>
        <div style={{ padding: "18px 24px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={bar("180px", 18)} />
            <div style={bar("320px", 11)} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <div style={bar("80px", 26)} />
            <div style={bar("70px", 26)} />
          </div>
        </div>
        <div style={{ flex: 1, overflow: "hidden", padding: "28px 28px 80px" }}>
          <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22 }}>
            <div style={bar("120px", 11)} />
            {field()}
            {field()}
            {field(4)}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              {field()}
              {field()}
            </div>
            {field(5)}
          </div>
        </div>
        <style>{`
          @keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
          @keyframes shimmer { 0% { background-position: 200% 0 } 100% { background-position: -200% 0 } }
        `}</style>
      </div>
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <PageHeader title="Product Idea" description="Define your product clearly — better input means dramatically better output.">
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10, flexWrap: "wrap", justifyContent: isMobile ? "flex-start" : "flex-end" }}>
          {/* Templates were deliberately removed from this page — they now live
              in the project-creation wizard (Step 1). Once a user has invested
              real work on their Idea, a stray click on a template used to wipe
              baseline fields. Safer pattern: seed at creation, iterate via
              Improve-with-AI after. */}

          {/* Detect Gaps */}
          <NovaButton
            onClick={detectGaps}
            disabled={gapsLoading || missingRequired.length > 0}
            loading={gapsLoading}
            loadingLabel="Scanning…"
            title={missingRequired.length > 0 ? "Fill required fields first" : "AI scans your idea for weaknesses + suggests fixes"}
            variant="outline"
            size="sm"
            icon={Wand2}
          >
            Detect gaps
          </NovaButton>

          {/* History */}
          <NovaButton
            onClick={async () => { await fetchSnapshots(); setHistoryOpen(true) }}
            title="See and restore previous versions of this idea"
            variant="outline"
            size="sm"
            icon={History}
          >
            History
          </NovaButton>

          {/* Clear */}
          <NovaButton
            onClick={clearAll}
            title="Wipe every field — a snapshot is saved first so you can undo"
            variant="ghost"
            size="sm"
            icon={Eraser}
          >
            Clear
          </NovaButton>

          {/* Completeness */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 64, height: 6, borderRadius: 3, backgroundColor: "var(--border)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${completeness}%`, borderRadius: 3, backgroundColor: completeness >= 80 ? "var(--success)" : completeness >= 50 ? "var(--warning)" : A, transition: "width 0.3s, background-color 0.3s" }} />
            </div>
            <span style={{ fontSize: 11, fontWeight: 600, color: completeness >= 80 ? "var(--success)" : "var(--muted-fg)", minWidth: 32 }}>{completeness}%</span>
          </div>

          {/* Save status (live) */}
          <SaveStatus state={saveState} />
        </div>
      </PageHeader>

      {/* Welcome-from-creation banner — shown only on first landing from
          /projects/new or the onboarding flow (?new=1). Teaches the user
          what the Idea page is FOR so they don't miss the AI-assist
          buttons or the Start Research CTA. */}
      {showNewBanner && (
        <div style={{
          margin: "12px 20px 0",
          padding: "14px 18px",
          background: `linear-gradient(135deg, ${A}12 0%, ${A}06 100%)`,
          border: `1px solid ${A}40`,
          borderRadius: 12,
          display: "flex",
          alignItems: "flex-start",
          gap: 12,
          flexWrap: "wrap",
        }}>
          <div style={{
            width: 34, height: 34, borderRadius: 9,
            background: `${A}1a`, border: `1px solid ${A}35`,
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}>
            <Sparkles style={{ width: 16, height: 16, color: A }} />
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", marginBottom: 3, letterSpacing: "-0.005em" }}>
              Welcome to your Idea workspace.
            </p>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.6 }}>
              Fill the required fields (marked <span style={{ color: A, fontWeight: 700 }}>*</span>), click <strong style={{ color: "var(--fg)" }}>Improve with AI</strong> on any field to sharpen it, or tap <strong style={{ color: "var(--fg)" }}>Detect Gaps</strong> for a senior review. When you&apos;re ready, hit <strong style={{ color: A }}>Start Research</strong> to generate the full blueprint.
            </p>
          </div>
          <button
            onClick={() => setShowNewBanner(false)}
            aria-label="Dismiss welcome banner"
            style={{
              background: "transparent", border: "none", cursor: "pointer",
              color: "var(--muted-fg)", padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <X style={{ width: 14, height: 14 }} />
          </button>
        </div>
      )}

      {/* Upgrade-mode callout — shown for projects created with type
          "Upgrade / V2" (?upgrade=1 from wizard). Tells the user the
          second half of setup is the Connect screen, where the scanner
          discovers what was actually built. Stays visible until they
          dismiss — this is the one signpost that decides whether v2
          generators get real-app context or fall back to greenfield. */}
      {showUpgradeCallout && (
        <div style={{
          margin: "12px 20px 0",
          padding: "16px 18px",
          background: `linear-gradient(135deg, ${A}18 0%, ${A}08 100%)`,
          border: `1px solid ${A}50`,
          borderRadius: 12,
          display: "flex",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
        }}>
          <div style={{
            width: 38, height: 38, borderRadius: 10,
            background: `${A}20`, border: `1px solid ${A}40`,
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}>
            <ArrowUpCircle style={{ width: 18, height: 18, color: A }} />
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <p style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", margin: 0, letterSpacing: "-0.005em" }}>
              Step 2 of 2 — connect your existing app
            </p>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "3px 0 0 0", lineHeight: 1.6 }}>
              Once you&apos;ve described what&apos;s built and what to improve here, hook up GitHub + Vercel so the scanner can match your goal against the real stack.
              <Shield style={{ width: 11, height: 11, display: "inline", verticalAlign: "-1px", margin: "0 4px 0 6px", color: "var(--success)" }} />
              Read-only · zero secrets read · open-source scanner.
            </p>
          </div>
          <Link className="btn-std"
            href={`/app/projects/${projectId}/upgrade?new=1`}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "9px 16px", fontSize: 12.5, fontWeight: 700,
              textDecoration: "none", flexShrink: 0 }}
          >
            Connect now <ArrowRight style={{ width: 13, height: 13 }} />
          </Link>
          <button
            onClick={() => setShowUpgradeCallout(false)}
            aria-label="Dismiss upgrade callout"
            style={{
              background: "transparent", border: "none", cursor: "pointer",
              color: "var(--muted-fg)", padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <X style={{ width: 14, height: 14 }} />
          </button>
        </div>
      )}

      {/* One-click undo banner — shown for 2 min after template/clear */}
      {lastUndo && (
        <div style={{
          margin: "10px 20px 0", padding: "10px 14px",
          background: `${A}10`, border: `1px solid ${A}40`, borderRadius: 10,
          display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
        }}>
          <Sparkles style={{ width: 13, height: 13, color: A, flexShrink: 0 }} />
          <p style={{ fontSize: 12, color: "var(--fg)", flex: 1, minWidth: 0 }}>
            <strong>{lastUndo.label}.</strong> Not what you wanted?
          </p>
          <button className="btn-std"
            type="button"
            onClick={undoLast}
            disabled={snapshotBusy}
            style={{
              padding: "6px 12px",
              fontSize: 11.5, fontWeight: 700, cursor: snapshotBusy ? "wait" : "pointer",
              display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            {snapshotBusy ? <Loader2 style={{ width: 11, height: 11, animation: "spin 1s linear infinite" }} /> : <History style={{ width: 11, height: 11 }} />}
            Undo
          </button>
          <button
            type="button"
            onClick={() => setLastUndo(null)}
            style={{ background: "none", border: "none", cursor: "pointer", padding: 2, color: "var(--muted-fg)" }}
            title="Dismiss"
          >
            <X style={{ width: 14, height: 14 }} />
          </button>
        </div>
      )}

      {/* Required-fields banner — only after attempted continue */}
      {showRequiredErrors && missingRequired.length > 0 && (
        <div style={{
          margin: "10px 20px 0", padding: "10px 14px",
          background: "#dc262610", border: "1px solid #dc262633", borderRadius: 10,
          display: "flex", alignItems: "center", gap: 10,
        }}>
          <AlertCircle style={{ width: 14, height: 14, color: "#dc2626", flexShrink: 0 }} />
          <p style={{ fontSize: 12, color: "#dc2626", fontWeight: 500 }}>
            Fill the required fields before continuing: {missingRequired.map(k => FIELD_LABEL[k]).join(", ")}
          </p>
        </div>
      )}

      <form
        onSubmit={handleSubmit(() => persist(getValues(), projectName))}
        style={{ flex: 1, overflowY: "auto", padding: isMobile ? "20px 16px 100px" : "28px 28px 100px" }}
      >
        <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 24 }}>

          {/* ═══ LAYER 1: ESSENTIAL ═══ */}
          <SectionDivider label="Essential" icon={Zap} color={A} />

          {/* Project Name */}
          <FieldGroup>
            <label style={labelStyle}><ReqMark /> Project Name</label>
            <input value={projectName} onChange={e => setProjectName(e.target.value)}
              onFocus={focusField} onBlur={blurField()}
              placeholder="e.g. RoboPandit Elite"
              style={inputBase} />
          </FieldGroup>

          {/* One-Line Summary */}
          <FieldGroup>
            <LabelRow improve={
              <ImproveButton field="oneLineSummary" value={watchedFields.oneLineSummary ?? ""} context={getValues}
                onApply={(v) => setValue("oneLineSummary", v, { shouldDirty: true })} />
            }>
              <ReqMark /> One-Line Product Summary
            </LabelRow>
            <input {...register("oneLineSummary")} onFocus={focusField} onBlur={blurField("oneLineSummary")}
              placeholder="e.g. Practical AI and robotics learning platform with project sales for students and institutes"
              style={inputFor("oneLineSummary")} />
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <p style={{ ...helpStyle, flex: 1 }}>One sentence that captures what your product does. This shapes everything downstream.</p>
              <CharHint value={watchedFields.oneLineSummary ?? ""} ideal={[80, 180]} />
            </div>
          </FieldGroup>

          {/* What are you building — decides which platform rules the plan follows */}
          <FieldGroup>
            <label style={labelStyle}>
              <Box style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> What are you building?
            </label>
            <ProductSurfacePicker
              value={Array.isArray(watchedFields.targetPlatform) ? watchedFields.targetPlatform : []}
              onChange={(next) => setValue("targetPlatform", next, { shouldDirty: true })}
            />
            <p style={helpStyle}>Pick everything it ships as, or type your own. This shapes the whole plan: an iOS or Mac app follows Apple&apos;s Liquid Glass design, a Chrome extension gets popup screens, a Shopify app follows Shopify&apos;s rules.</p>
          </FieldGroup>

          {/* Problem Statement */}
          <FieldGroup>
            <LabelRow improve={
              <ImproveButton field="problemStatement" value={watchedFields.problemStatement ?? ""} context={getValues}
                onApply={(v) => setValue("problemStatement", v, { shouldDirty: true })} />
            }>
              <ReqMark /> Problem Statement
            </LabelRow>
            <textarea {...register("problemStatement")} onFocus={focusField} onBlur={blurField("problemStatement")}
              placeholder="What problem does this solve? Who experiences it? Why does it matter?"
              rows={4} style={textareaFor("problemStatement")} />
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <p style={{ ...helpStyle, flex: 1 }}>Be specific. &quot;Students struggle to find practical AI education and trusted project resources in one place&quot; is better than &quot;learning is hard.&quot;</p>
              <CharHint value={watchedFields.problemStatement ?? ""} ideal={[200, 500]} />
            </div>
          </FieldGroup>

          {/* Audience + Business Model */}
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 20 }}>
            <FieldGroup>
              <LabelRow improve={
                <ImproveButton field="targetAudience" value={watchedFields.targetAudience ?? ""} context={getValues}
                  onApply={(v) => setValue("targetAudience", v, { shouldDirty: true })} />
              }>
                <ReqMark /><Target style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Primary Audience
              </LabelRow>
              <input {...register("targetAudience")} onFocus={focusField} onBlur={blurField("targetAudience")}
                placeholder="e.g. Students and robotics learners" style={inputFor("targetAudience")} />
            </FieldGroup>
            <FieldGroup>
              <LabelRow improve={
                <ImproveButton field="businessModel" value={watchedFields.businessModel ?? ""} context={getValues}
                  onApply={(v) => setValue("businessModel", v, { shouldDirty: true })} />
              }>
                <ReqMark /><DollarSign style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Business Model
              </LabelRow>
              <input {...register("businessModel")} onFocus={focusField} onBlur={blurField("businessModel")}
                placeholder="e.g. Course sales + project sales + consulting" style={inputFor("businessModel")} />
            </FieldGroup>
          </div>

          {/* Market — asked, never assumed: it sets currency, payments, law and language */}
          <FieldGroup>
            <label style={labelStyle}><Globe style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Where will you sell first?</label>
            <input {...register("geoMarket")} onFocus={focusField} onBlur={blurField()}
              placeholder="e.g. Poland, later Central Europe · United States · India · Global" style={inputBase} />
            <p style={helpStyle}>Your first market sets the currency of your prices, the payment provider, the privacy and tax rules and the languages of your plan. Leave it empty and the plan will say it is undecided instead of guessing.</p>
          </FieldGroup>

          {/* Core Features */}
          <FieldGroup>
            <LabelRow improve={
              <ImproveButton field="keyFeaturesText" value={watchedFields.keyFeaturesText ?? ""} context={getValues}
                onApply={(v) => setValue("keyFeaturesText", v, { shouldDirty: true })} />
            }>
              <ReqMark /><Layers style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Core Features
            </LabelRow>
            <textarea {...register("keyFeaturesText")} onFocus={focusField} onBlur={blurField("keyFeaturesText")}
              placeholder={"course listing\nproject catalog\ninquiry form\npayment system\nadmin dashboard\nstudent access"}
              rows={5} style={textareaFor("keyFeaturesText")} />
            <p style={helpStyle}>One feature per line. Focus on 5-10 core features, not everything imaginable.</p>
          </FieldGroup>

          {/* Founder Instructions */}
          <FieldGroup style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 18 }}>
            {/* Reference material. A spec, a competitor teardown or a
                screenshot of the flow being described says more than a
                paragraph about it, and until now this page had nowhere to put
                one — the founder retyped the gist and the model reasoned about
                the retyping. Files are scoped to this project. */}
            <div style={{ marginBottom: 22 }}>
              <p style={{ ...helpStyle, marginTop: 0, marginBottom: 8, fontWeight: 600, color: "var(--fg)" }}>
                Reference files <span style={{ fontWeight: 400, color: "var(--muted-fg)" }}>— optional</span>
              </p>
              <IdeaAttachments
                workspaceId={workspaceId}
                projectId={projectId}
                value={attachments}
                onChange={setAttachments}
              />
            </div>

            <LabelRow improve={
              <ImproveButton field="founderRules" value={watchedFields.founderRules ?? ""} context={getValues}
                onApply={(v) => setValue("founderRules", v, { shouldDirty: true })} />
            }>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: A, fontWeight: 600 }}>
                <Shield style={{ width: 13, height: 13, color: A }} /> Founder Instructions / Planning Rules
              </span>
            </LabelRow>
            <p style={{ ...helpStyle, marginTop: 0, marginBottom: 10 }}>
              Guide the AI on what matters to you. This dramatically improves output quality.
            </p>
            <textarea {...register("founderRules")} onFocus={focusField} onBlur={blurField()}
              placeholder={"Keep version 1 simple and revenue-focused\nWin one launch market before expanding\nAvoid building a full LMS in phase 1\nMake mobile experience strong"}
              rows={5} style={{ ...inputBase, resize: "vertical" as const, minHeight: 100 }} />
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 8 }}>
              {smartTags.map(tag => {
                const already = (watchedFields.founderRules ?? "").includes(tag)
                return (
                  <button key={tag} type="button" onClick={() => appendToFounderRules(tag)} disabled={already} style={{
                    padding: "3px 10px", borderRadius: 6, fontSize: 11, fontWeight: 500,
                    border: `1px solid ${already ? "var(--success)" : "var(--border)"}`,
                    backgroundColor: already ? "var(--success-muted)" : "var(--bg)",
                    color: already ? "var(--success)" : "var(--muted-fg)",
                    cursor: already ? "default" : "pointer",
                    transition: "all 0.12s",
                    opacity: already ? 0.85 : 1,
                  }}>{already ? "✓" : "+"} {tag}</button>
                )
              })}
              <button
                type="button"
                onClick={refreshSmartTags}
                disabled={tagsLoading}
                title="Suggest tags tailored to your idea"
                style={{
                  padding: "3px 10px", borderRadius: 6, fontSize: 11, fontWeight: 500,
                  border: "1px dashed var(--border)", background: "transparent",
                  color: A, cursor: "pointer",
                  display: "inline-flex", alignItems: "center", gap: 4,
                }}
              >
                {tagsLoading
                  ? <><Loader2 style={{ width: 10, height: 10, animation: "spin 1s linear infinite" }} />Suggesting…</>
                  : <><Sparkles style={{ width: 10, height: 10 }} />Suggest more</>}
              </button>
            </div>
          </FieldGroup>

          {/* ═══ BUILD CONTEXT — team, budget, timeline, languages, sign-in, brand ═══ */}
          <SectionDivider label="How you'll build it" icon={Box} color={A} />
          <FieldGroup>
            <p style={{ ...helpStyle, marginTop: 0, marginBottom: 12 }}>
              The plan sizes itself to these instead of assuming — phases for your team and timeline, prices in your currency, screens in your languages, the sign-in methods you choose, your existing brand.
            </p>
            <BuildContextFields
              value={(watchedFields.brief as ProjectBrief | undefined) ?? {}}
              // Kept as typed (a half-entered colour stays visible); the API cleans it.
              onChange={(next) => setValue("brief", next, { shouldDirty: true })}
              market={watchedFields.geoMarket ?? ""}
            />
          </FieldGroup>

          {/* ═══ LAYER 2 ═══ */}
          <button type="button" onClick={() => setShowLayer2(v => !v)} style={{
            display: "flex", alignItems: "center", gap: 8, padding: "12px 0",
            background: "none", border: "none", cursor: "pointer", width: "100%",
          }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Compass style={{ width: 13, height: 13, color: "var(--muted-fg)" }} />
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", flex: 1, textAlign: "left" }}>Better Planning — Optional Fields</span>
            <span style={optionalBadge}>OPTIONAL</span>
            {showLayer2 ? <ChevronDown style={{ width: 14, height: 14, color: "var(--muted-fg)" }} /> : <ChevronRight style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />}
          </button>

          {showLayer2 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20, paddingLeft: 4 }}>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
                <FieldGroup>
                  <label style={labelStyle}><Lightbulb style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Product Goal</label>
                  <input {...register("productGoal")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. Validate idea, generate leads" style={inputBase} />
                </FieldGroup>
                <FieldGroup>
                  <label style={labelStyle}><Target style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Main User Action</label>
                  <input {...register("mainUserAction")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. Buy, book demo, sign up" style={inputBase} />
                </FieldGroup>
              </div>
              <FieldGroup>
                <label style={labelStyle}><Shield style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Constraints</label>
                <textarea {...register("constraints")} onFocus={focusField} onBlur={blurField()}
                  placeholder="e.g. Low budget, solo founder, 30-day timeline, avoid complex AI in v1"
                  rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
              </FieldGroup>
              <FieldGroup>
                <label style={labelStyle}><Palette style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Design Direction</label>
                <input {...register("designDirection")} onFocus={focusField} onBlur={blurField()}
                  placeholder="e.g. Premium, minimal, trust-first, educational" style={inputBase} />
              </FieldGroup>
            </div>
          )}

          {/* ═══ LAYER 3 ═══ */}
          <button type="button" onClick={() => setShowLayer3(v => !v)} style={{
            display: "flex", alignItems: "center", gap: 8, padding: "12px 0",
            background: "none", border: "none", cursor: "pointer", width: "100%",
          }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <StickyNote style={{ width: 13, height: 13, color: "var(--muted-fg)" }} />
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", flex: 1, textAlign: "left" }}>Advanced Planning Inputs</span>
            <span style={optionalBadge}>POWER USER</span>
            {showLayer3 ? <ChevronDown style={{ width: 14, height: 14, color: "var(--muted-fg)" }} /> : <ChevronRight style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />}
          </button>

          {showLayer3 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20, paddingLeft: 4 }}>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
                <FieldGroup>
                  <label style={labelStyle}><Users style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> User Roles</label>
                  <textarea {...register("userRoles")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. Admin, Instructor, Student, Guest" rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
                </FieldGroup>
                <FieldGroup>
                  <label style={labelStyle}><Link2 style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Integrations Needed</label>
                  <textarea {...register("integrations")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. Stripe, WhatsApp API, Google Calendar" rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
                </FieldGroup>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
                <FieldGroup>
                  <label style={labelStyle}><Swords style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Competitors / References</label>
                  <textarea {...register("competitors")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. Udemy, Coursera, local tutoring sites" rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
                </FieldGroup>
                <FieldGroup>
                  <label style={labelStyle}><Box style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Existing Assets</label>
                  <textarea {...register("existingAssets")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. Existing website, landing page, YouTube channel" rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
                </FieldGroup>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
                <FieldGroup>
                  <label style={labelStyle}><Trophy style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Success Criteria</label>
                  <textarea {...register("successCriteria")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. 100 signups in month 1" rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
                </FieldGroup>
                <FieldGroup>
                  <label style={labelStyle}><Ban style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> What This Should NOT Become</label>
                  <textarea {...register("antiGoals")} onFocus={focusField} onBlur={blurField()}
                    placeholder="e.g. Not a full LMS, not enterprise-grade yet" rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
                </FieldGroup>
              </div>
              <FieldGroup>
                <label style={labelStyle}><StickyNote style={{ width: 12, height: 12, color: "var(--muted-fg)" }} /> Additional Notes</label>
                <textarea {...register("notes")} onFocus={focusField} onBlur={blurField()}
                  placeholder="Any other context, requirements, or ideas…"
                  rows={3} style={{ ...inputBase, resize: "vertical" as const, minHeight: 80 }} />
              </FieldGroup>
            </div>
          )}

          {/* Hidden submit so Cmd+Enter inside textarea triggers save */}
          <button type="submit" style={{ display: "none" }} aria-hidden />
        </div>
      </form>

      {/* Sticky bottom action bar — flow forward */}
      <div style={{
        position: "sticky", bottom: 0, left: 0, right: 0,
        padding: isMobile ? "12px 16px" : "12px 24px",
        borderTop: "1px solid var(--border)",
        background: "var(--card)",
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        flexShrink: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: `${A}12`, color: A, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            {completeness >= 80 ? <Check style={{ width: 14, height: 14 }} /> : <Lightbulb style={{ width: 14, height: 14 }} />}
          </div>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: "var(--fg)" }}>
              {completeness >= 80
                ? "Idea looks strong — ready for research."
                : missingRequired.length > 0
                  ? `${missingRequired.length} required field${missingRequired.length === 1 ? "" : "s"} left`
                  : "Add a few more details to sharpen the output."}
            </p>
            <p style={{ fontSize: 10.5, color: "var(--muted-fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              Autosaves as you type · Press ⌘S anytime
            </p>
          </div>
        </div>
        <NovaButton
          onClick={proceedToResearch}
          disabled={saveState === "saving" || missingRequired.length > 0}
          loading={saveState === "saving"}
          loadingLabel="Saving…"
          variant="outline"
          size="md"
          icon={missingRequired.length === 0 ? ArrowRight : undefined}
        >
          {missingRequired.length === 0 ? "Start Research" : "Fill required fields"}
        </NovaButton>
      </div>

      {/* ── History drawer ─────────────────────────────────────────────── */}
      {historyOpen && (
        <>
          <div onClick={() => setHistoryOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 60 }} />
          <div style={{
            position: "fixed", top: 0, right: 0, bottom: 0, width: isMobile ? "100%" : 420, zIndex: 61,
            background: "var(--bg)", borderLeft: "1px solid var(--border)",
            display: "flex", flexDirection: "column",
          }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <History style={{ width: 14, height: 14, color: A }} />
                <p style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>Idea history</p>
                <span style={{ fontSize: 10.5, color: "var(--muted-fg)", padding: "1px 7px", background: "var(--muted)", borderRadius: 99 }}>{snapshots.length}</span>
              </div>
              <button onClick={() => setHistoryOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "var(--muted-fg)" }}>
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>
            <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
              <button className="btn-std"
                type="button"
                onClick={async () => { await snapshotNow(`Manual snapshot · ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`); await fetchSnapshots() }}
                style={{
                  width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                  padding: "8px 12px",
                  fontSize: 12, fontWeight: 600 }}
              >
                <Sparkles style={{ width: 12, height: 12 }} />
                Snapshot now
              </button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "8px 8px 24px" }}>
              {snapshots.length === 0 ? (
                <div style={{ padding: 28, textAlign: "center", color: "var(--muted-fg)", fontSize: 12 }}>
                  No snapshots yet. They are created automatically before destructive actions like applying a template or clearing the form.
                </div>
              ) : snapshots.map((s) => (
                <button
                  key={s.id}
                  onClick={() => restoreSnapshot(s.id, s.label)}
                  disabled={snapshotBusy}
                  style={{
                    width: "100%", textAlign: "left",
                    padding: "10px 12px", marginBottom: 4, borderRadius: 8,
                    background: "transparent", border: "1px solid var(--border)",
                    cursor: snapshotBusy ? "wait" : "pointer",
                    transition: "all 0.12s",
                  }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = A }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "var(--border)" }}
                >
                  <p style={{ fontSize: 12.5, fontWeight: 600, color: "var(--fg)", marginBottom: 3 }}>{s.label}</p>
                  <p style={{ fontSize: 10.5, color: "var(--muted-fg)" }}>
                    {new Date(s.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    {s.projectName && s.projectName !== projectName && <> · was &quot;{s.projectName}&quot;</>}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── Gaps panel ─────────────────────────────────────────────────── */}
      {gapsOpen && (
        <>
          <div onClick={() => setGapsOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 60 }} />
          <div style={{
            position: "fixed", top: 0, right: 0, bottom: 0, width: isMobile ? "100%" : 460, zIndex: 61,
            background: "var(--bg)", borderLeft: "1px solid var(--border)",
            display: "flex", flexDirection: "column",
          }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Wand2 style={{ width: 14, height: 14, color: A }} />
                <p style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>What to sharpen</p>
              </div>
              <button onClick={() => setGapsOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "var(--muted-fg)" }}>
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
              {gapsLoading ? (
                <div style={{ padding: 28, textAlign: "center", color: "var(--muted-fg)", fontSize: 12, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                  <Loader2 style={{ width: 18, height: 18, color: A, animation: "spin 1s linear infinite" }} />
                  Reviewing your idea like a senior PM…
                </div>
              ) : gapsError ? (
                <p style={{ fontSize: 12, color: "#dc2626" }}>{gapsError}</p>
              ) : gaps.length === 0 ? (
                <div style={{ padding: 28, textAlign: "center", color: "var(--muted-fg)", fontSize: 12 }}>
                  <Check style={{ width: 22, height: 22, color: "var(--success)", margin: "0 auto 8px", display: "block" }} />
                  No major gaps detected. Your idea is in good shape.
                </div>
              ) : (
                gaps.map((g, i) => {
                  const sevColor = g.severity === "high" ? "#dc2626" : g.severity === "medium" ? "var(--warning)" : "var(--muted-fg)"
                  return (
                    <div key={i} style={{
                      padding: "12px 14px", marginBottom: 10, borderRadius: 10,
                      background: "var(--card)", border: "1px solid var(--border)",
                      borderLeft: `3px solid ${sevColor}`,
                    }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                        <span style={{
                          fontSize: 9, fontWeight: 700, padding: "2px 7px", borderRadius: 99,
                          background: `${sevColor}15`, color: sevColor, textTransform: "uppercase", letterSpacing: "0.06em",
                        }}>{g.severity}</span>
                        <span style={{ fontSize: 10.5, color: "var(--muted-fg)", fontFamily: "monospace" }}>
                          {(FIELD_LABEL as any)[g.field] ?? g.field}
                        </span>
                      </div>
                      <p style={{ fontSize: 12.5, fontWeight: 700, color: "var(--fg)", marginBottom: 4 }}>{g.title}</p>
                      <p style={{ fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.6 }}>{g.message}</p>
                      {(FIELD_LABEL as any)[g.field] && (
                        <button className="btn-std"
                          type="button"
                          onClick={() => {
                            const el = document.querySelector<HTMLElement>(`[name="${g.field}"]`)
                            el?.scrollIntoView({ behavior: "smooth", block: "center" })
                            el?.focus()
                            setGapsOpen(false)
                          }}
                          style={{
                            marginTop: 8, padding: "5px 10px",
                            fontSize: 11, fontWeight: 600,
                            display: "inline-flex", alignItems: "center", gap: 5 }}
                        >
                          Jump to field <ArrowRight style={{ width: 11, height: 11 }} />
                        </button>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </>
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
