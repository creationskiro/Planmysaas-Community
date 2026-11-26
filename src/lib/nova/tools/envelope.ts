/**
 * Envelope helpers for NovaTool results. Tools never throw — they construct
 * a `{ ok, data?, error? }` result via these functions.
 *
 * ERR codes are stable strings so the loop can branch on them (retry vs.
 * surface vs. log). Keep the list narrow; reject the urge to add a new
 * code per error — reuse existing codes with richer `message`/`details`.
 */

import type { ToolResult, ToolError, SuspendedResult } from "./types"
import type { z } from "zod"

// ─── Stable error codes ────────────────────────────────────────────────

export const ERR = {
  /** Tool input failed Zod validation. Model should retry with fixed input. */
  VALIDATION: "VALIDATION",
  /** Resource (project/feature/version) not found or caller has no access. */
  NOT_FOUND: "NOT_FOUND",
  /** Permission / capability check failed. Surface to user, don't retry. */
  PERMISSION_DENIED: "PERMISSION_DENIED",
  /** Upstream provider rate-limited us (Anthropic/OpenAI/DB). Retryable. */
  RATE_LIMITED: "RATE_LIMITED",
  /** Credit preflight returned 402 (insufficient balance or plan gate). */
  INSUFFICIENT_CREDITS: "INSUFFICIENT_CREDITS",
  /** External API (web_search, MCP server, research provider) failed. */
  EXTERNAL_API: "EXTERNAL_API",
  /** Tool tried to use a feature not available in current session (e.g. no suspend hook). */
  UNAVAILABLE: "UNAVAILABLE",
  /** Tool hit its cost cap (max tokens, timeout, budget). */
  BUDGET_EXCEEDED: "BUDGET_EXCEEDED",
  /** Model returned unparseable JSON after repair attempts (§34.9). */
  MODEL_OUTPUT_INVALID: "MODEL_OUTPUT_INVALID",
  /** Conflict — another user/session is currently writing the same resource. */
  CONFLICT: "CONFLICT",
  /** Last-resort bucket for unanticipated internal errors. */
  INTERNAL: "INTERNAL",
} as const

export type ErrCode = (typeof ERR)[keyof typeof ERR]

// ─── Constructors ──────────────────────────────────────────────────────

export function ok<T>(data: T, warnings?: string[]): ToolResult<T> {
  return warnings && warnings.length > 0
    ? { ok: true, data, warnings }
    : { ok: true, data }
}

export function err(
  code: ErrCode,
  message: string,
  opts: { retryable?: boolean; details?: unknown } = {},
): ToolResult<never> {
  const error: ToolError = {
    code,
    message,
    ...(opts.retryable !== undefined ? { retryable: opts.retryable } : {}),
    ...(opts.details !== undefined ? { details: opts.details } : {}),
  }
  return { ok: false, error }
}

export function suspended(reason: string, resumeSchema?: z.ZodSchema): SuspendedResult {
  return {
    ok: false,
    suspended: true,
    reason,
    ...(resumeSchema ? { resumeSchema } : {}),
  }
}

// ─── Type guards ───────────────────────────────────────────────────────

export function isSuspended(r: ToolResult): r is SuspendedResult {
  return r.ok === false && (r as SuspendedResult).suspended === true
}

export function isError(
  r: ToolResult,
): r is { ok: false; error: ToolError } {
  return r.ok === false && !(r as SuspendedResult).suspended
}

// ─── Zod integration ───────────────────────────────────────────────────

/**
 * Parse input via Zod and convert failure to a structured VALIDATION error.
 * Used by the registry's wrapper so every tool gets consistent input
 * validation without per-tool boilerplate.
 */
export function parseInput<T>(
  schema: z.ZodSchema<T>,
  raw: unknown,
): { ok: true; value: T } | { ok: false; result: ToolResult<never> } {
  const parsed = schema.safeParse(raw)
  if (parsed.success) return { ok: true, value: parsed.data }
  return {
    ok: false,
    result: err(ERR.VALIDATION, "Tool input failed validation", {
      retryable: true,
      details: parsed.error.issues.map(i => ({
        path: i.path.join("."),
        message: i.message,
        code: i.code,
      })),
    }),
  }
}
