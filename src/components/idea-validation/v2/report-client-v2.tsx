"use client"

/**
 * ReportClientV2 — the interactive wrapper around ReportShellV2.
 *
 * Mirrors all the behaviours of the legacy ReportClient at
 * /app/ideas/[id]/report-client.tsx but with a leaner state model that
 * fits the magazine layout. Owns:
 *
 *   · State for the live idea + sections + cached section content.
 *   · EventSource subscription to /api/ideas/[id]/stream — receives
 *     `snapshot`, `section-update`, `report-update`, `report-done`,
 *     and `report-failed` events.
 *   · Action handlers for run / retry-failed / resume-after-credits /
 *     pdf / share / per-section content lazy-load.
 *
 * Renders <ReportShellV2 /> with all state + callbacks, plus mounts
 * <ShareDialogV2 /> at the document level.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ReportShellV2, type SectionSummary, type ReportVersionLite } from "./report-shell-v2"
import { ShareDialogV2 } from "./share-dialog-v2"
import { ReportChatPanel } from "./report-chat-panel"
import { ContextEditor, type ContextEditorInitial } from "@/app/app/ideas/[id]/context-editor"
import type { AnyVerdict, IdeaStatus, Verdict, IntakeAnswers } from "@/lib/idea-validation/types"

interface SectionStateLite {
  sectionKey:   string
  phase:        number | null
  tier:         string | null
  status:       "pending" | "generating" | "complete" | "failed" | "skipped"
  // Completed section whose inputs changed after it ran (see stale flag).
  // Carried from the initial SSR load; a live SSE section event clears it
  // implicitly (a section that just (re)generated is fresh, not stale).
  stale?:       boolean
  qualityScore: number | null
  startedAt:    string | null
  completedAt:  string | null
  errorMsg:     string | null
}

export interface ReportClientV2Props {
  ideaId:            string
  rawInput:          string
  intake:            IntakeAnswers
  initialStatus:     IdeaStatus
  initialVerdict:    AnyVerdict | null
  initialVerdictScore: number | null
  initialVerdictBlurb: string | null
  initialRoastText:    string | null
  kind?:               "new" | "upgrade"
  promotedAt?:         string | null
  promotedProjectId?:  string | null
  supersededByIdeaId?: string | null
  supersedesIdeaId?:   string | null
  createdAt:           string
  workspaceCredits:    number
  expectedSectionKeys: string[]
  initialSections:     SectionSummary[]
  /** Pre-fetched content blobs for sections that completed before SSR. */
  initialContentByKey: Record<string, unknown>
  /** Whether the run is paused mid-pipeline awaiting more credits. */
  paused: boolean
  /** Report versions (project-style versioning) for the switcher. */
  reportVersions?: ReportVersionLite[]
  /** When set, the report is showing a PAST version (read-only). */
  viewingVersionId?: string | null
  viewingVersionLabel?: string | null
}

function normaliseStatus(s: string): SectionStateLite["status"] {
  switch (s) {
    case "complete":
    case "completed":
      return "complete"
    case "generating":
    case "running":
      return "generating"
    case "failed":
    case "error":
      return "failed"
    case "skipped":
      return "skipped"
    default:
      return "pending"
  }
}

export function ReportClientV2(props: ReportClientV2Props) {
  const router = useRouter()

  // ─── State ───────────────────────────────────────────────────────────
  const [status,         setStatus]         = useState<IdeaStatus>(props.initialStatus)
  const [verdict,        setVerdict]        = useState<AnyVerdict | null>(props.initialVerdict)
  const [verdictScore,   setVerdictScore]   = useState<number | null>(props.initialVerdictScore)
  const [verdictBlurb,   setVerdictBlurb]   = useState<string | null>(props.initialVerdictBlurb)
  const [paused,         setPaused]         = useState<boolean>(props.paused)
  const [sections,       setSections]       = useState<Map<string, SectionStateLite>>(() => {
    const m = new Map<string, SectionStateLite>()
    for (const s of props.initialSections) m.set(s.sectionKey, s)
    return m
  })
  const [contentByKey,   setContentByKey]   = useState<Record<string, unknown>>(props.initialContentByKey)
  const [shareOpen,      setShareOpen]      = useState(false)
  const [runError,       setRunError]       = useState<string | null>(null)
  const [running,        setRunning]        = useState(false)
  const [reValidating,   setReValidating]   = useState(false)
  const [editorOpen,     setEditorOpen]     = useState(false)
  const [chatOpen,       setChatOpen]       = useState(false)

  // Track in-flight section lazy-loads so we don't fire the same fetch
  // 5x when SSE keeps marking it "complete" repeatedly.
  const lazyLoadingKeys = useRef<Set<string>>(new Set())

  const isGenerating = status === "quick_running" || status === "full_running" || status === "upgrade_running"
  const isTerminal   = status === "quick_done" || status === "full_done" || status === "upgrade_done" || status === "promoted"

  // ─── SSE subscription ────────────────────────────────────────────────
  useEffect(() => {
    if (!isGenerating && !isTerminal) return
    const es = new EventSource(`/api/ideas/${props.ideaId}/stream`)

    es.addEventListener("snapshot", (ev) => {
      const data = JSON.parse((ev as MessageEvent).data)
      if (data.idea) applyIdeaUpdate(data.idea)
      if (Array.isArray(data.sections)) {
        setSections((prev) => {
          const next = new Map(prev)
          for (const raw of data.sections as Array<Omit<SectionStateLite, "status"> & { status: string }>) {
            // Merge over the existing entry — a payload that omits a field
            // (e.g. `stale`) must not wipe it. The stream now sends `stale`,
            // but merging keeps this resilient to any future field omission.
            next.set(raw.sectionKey, { ...prev.get(raw.sectionKey), ...raw, status: normaliseStatus(raw.status) })
          }
          return next
        })
      }
    })

    es.addEventListener("section-update", (ev) => {
      const raw = JSON.parse((ev as MessageEvent).data) as Omit<SectionStateLite, "status"> & { status: string }
      setSections((prev) => {
        const next = new Map(prev)
        // Merge, don't replace — preserve fields the payload may omit.
        next.set(raw.sectionKey, { ...prev.get(raw.sectionKey), ...raw, status: normaliseStatus(raw.status) })
        return next
      })
      const s = { ...raw, status: normaliseStatus(raw.status) }
      // Auto-fetch content the moment a section completes — saves the
      // founder a click and pre-populates the card visual.
      if (s.status === "complete" && contentByKey[s.sectionKey] === undefined) {
        void loadSectionContent(s.sectionKey)
      }
    })

    es.addEventListener("report-update", (ev) => {
      const idea = JSON.parse((ev as MessageEvent).data)
      applyIdeaUpdate(idea)
    })

    es.addEventListener("report-done", (ev) => {
      const data = JSON.parse((ev as MessageEvent).data)
      if (data?.idea) applyIdeaUpdate(data.idea)
      es.close()
    })

    es.addEventListener("report-failed", () => {
      es.close()
    })

    es.onerror = () => {
      // Browser auto-reconnects EventSource on transient errors.
    }

    return () => es.close()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.ideaId, isGenerating, isTerminal])

  function applyIdeaUpdate(idea: {
    status?:        IdeaStatus
    verdict?:       Verdict | null
    verdictScore?:  number | null
    verdictBlurb?:  string | null
    ranOutOfCredits?: boolean
  }) {
    if (idea.status !== undefined)        setStatus(idea.status)
    if (idea.verdict !== undefined)       setVerdict(idea.verdict as AnyVerdict | null)
    if (idea.verdictScore !== undefined)  setVerdictScore(idea.verdictScore)
    if (idea.verdictBlurb !== undefined)  setVerdictBlurb(idea.verdictBlurb)
    if (idea.ranOutOfCredits !== undefined) setPaused(!!idea.ranOutOfCredits)
  }

  // ─── Lazy section content load ───────────────────────────────────────
  const loadSectionContent = useCallback(async (sectionKey: string) => {
    if (contentByKey[sectionKey] !== undefined) return
    if (lazyLoadingKeys.current.has(sectionKey)) return
    lazyLoadingKeys.current.add(sectionKey)
    try {
      const res = await fetch(`/api/ideas/${props.ideaId}/sections/${sectionKey}`)
      if (!res.ok) return
      const json = await res.json().catch(() => null)
      if (json?.content !== undefined) {
        setContentByKey((prev) => ({ ...prev, [sectionKey]: json.content }))
      }
    } finally {
      lazyLoadingKeys.current.delete(sectionKey)
    }
  }, [props.ideaId, contentByKey])

  // Eagerly fetch any already-complete sections without content on
  // mount (sections that were completed pre-SSR but content omitted
  // by the server for payload-size reasons).
  useEffect(() => {
    for (const [key, s] of sections.entries()) {
      if (s.status === "complete" && contentByKey[key] === undefined) {
        void loadSectionContent(key)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Action handlers ─────────────────────────────────────────────────

  const handleRun = useCallback(async () => {
    if (running) return
    setRunning(true)
    setRunError(null)
    // Optimistic: flip to the "running" view the instant the button is clicked
    // — the run-v2 route starts the pipeline in a background after() and returns
    // 202, but the old code waited on router.refresh() so the UI looked frozen
    // and the founder pressed Run again / had to refresh manually. Flipping
    // status now also subscribes the SSE stream immediately. Revert on failure.
    const prevStatus = status
    const optimisticRunning: IdeaStatus =
      props.kind === "upgrade" ? "upgrade_running" : "full_running"
    setStatus(optimisticRunning)
    try {
      const res  = await fetch(`/api/ideas/${props.ideaId}/run-v2`, { method: "POST" })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setStatus(prevStatus)
        setRunError(json?.error ?? `Failed (HTTP ${res.status}).`)
        return
      }
      if (json?.status) setStatus(json.status as IdeaStatus)
      router.refresh()
    } catch {
      setStatus(prevStatus)
      setRunError("Network error. Try again.")
    } finally {
      setRunning(false)
    }
  }, [props.ideaId, running, status, props.kind, router])

  const handleRetryFailed = useCallback(async () => {
    if (running) return
    setRunning(true)
    setRunError(null)
    // Optimistic: flip to "running" the instant Retry is clicked so the button
    // isn't dead and the SSE resubscribes to stream the resumed sections. The
    // route resets failed sections → pending and re-runs them in a background
    // after(). Revert on failure. (Same fix as handleRun.)
    const prevStatus = status
    const optimisticRunning: IdeaStatus =
      props.kind === "upgrade" ? "upgrade_running" : "full_running"
    setStatus(optimisticRunning)
    try {
      const res = await fetch(`/api/ideas/${props.ideaId}/run-v2`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ retryFailed: true }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setStatus(prevStatus)
        setRunError(json?.error ?? `Retry failed (HTTP ${res.status}).`)
        return
      }
      if (json?.status) setStatus(json.status as IdeaStatus)
      router.refresh()
    } catch {
      setStatus(prevStatus)
      setRunError("Network error. Try again.")
    } finally {
      setRunning(false)
    }
  }, [props.ideaId, running, status, props.kind, router])

  const handlePdfExport = useCallback(() => {
    // Open the print-ready report in a new tab. It sizes itself to one
    // continuous page and opens the print dialog (Save as PDF). Rendered by
    // the browser — no server Chromium, so it can never 500. window.open is
    // called synchronously in the click handler so pop-up blockers allow it.
    const w = window.open(`/api/ideas/${props.ideaId}/pdf`, "_blank", "noopener,noreferrer")
    if (!w) setRunError("Allow pop-ups for this site to export the PDF, then try again.")
  }, [props.ideaId])

  const handleShareOpen = useCallback(() => setShareOpen(true), [])

  const handlePause = useCallback(async () => {
    if (running) return
    setRunError(null)
    try {
      const res = await fetch(`/api/ideas/${props.ideaId}/pause`, { method: "POST" })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setRunError(json?.error ?? `Pause failed (HTTP ${res.status}).`)
        return
      }
      // Optimistic flip — orchestrator may take a few seconds to notice
      // and SSE may keep streaming "complete" events for the in-flight
      // section. That's fine; the next render cycle resolves it.
      setStatus("intake_complete" as IdeaStatus)
      setPaused(true)
      router.refresh()
    } catch {
      setRunError("Network error — try again.")
    }
  }, [props.ideaId, running, router])

  // Run the blocks a stopped pipeline never reached. Those sit at `pending`
  // forever: nothing restarts them on its own, and until now the only control
  // in the product was a full re-validate — every section regenerated, ~1500
  // credits, to fill in what might be a single ~35-credit gap. Same targeted
  // endpoint as the stale path; only the selector differs.
  const handleRunUnrun = useCallback(async () => {
    if (running) return
    const pendingKeys = Array.from(sections.values())
      .filter((s) => s.status === "pending")
      .map((s) => s.sectionKey)
    if (pendingKeys.length === 0) return
    setRunning(true)
    setRunError(null)
    const prevStatus = status
    const optimisticRunning: IdeaStatus =
      props.kind === "upgrade" ? "upgrade_running" : "full_running"
    setStatus(optimisticRunning)
    try {
      const res = await fetch(`/api/ideas/${props.ideaId}/run-v2`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ reRunSections: pendingKeys }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setStatus(prevStatus)
        setRunError(json?.error ?? `Couldn't start those blocks (HTTP ${res.status}).`)
        return
      }
      if (json?.status) setStatus(json.status as IdeaStatus)
      router.refresh()
    } catch {
      setStatus(prevStatus)
      setRunError("Network error. Try again.")
    } finally {
      setRunning(false)
    }
  }, [props.ideaId, props.kind, running, sections, status, router])

  // Re-run just the sections flagged stale after an intake edit. Mirrors
  // handleRetryFailed but targets the stale set — resets exactly those
  // already-complete sections and regenerates them with the edited intake.
  const handleReRunStale = useCallback(async () => {
    if (running) return
    const staleKeys = Array.from(sections.values())
      .filter((s) => s.stale === true && s.status === "complete")
      .map((s) => s.sectionKey)
    if (staleKeys.length === 0) return
    setRunning(true)
    setRunError(null)
    const prevStatus = status
    const optimisticRunning: IdeaStatus =
      props.kind === "upgrade" ? "upgrade_running" : "full_running"
    setStatus(optimisticRunning)
    try {
      const res = await fetch(`/api/ideas/${props.ideaId}/run-v2`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ reRunSections: staleKeys }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setStatus(prevStatus)
        setRunError(json?.error ?? `Re-run failed (HTTP ${res.status}).`)
        return
      }
      if (json?.status) setStatus(json.status as IdeaStatus)
      router.refresh()
    } catch {
      setStatus(prevStatus)
      setRunError("Network error. Try again.")
    } finally {
      setRunning(false)
    }
  }, [props.ideaId, running, status, props.kind, router, sections])

  // Full re-validate IN PLACE — regenerate the whole report within THIS idea
  // and snapshot it as a new "Re-validated" report version (project-style
  // versioning). No more cloning into a separate Idea row: the founder stays
  // on the same idea, past versions stay browsable via the version switcher,
  // and there is nothing to "merge". Mirrors handleRetryFailed's optimistic
  // running flip so the button isn't dead and SSE resubscribes immediately.
  const handleReValidate = useCallback(async () => {
    if (reValidating || running) return
    setReValidating(true)
    setRunError(null)
    const prevStatus = status
    const optimisticRunning: IdeaStatus =
      props.kind === "upgrade" ? "upgrade_running" : "full_running"
    setStatus(optimisticRunning)
    try {
      const res = await fetch(`/api/ideas/${props.ideaId}/run-v2`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ revalidate: true }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setStatus(prevStatus)
        setRunError(json?.error ?? `Re-validation failed (HTTP ${res.status}).`)
        return
      }
      if (json?.status) setStatus(json.status as IdeaStatus)
      router.refresh()
    } catch {
      setStatus(prevStatus)
      setRunError("Network error. Try again.")
    } finally {
      setReValidating(false)
    }
  }, [props.ideaId, reValidating, running, status, props.kind, router])

  // Build the context-editor's initial values from the report's own props
  // (rawInput + intake) so "Edit inputs" opens the same editor the ideas list
  // uses — without an extra fetch.
  const contextInitial: ContextEditorInitial = useMemo(() => {
    const a = (props.intake ?? {}) as IntakeAnswers & {
      upgradeGoal?: string; scanContext?: { repo?: string }
      geography?: string; geographyCustom?: string
    }
    const str = (v: unknown) => (typeof v === "string" ? v : "")
    return {
      rawInput:           props.rawInput ?? "",
      upgradeGoal:        str(a.upgradeGoal),
      scanContextRepo:    str(a.scanContext?.repo),
      geography:          str(a.geography),
      founderAdvantage:   str(a.founderAdvantage),
      targetUserType:     str(a.targetUser?.type),
      targetUserRole:     str(a.targetUser?.role),
      targetUserIndustry: str(a.targetUser?.industry),
      budget:             str(a.budget),
      timeline:           str(a.timeline),
      competitorWatch:    str(a.competitorWatch),
    }
  }, [props.intake, props.rawInput])

  // ─── Memoised section summaries for the shell ────────────────────────
  const sectionsList: SectionSummary[] = useMemo(
    () => Array.from(sections.values()),
    [sections]
  )

  return (
    <>
      {/* Error toast — fixed at the bottom so it never disturbs the
          shell's flex height / scroll container. Auto-dismissable by the
          user; sits above all content with a high z-index. */}
      {runError && (
        <div
          role="alert"
          style={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 60,
            maxWidth: 460,
            width: "calc(100% - 32px)",
          }}
        >
          <div
            style={{
              display: "flex", alignItems: "flex-start", gap: 10,
              padding: "12px 14px",
              borderRadius: 12,
              border: "1px solid rgba(239,68,68,0.35)",
              backgroundColor: "var(--card)",
              boxShadow: "0 12px 32px -8px rgba(0,0,0,0.35)",
              fontSize: 13, lineHeight: 1.5, color: "var(--fg)",
            }}
          >
            <span style={{ flex: 1 }}>{runError}</span>
            <button
              onClick={() => setRunError(null)}
              aria-label="Dismiss"
              style={{
                flexShrink: 0, border: "none", background: "transparent",
                color: "var(--muted-fg)", cursor: "pointer", fontSize: 16,
                lineHeight: 1, padding: 0,
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <ReportShellV2
        ideaId={props.ideaId}
        rawInput={props.rawInput}
        initialStatus={status}
        initialVerdict={verdict}
        verdictScore={verdictScore}
        verdictBlurb={verdictBlurb}
        promotedAt={props.promotedAt ?? null}
        promotedProjectId={props.promotedProjectId ?? null}
        sections={sectionsList}
        expectedSectionKeys={props.expectedSectionKeys}
        paused={paused}
        contentByKey={contentByKey}
        running={running || isGenerating}
        onRun={handleRun}
        onRetryFailed={handleRetryFailed}
        onResume={handleRun}
        onPdfExport={handlePdfExport}
        onShareOpen={handleShareOpen}
        onPause={handlePause}
        onEditInputs={() => setEditorOpen(true)}
        onReRunStale={handleReRunStale}
        onRunUnrun={handleRunUnrun}
        onReValidate={handleReValidate}
        reValidating={reValidating}
        onAskAI={sectionsList.some((s) => s.status === "complete") ? () => setChatOpen(true) : undefined}
        reportVersions={props.reportVersions ?? []}
        viewingVersionId={props.viewingVersionId ?? null}
        viewingVersionLabel={props.viewingVersionLabel ?? null}
      />

      {editorOpen && (
        <ContextEditor
          ideaId={props.ideaId}
          kind={props.kind === "upgrade" ? "upgrade" : "new"}
          initial={contextInitial}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {/* Report-level "discuss" — controlled from the header + section headers
          (no floating button; it overlapped the feedback widget). */}
      <ReportChatPanel ideaId={props.ideaId} open={chatOpen} onClose={() => setChatOpen(false)} />

      <ShareDialogV2
        ideaId={props.ideaId}
        open={shareOpen}
        onClose={() => setShareOpen(false)}
      />
    </>
  )
}
