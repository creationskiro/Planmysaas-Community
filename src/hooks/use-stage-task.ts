"use client"

/**
 * useStageTask — follow the background task a stage page just started, until
 * it completes or fails.
 *
 * Stage endpoints answer 202 with a NovaTask id and generate in the
 * background. Pages used to mirror useGenerateStage's `isGenerating` into
 * their own `generating` flag and poll for rows newer than a client clock
 * reading. `isGenerating` drops to false the moment the 202 lands, so the flag
 * went with it, the poll never ran, and the page fell straight back to its
 * empty state. A failure in the background was never shown at all: the user
 * clicked Generate, saw a flash, and nothing happened.
 *
 * This hook polls the task itself (GET /api/nova/tasks/[id]), so the spinner
 * lasts exactly as long as the work, and a failure lands in the same banner as
 * every other generate error.
 *
 * Usage:
 *   const task = useStageTask({ onDone: () => mutate() })
 *   const { generate, isGenerating, error } = useGenerateStage({ ..., onSuccess: task.start })
 *   const generating = isGenerating || task.running
 *   <DepErrorBanner error={error ?? task.failure} ... />
 */

import { useCallback, useEffect, useRef, useState } from "react"
import type { GenerateError } from "./use-generate-stage"

const POLL_MS = 3_000
// Stage routes give the model up to ~5 minutes. Past this the task is either
// dead (the container restarted under it) or badly stuck; stop the spinner.
const GIVE_UP_MS = 8 * 60_000
const GAVE_UP = "__gave_up__"

/** Task errors are internal (provider names, stack text); say what happened instead. */
function friendlyTaskError(raw: string): string {
  if (raw === GAVE_UP) {
    return "This is taking much longer than usual. It may still finish — check back in a few minutes before trying again."
  }
  if (/truncat|cut off|incomplete|max.?tokens|finish_reason/i.test(raw)) {
    return "The result came back incomplete, so nothing was saved and no credits were used. Try again."
  }
  if (/time.?out|timed out|abort|fetch failed/i.test(raw)) {
    return "Generation took too long and was stopped. Nothing was saved and no credits were used. Try again."
  }
  return "Generation failed in the background. Nothing was saved and no credits were used. Try again."
}

export function useStageTask({ onDone }: { onDone: () => unknown }) {
  const [taskId,  setTaskId]  = useState<string | null>(null)
  const [failure, setFailure] = useState<GenerateError | null>(null)
  const onDoneRef = useRef(onDone)
  useEffect(() => { onDoneRef.current = onDone })

  const finish = useCallback((error: string | null) => {
    setTaskId(null)
    if (error !== null) {
      console.warn("[stage-task] generation did not complete:", error)
      setFailure({ kind: "server", message: friendlyTaskError(error) })
    }
    void onDoneRef.current()
  }, [])

  useEffect(() => {
    if (!taskId) return
    const startedAt = Date.now()
    let cancelled = false

    const tick = async () => {
      try {
        const res = await fetch(`/api/nova/tasks/${encodeURIComponent(taskId)}`, { cache: "no-store" })
        if (cancelled || !res.ok) return
        const task = await res.json() as { status?: string; error?: string | null }
        if (cancelled) return
        if (task.status === "complete") return finish(null)
        if (task.status === "failed" || task.status === "stuck") return finish(task.error ?? "")
      } catch {
        // Transient network error — the next tick tries again.
      }
      if (!cancelled && Date.now() - startedAt > GIVE_UP_MS) finish(GAVE_UP)
    }

    const timer = setInterval(tick, POLL_MS)
    return () => { cancelled = true; clearInterval(timer) }
  }, [taskId, finish])

  /** Pass as useGenerateStage's onSuccess. */
  const start = useCallback((data: unknown) => {
    setFailure(null)
    const id = (data as { taskId?: unknown } | null)?.taskId
    // A 200 without a task id means the work already ran inline.
    if (typeof id === "string" && (data as { status?: unknown }).status !== "complete") setTaskId(id)
    else void onDoneRef.current()
  }, [])

  const clearFailure = useCallback(() => setFailure(null), [])

  return { running: taskId !== null, failure, clearFailure, start }
}
