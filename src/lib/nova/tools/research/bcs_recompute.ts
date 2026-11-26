/**
 * Tool: `bcs.recompute`
 *
 * Wraps the existing Plan Completeness (BCS) system (src/lib/bcs/recompute.ts +
 * src/lib/bcs/score.ts). Recomputes the 0-100 score for the current project
 * across 7 weighted components: idea clarity, market opportunity, competition
 * awareness, architecture maturity, feature definition, roadmap clarity, and
 * build readiness.
 *
 * Returns score + band (red/yellow/green/gold) + breakdown + top strengths
 * and gaps. Use after any pipeline-stage change to surface impact.
 *
 * Capability: canRunAI (recompute may load AI-derived data; cheap but counts
 * as a generative-side action so we gate on plan).
 */

import { z } from "zod"
import { recomputeBCS } from "@/lib/bcs/recompute"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({}).strict()

const BreakdownSchema = z.record(z.string(), z.number())

const OutputSchema = z.object({
  score:     z.number().min(0).max(100),
  band:      z.enum(["red", "yellow", "green", "gold"]),
  breakdown: BreakdownSchema,
  strengths: z.array(z.string()),
  gaps:      z.array(z.string()),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const bcsRecomputeTool: NovaTool<Input, Output> = {
  name: "bcs.recompute",
  description:
    "Recompute the Plan Completeness score (internally BCS) for the current " +
    "project — a 0-100 measure of how complete the plan is, NOT a verdict on " +
    "the idea (that is Idea Strength), across 7 weighted components (idea clarity, " +
    "market opportunity, competition awareness, architecture maturity, " +
    "feature definition, roadmap clarity, build readiness). Returns score + " +
    "band (red/yellow/green/gold) + breakdown + top strengths + top gaps. " +
    "Call this AFTER any meaningful pipeline change to surface its impact.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRunAI",
  intent:     "write",
  cost:       { creditsCharged: 0 },  // recompute is cheap; no model call
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for bcs.recompute")
    }

    try {
      const result = await recomputeBCS(ctx.projectId)
      return ok({
        score:     result.score,
        band:      result.band,
        breakdown: result.breakdown as unknown as Record<string, number>,
        strengths: result.strengths,
        gaps:      result.gaps,
      })
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "BCS recompute failed"
      return err(ERR.INTERNAL, `bcs.recompute: ${message}`, { retryable: true })
    }
  },
}

registerTool(bcsRecomputeTool)
