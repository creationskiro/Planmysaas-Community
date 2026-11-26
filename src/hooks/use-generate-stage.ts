"use client"

/**
 * useGenerateStage — shared hook for every per-page "Generate" button.
 *
 * Replaces the boilerplate every page reinvented:
 *   const generate = async () => {
 *     setGenerating(true)
 *     try { await fetch(...) ; mutate() }
 *     finally { setGenerating(false) }
 *   }
 *
 * Problem with that pattern: it SILENTLY swallowed 422 / 402 / 403 errors.
 * User clicks Generate → spinner → nothing happens. They had no idea why.
 *
 * This hook captures the structured error envelope from our generation
 * endpoints and exposes it as a typed `error` value so the UI can render
 * a real banner with actionable next steps (e.g. "Generate Architecture
 * first →" deep link for missing-upstream-dependencies).
 *
 * Error categories the hook normalises:
 *   - "missing-deps"      (422 — backend's enforceStageDeps caught it)
 *   - "credits"           (402 — insufficient credits / preflight blocked)
 *   - "forbidden"         (403 — role lacks canRunAI)
 *   - "conflict"          (409 — pipeline lock / concurrent run)
 *   - "validation"        (400 — bad input)
 *   - "server"            (500 — generic server failure)
 *   - "network"           (fetch threw — offline / timeout)
 */

import { useCallback, useState } from "react"

// ─── Error envelope types ─────────────────────────────────────────────

export type GenerateErrorKind =
  | "missing-deps"
  | "credits"
  | "regen-limit"
  | "forbidden"
  | "conflict"
  | "validation"
  | "server"
  | "network"

export interface MissingDep {
  stage: string
  label: string
}

export interface GenerateError {
  kind:        GenerateErrorKind
  /** Human-readable message — fallback when we don't have a structured banner. */
  message:     string
  /** Backend's stage label (e.g. "frontend_blueprint") that the user tried to run. */
  stage?:      string
  /** Populated when kind === "missing-deps". UI deep-links each one. */
  missing?:    MissingDep[]
  /** Raw response body, for debugging. */
  raw?:        unknown
}

interface UseGenerateStageArgs {
  projectId: string
  /** URL path under /api/projects/[id]/ — e.g. "architecture". */
  endpoint:  string
  /** Optional request body (most endpoints accept POST {} ). */
  body?:     Record<string, unknown>
  /** Called when the POST returns 2xx — page refetches its data here. */
  onSuccess?: (data: unknown) => void | Promise<void>
}

export interface UseGenerateStageResult {
  generate:      () => Promise<void>
  /** True while the fetch is in flight. */
  isGenerating:  boolean
  /** Last structured error (or null). Cleared by `clearError()` or next call. */
  error:         GenerateError | null
  clearError:    () => void
}

export function useGenerateStage(args: UseGenerateStageArgs): UseGenerateStageResult {
  const [isGenerating, setIsGenerating] = useState(false)
  const [error,        setError]        = useState<GenerateError | null>(null)

  const clearError = useCallback(() => setError(null), [])

  const generate = useCallback(async () => {
    setIsGenerating(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${args.projectId}/${args.endpoint}`, {
        method:  "POST",
        headers: args.body ? { "Content-Type": "application/json" } : undefined,
        body:    args.body ? JSON.stringify(args.body) : undefined,
      })
      if (res.ok || res.status === 202) {
        const data = await res.json().catch(() => ({}))
        if (args.onSuccess) await args.onSuccess(data)
        return
      }
      // Parse structured error envelope.
      const body = await res.json().catch(() => ({}))
      setError(normaliseError(res.status, body))
    } catch (e) {
      setError({
        kind:    "network",
        message: e instanceof Error ? e.message : "Network error — check your connection and try again.",
        raw:     e,
      })
    } finally {
      setIsGenerating(false)
    }
  }, [args.projectId, args.endpoint, args.body, args.onSuccess])

  return { generate, isGenerating, error, clearError }
}

// ─── Internals ────────────────────────────────────────────────────────

export function normaliseError(status: number, body: any): GenerateError {
  // Backend's missing-upstream-dependencies envelope (from enforceStageDeps).
  if (status === 422 && body?.error === "missing-upstream-dependencies" && Array.isArray(body?.missing)) {
    return {
      kind:    "missing-deps",
      message: body.message ?? "Some upstream stages need to run first.",
      stage:   body.stage,
      missing: body.missing.filter((m: any) =>
        m && typeof m.stage === "string" && typeof m.label === "string"
      ) as MissingDep[],
      raw:     body,
    }
  }
  if (status === 402) {
    // A 402 is NOT always a credit shortage — regen/polish caps are plan
    // limits that come back as 402 too. Distinguish by code so we never tell a
    // user with a full balance to "top up".
    if (body?.code === "regen_limit" || body?.code === "polish_limit") {
      return {
        kind:    "regen-limit",
        message: body?.error ?? "You've hit this step's regeneration limit on your plan. Upgrade for unlimited.",
        raw:     body,
      }
    }
    return {
      kind:    "credits",
      message: body?.error ?? "Insufficient credits — top up to continue.",
      raw:     body,
    }
  }
  if (status === 403) {
    return {
      kind:    "forbidden",
      message: body?.error ?? "Your role doesn't permit this action.",
      raw:     body,
    }
  }
  if (status === 409) {
    return {
      kind:    "conflict",
      message: body?.error ?? "Another generation is already running for this stage.",
      raw:     body,
    }
  }
  if (status === 400) {
    return {
      kind:    "validation",
      message: body?.error ?? "Invalid request.",
      raw:     body,
    }
  }
  return {
    kind:    "server",
    message: body?.error ?? `Generation failed (HTTP ${status}). Please try again.`,
    raw:     body,
  }
}
