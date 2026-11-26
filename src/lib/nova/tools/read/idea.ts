/**
 * Tool: `idea.read`
 *
 * Returns the project's ProjectIdea — the founder's raw input that all
 * downstream stages (research, architecture, features, prompts) consume.
 *
 * ProjectIdea has 1:1 with Project. Returns null fields if the founder
 * hasn't filled all sections yet (common during early creation flow).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({}).strict()

const OutputSchema = z.object({
  id:                z.string(),
  oneLineSummary:    z.string().nullable(),
  problemStatement:  z.string().nullable(),
  targetAudience:    z.string().nullable(),
  businessModel:     z.string().nullable(),
  keyFeatures:       z.unknown(),  // Json array
  founderRules:      z.string().nullable(),
  productGoal:       z.string().nullable(),
  mainUserAction:    z.string().nullable(),
  geoMarket:         z.string().nullable(),
  constraints:       z.string().nullable(),
  designDirection:   z.string().nullable(),
  advancedFeatures:  z.unknown(),
  userRoles:         z.string().nullable(),
  integrations:      z.string().nullable(),
  competitors:       z.string().nullable(),
  existingAssets:    z.string().nullable(),
  successCriteria:   z.string().nullable(),
  antiGoals:         z.string().nullable(),
  notes:             z.string().nullable(),
  productCategory:   z.string().nullable(),
  targetPlatform:    z.unknown(),
  techPrefs:         z.string().nullable(),
  completenessScore: z.number(),
  ideaSummary:       z.string().nullable(),
  updatedAt:         z.date(),
}).nullable()  // ProjectIdea may not exist yet

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const ideaReadTool: NovaTool<Input, Output> = {
  name: "idea.read",
  description:
    "Read the founder's project idea — problem statement, target audience, " +
    "business model, key features, constraints, geo market, founder rules, " +
    "and other inputs. Returns null if the founder hasn't filled idea fields " +
    "yet. Use BEFORE proposing any change so suggestions align with intent.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for idea.read")
    }

    const idea = await db.projectIdea.findFirst({
      where: {
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
    })

    // Idea is allowed to be null — returning null is success, not error.
    return ok(idea)
  },
}

registerTool(ideaReadTool)
