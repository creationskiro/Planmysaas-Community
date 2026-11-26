"use client"

import { createContext, useContext, useState, useCallback, useRef, useEffect } from "react"
import { usePathname } from "next/navigation"
import { toast } from "@/lib/toast"
import { confirmAction } from "@/components/shared/confirm-dialog"

// ── Pipeline step definitions ────────────────────────────────────────────────
// Mirrors AUTOPILOT_FULL_ORDER from src/lib/nova/dependencies.ts (kept
// hard-coded here so the client component doesn't pull a server module).
// 14 stages — order = dependency-respecting (research → analysis → product
// → arch → features → tech_design → phases → event_flows → decisions →
// initiatives → release_planning → frontend → prompts → documentation).
//
// Keys MUST match the snake_case stage IDs used by the autopilot route's
// emit() (`autopilot_<key>`) so the polling client can correlate events
// to UI rows by key.
export const PIPELINE_STEPS = [
  { key: "research",            label: "Market Research",       desc: "Competitor intel + landscape map" },
  { key: "analysis",            label: "Strategic Analysis",    desc: "PMF score, personas, moat angle" },
  { key: "product_definition",  label: "Product Definition",    desc: "Vision, modules & user roles" },
  { key: "architecture",        label: "Architecture",          desc: "System components & tech stack" },
  { key: "features",            label: "Feature Specs",         desc: "Developer-ready specifications" },
  { key: "tech_design",         label: "Technical Design",      desc: "DB models, services & APIs" },
  { key: "phases",              label: "Phase Plan",            desc: "Development phases & milestones" },
  { key: "event_flows",         label: "Event Flows",           desc: "User journeys + system events" },
  { key: "decisions",           label: "Decision Records",      desc: "Architectural decision log (ADRs)" },
  { key: "initiatives",         label: "Initiatives",           desc: "Feature-grouping themes for phases" },
  { key: "release_planning",    label: "Release Plan",          desc: "Versioned release schedule" },
  { key: "frontend_blueprint",  label: "Frontend Blueprint",    desc: "Pages, components & design system" },
  { key: "prompts",             label: "AI Prompt Pack",        desc: "Copy-paste coding prompts" },
  { key: "documentation",       label: "Documentation",         desc: "PRD + handoff docs" },
] as const

const labelOf = (key: string) =>
  PIPELINE_STEPS.find(s => s.key === key)?.label ?? key.replace(/_/g, " ")

interface PreflightResponse {
  brief?: { gaps: string[]; href: string }
  stages:  Array<{ stage: string; isComplete?: boolean; stale?: boolean; staleBecause?: string[] }>
  summary: { reconfirmRequired: boolean }
  modes: {
    skipExisting: { stages: string[]; estimatedCredits: number }
    fullRerun:    { stages: string[]; estimatedCredits: number }
  }
}

/** Why the run did not start, in words the founder can act on. */
async function describeFailure(res: Response): Promise<string> {
  const body = await res.json().catch(() => null) as
    { error?: string; message?: string; cost?: number; balance?: number; requiredPlanLabel?: string } | null
  if (res.status === 402) {
    if (body?.requiredPlanLabel) return `Generate All needs the ${body.requiredPlanLabel} plan.`
    if (typeof body?.cost === "number" && typeof body?.balance === "number") {
      return `Not enough credits: this needs ${body.cost} and you have ${body.balance}.`
    }
    return body?.error ?? "Not enough credits."
  }
  if (res.status === 409) return "A generation is already running for this project. Wait for it to finish."
  if (res.status === 403) return body?.error ?? "Your role can't run AI generation on this project."
  return body?.error ?? body?.message ?? `The server answered ${res.status}.`
}

/**
 * The run plan and its price, confirmed before anything is charged — for
 * triggers that start a run without choosing a mode (the sidebar's Generate
 * All). Without this the sidebar POSTed straight away: a project whose stages
 * were all up to date finished in two seconds with nothing to show, and a
 * refused run (credits, a run already in progress) flipped the button back
 * with no message at all. Returns the chosen mode, or null when cancelled.
 */
/**
 * Before credits are spent: the brief decisions still open. Generating anyway
 * is fine — the plan marks them NOT DECIDED rather than guessing — but the
 * founder should choose that knowingly, and know where to answer them.
 * (No navigation on cancel: the dialog cannot tell "Not now" from Escape.)
 * Returns false when the founder held off.
 */
export async function confirmBriefGaps(brief: { gaps: string[]; href: string } | undefined): Promise<boolean> {
  if (!brief?.gaps?.length) return true
  const where = brief.href.endsWith("/brief") ? "Project brief" : "Idea"
  const answer = await confirmAction({
    title:        `${brief.gaps.length} decision${brief.gaps.length === 1 ? " is" : "s are"} still open`,
    description:  `The plan will mark these NOT DECIDED instead of guessing. Answer them on the ${where} page for a sharper blueprint, or generate now and update them later — that marks the affected stages out of date.`,
    details:      brief.gaps,
    confirmLabel: "Generate anyway",
    cancelLabel:  `Not now — I'll fill the ${where} page`,
  })
  return answer.confirmed
}

async function chooseMode(projectId: string): Promise<{ skipExisting: boolean } | null> {
  const res = await fetch(`/api/projects/${projectId}/autopilot/preflight`, { cache: "no-store" }).catch(() => null)
  // Cannot price it — run the safe mode; the server still gates credits.
  if (!res?.ok) return { skipExisting: true }
  const data = await res.json().catch(() => null) as PreflightResponse | null
  if (!(await confirmBriefGaps(data?.brief))) return null
  if (!data?.summary?.reconfirmRequired) return { skipExisting: true }

  const plan = data.modes.skipExisting
  if (plan.stages.length === 0) {
    const full = data.modes.fullRerun
    const answer = await confirmAction({
      title:        "Your blueprint is already up to date",
      description:  "Every stage exists and nothing it depends on has changed since it was generated. Rebuild everything to regenerate the whole plan from the product definition down.",
      details:      [
        `Regenerates all ${full.stages.length} stages. Current versions stay in each stage's history.`,
      ],
      confirmLabel: "Rebuild everything",
    })
    return answer.confirmed ? { skipExisting: false } : null
  }

  const byStage = new Map(data.stages.map(s => [s.stage, s]))
  const reasons = plan.stages.map(key => {
    const st = byStage.get(key)
    if (st?.stale) return `${labelOf(key)} — out of date (${(st.staleBecause ?? []).map(labelOf).join(", ")} changed)`
    if (st?.isComplete) return `${labelOf(key)} — rebuilt because a stage before it is`
    return `${labelOf(key)} — not generated yet`
  })
  const answer = await confirmAction({
    title:        `Generate ${plan.stages.length} stage${plan.stages.length === 1 ? "" : "s"}?`,
    description:  "Stages that are already up to date are kept.",
    details:      reasons,
    confirmLabel: "Generate",
  })
  return answer.confirmed ? { skipExisting: true } : null
}

export type StepStatus = "idle" | "running" | "success" | "error"
export type PipelineState = "idle" | "running" | "done" | "error"

interface StepInfo { status: StepStatus; meta?: any }

interface BuildEventLike { type?: string; status?: string; meta?: unknown; createdAt?: string }

/**
 * Fold autopilot BuildEvents into per-stage step rows, and say whether the
 * run ended. Pure — shared by live polling and by picking a run back up after
 * a reload.
 */
export function replayEvents(
  prev: Record<string, StepInfo>,
  events: BuildEventLike[],
): { steps: Record<string, StepInfo>; ended: "done" | "error" | null } {
  const steps = { ...prev }
  let ended: "done" | "error" | null = null
  for (const ev of events) {
    const type = ev.type ?? ""
    if (!type.startsWith("autopilot_")) continue
    const key = type.replace("autopilot_", "")
    if (key === "started") continue
    if (key === "complete") { ended = "done"; continue }
    if (key === "failed") { ended = "error"; continue }
    const status: StepStatus = ev.status === "success" ? "success" : ev.status === "error" ? "error" : "running"
    steps[key] = { status, meta: ev.meta }
  }
  return { steps, ended }
}

/** A run that has not reported for this long is treated as dead, not resumed. */
const RESUME_WINDOW_MS = 60 * 60_000

interface PipelineContext {
  /** The project the current (or last) run belongs to; "" when there is none. */
  projectId: string
  state: PipelineState
  steps: Record<string, StepInfo>
  doneCount: number
  totalSteps: number
  progressPct: number
  currentStepLabel: string
  elapsedSeconds: number
  startPipeline: (projectId: string, opts?: { skipExisting?: boolean }) => Promise<void>
  cancelPipeline: () => void
  dismiss: () => void
}

const Ctx = createContext<PipelineContext>({
  projectId: "",
  state: "idle",
  steps: {},
  doneCount: 0,
  totalSteps: PIPELINE_STEPS.length,
  progressPct: 0,
  currentStepLabel: "",
  elapsedSeconds: 0,
  // Reaching these means a button was rendered outside <PipelineProvider> —
  // which is exactly how the sidebar's Generate All silently did nothing.
  startPipeline: async () => { console.error("[pipeline] startPipeline called outside <PipelineProvider>") },
  cancelPipeline: () => {},
  dismiss: () => {},
})

export const usePipeline = () => useContext(Ctx)

/**
 * The pipeline as one project sees it. The provider is app-wide (the sidebar
 * lives in the app shell, the pages in the project layout — both must share
 * one run), so a run of another project reads as idle here, with
 * `busyElsewhere` set while it is running.
 */
export function usePipelineFor(projectId: string | undefined): PipelineContext & { busyElsewhere: boolean } {
  const ctx = useContext(Ctx)
  if (!ctx.projectId || ctx.projectId === projectId) return { ...ctx, busyElsewhere: false }
  return {
    ...ctx,
    state: "idle", steps: {}, doneCount: 0, progressPct: 0, currentStepLabel: "", elapsedSeconds: 0,
    busyElsewhere: ctx.state === "running",
  }
}

/** /app/projects/<id>/… → <id>. */
function projectIdFromPath(pathname: string | null): string {
  const m = pathname?.match(/^\/app\/projects\/([^/]+)/)
  return m && m[1] !== "new" ? m[1] : ""
}

/**
 * Mounted once, in the app layout around the shell — NOT in the project
 * layout. With the v3 shell the project sidebar (and its Generate All) is
 * rendered by the shell, outside the project layout; a provider inside the
 * project layout left the sidebar on the default context, whose
 * startPipeline did nothing (2026-10-04).
 */
export function PipelineProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [state, setState]   = useState<PipelineState>("idle")
  const [steps, setSteps]   = useState<Record<string, StepInfo>>({})
  const [startedAt, setStartedAt] = useState<number>(0)
  const [elapsed, setElapsed]     = useState(0)
  const [activeProject, setActiveProject] = useState("")
  const pollRef  = useRef<NodeJS.Timeout | null>(null)
  const timerRef = useRef<NodeJS.Timeout | null>(null)
  const sinceRef = useRef<string>(new Date().toISOString())
  const projectIdRef = useRef<string>("")
  /** First failing stage of the current run and its reason — for the toast. */
  const failureRef = useRef<{ label: string; reason: string } | null>(null)
  const stateRef = useRef<PipelineState>("idle")
  useEffect(() => { stateRef.current = state }, [state])

  const clearTimers = useCallback(() => {
    if (pollRef.current)  { clearInterval(pollRef.current);  pollRef.current = null }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
  }, [])

  // Elapsed time counter
  useEffect(() => {
    if (state === "running" && startedAt > 0) {
      timerRef.current = setInterval(() => {
        setElapsed(Math.floor((Date.now() - startedAt) / 1000))
      }, 1000)
    } else if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [state, startedAt])

  const poll = useCallback(async () => {
    if (!projectIdRef.current) return
    try {
      const res = await fetch(`/api/projects/${projectIdRef.current}/autopilot?since=${sinceRef.current}`)
      if (!res.ok) return
      const events: any[] = await res.json()
      if (events.length === 0) return
      sinceRef.current = events[events.length - 1].createdAt

      setSteps(prev => replayEvents(prev, events).steps)

      for (const ev of events) {
        const type: string = ev.type ?? ""
        if (type.startsWith("autopilot_") && ev.status === "error" && !failureRef.current) {
          const key = type.replace("autopilot_", "")
          const reason = typeof ev.meta?.reason === "string" ? ev.meta.reason : ""
          failureRef.current = { label: labelOf(key), reason: reason.slice(0, 180) }
        }
        if (ev.type === "autopilot_complete") {
          setState("done")
          clearTimers()
          const ok = Number(ev.meta?.okCount ?? 0)
          const kept = Number(ev.meta?.skippedCount ?? 0)
          toast({
            kind:    "success",
            title:   ok > 0 ? "Blueprint generated" : "Nothing needed regenerating",
            message: ok > 0
              ? `${ok} stage${ok === 1 ? "" : "s"} generated${kept ? `, ${kept} already up to date` : ""}.`
              : "Every stage was already up to date.",
            duration: 6000,
          })
        } else if (ev.type === "autopilot_failed") {
          setState("error")
          clearTimers()
          const failed = Number(ev.meta?.failedCount ?? 1)
          // A run that failed before any stage reported carries its own reason.
          const first = failureRef.current
            ?? (typeof ev.meta?.reason === "string" ? { label: "Generate All", reason: ev.meta.reason.slice(0, 180) } : null)
          toast({
            kind:    "error",
            title:   `${failed} stage${failed === 1 ? "" : "s"} failed`,
            message: first ? `${first.label}${first.reason ? `: ${first.reason}` : ""}` : "Open the stage pages to see what is missing.",
            duration: 10000,
          })
        }
      }
    } catch { /* silently ignore */ }
  }, [clearTimers])

  // A run keeps going on the server when the page reloads or the founder
  // opens the project in a new tab — pick it back up instead of showing an
  // idle button next to a run in progress.
  const currentProject = projectIdFromPath(pathname)
  useEffect(() => {
    if (!currentProject || stateRef.current === "running") return
    let cancelled = false
    const since = new Date(Date.now() - RESUME_WINDOW_MS).toISOString()
    fetch(`/api/projects/${currentProject}/autopilot?since=${since}`, { cache: "no-store" })
      .then(r => (r.ok ? r.json() : []))
      .then((events: BuildEventLike[]) => {
        if (cancelled || stateRef.current === "running" || !Array.isArray(events)) return
        let startIdx = -1
        events.forEach((e, i) => { if (e.type === "autopilot_started") startIdx = i })
        if (startIdx < 0) return
        const run = events.slice(startIdx)
        const { steps: replayed, ended } = replayEvents({}, run)
        if (ended) return
        const last = run[run.length - 1]
        projectIdRef.current = currentProject
        sinceRef.current = last.createdAt ?? new Date().toISOString()
        failureRef.current = null
        setActiveProject(currentProject)
        setSteps(replayed)
        setStartedAt(new Date(run[0].createdAt ?? Date.now()).getTime())
        setState("running")
        if (pollRef.current) clearInterval(pollRef.current)
        pollRef.current = setInterval(poll, 2000)
      })
      .catch(() => { /* nothing to resume */ })
    return () => { cancelled = true }
  }, [currentProject, poll])

  const startPipeline = useCallback(async (projectId: string, opts?: { skipExisting?: boolean }) => {
    if (state === "running") {
      if (projectIdRef.current !== projectId) {
        toast({ kind: "info", title: "Generate All is already running", message: "Another project's blueprint is generating. Start this one when it finishes.", duration: 7000 })
      }
      return
    }
    // No mode chosen by the caller (sidebar): show the plan and its price first.
    let skipExisting = opts?.skipExisting
    if (skipExisting === undefined) {
      const mode = await chooseMode(projectId)
      if (!mode) return
      skipExisting = mode.skipExisting
    }
    failureRef.current = null
    projectIdRef.current = projectId
    sinceRef.current = new Date().toISOString()
    setActiveProject(projectId)
    setState("running")
    setSteps({})
    setStartedAt(Date.now())
    setElapsed(0)

    try {
      const res = await fetch(`/api/projects/${projectId}/autopilot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ skipExisting }),
      })
      if (!res.ok) {
        setState("error")
        toast({ kind: "error", title: "Generate All didn't start", message: await describeFailure(res), duration: 10000 })
        return
      }
      pollRef.current = setInterval(poll, 2000)
    } catch {
      setState("error")
      toast({ kind: "error", title: "Generate All didn't start", message: "Couldn't reach the server. Check your connection and try again.", duration: 10000 })
    }
  }, [state, poll])

  const cancelPipeline = useCallback(() => {
    if (state !== "running") return
    clearTimers()
    setState("error")
    projectIdRef.current = ""
  }, [state, clearTimers])

  const dismiss = useCallback(() => {
    if (state === "running") return // Can't dismiss while running
    setState("idle")
    setSteps({})
    setElapsed(0)
    setActiveProject("")
    clearTimers()
  }, [state, clearTimers])

  // Cleanup on unmount
  useEffect(() => () => clearTimers(), [clearTimers])

  const doneCount = PIPELINE_STEPS.filter(s => steps[s.key]?.status === "success").length
  const progressPct = Math.round((doneCount / PIPELINE_STEPS.length) * 100)
  const runningStep = PIPELINE_STEPS.find(s => steps[s.key]?.status === "running")
  const currentStepLabel = runningStep?.label ?? ""

  return (
    <Ctx.Provider value={{
      projectId: activeProject,
      state, steps, doneCount,
      totalSteps: PIPELINE_STEPS.length,
      progressPct, currentStepLabel,
      elapsedSeconds: elapsed,
      startPipeline, cancelPipeline, dismiss,
    }}>
      {children}
    </Ctx.Provider>
  )
}
