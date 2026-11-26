/**
 * Tool: `idea_section.read`
 *
 * Returns the parsed content of one section of a validation Idea report
 * (Quick / Full / Upgrade tier). Use BEFORE proposing edits via
 * `idea_section.targeted_edit` — the model needs to see the current
 * structured payload to construct a precise patch.
 *
 * The validation Idea is workspace-scoped (NOT project-scoped) so this
 * tool sets requiresProject=false. Workspace membership is verified
 * inside execute() via the Idea→Workspace relation filter.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  ideaId:     z.string().min(5).max(64).describe("Idea.id (validation report) — workspace-scoped"),
  sectionKey: z.string().min(2).max(80).describe("Section key — e.g. 'problem-validation', 'upgrade-snapshot', 'quick-verdict'"),
}).strict()

const OutputSchema = z.object({
  id:            z.string(),
  ideaId:        z.string(),
  sectionKey:    z.string(),
  phase:         z.number(),
  tier:          z.string(),
  status:        z.string(),
  content:       z.unknown().nullable(),
  rawText:       z.string().nullable(),
  qualityScore:  z.number().nullable(),
  criticNotes:   z.string().nullable(),
  errorMsg:      z.string().nullable(),
  startedAt:     z.string().nullable(),
  completedAt:   z.string().nullable(),
  citations:     z.array(z.object({
    id:         z.string(),
    url:        z.string().nullable(),
    title:      z.string().nullable(),
    domain:     z.string().nullable(),
    sourceType: z.string(),
    quote:      z.string().nullable(),
    isAlive:    z.boolean(),
  })),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const ideaSectionReadTool: NovaTool<Input, Output> = {
  name: "idea_section.read",
  description:
    "Read the parsed content + citations of ONE section of an Idea " +
    "validation report. Pass ideaId + sectionKey. Use before proposing " +
    "edits so suggestions reference the actual structured payload, not a " +
    "guess at its shape. Returns null content if the section hasn't " +
    "generated yet (status='pending' or 'running').",
  inputSchema:    InputSchema,
  outputSchema:   OutputSchema,
  capability:     "canRead",
  intent:         "read",
  requiresProject: false,
  cost:           { creditsCharged: 0 },
  annotations:    { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    if (!ctx.workspaceId) {
      return err(ERR.VALIDATION, "ToolContext.workspaceId is required for idea_section.read")
    }

    const section = await db.ideaSection.findFirst({
      where: {
        ideaId:     input.ideaId,
        sectionKey: input.sectionKey,
        idea: {
          deletedAt:   null,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      select: {
        id:           true,
        ideaId:       true,
        sectionKey:   true,
        phase:        true,
        tier:         true,
        status:       true,
        content:      true,
        rawText:      true,
        qualityScore: true,
        criticNotes:  true,
        errorMsg:     true,
        startedAt:    true,
        completedAt:  true,
        citations: {
          orderBy: { createdAt: "asc" },
          take: 100,
          select: {
            id:         true,
            url:        true,
            title:      true,
            domain:     true,
            sourceType: true,
            quote:      true,
            isAlive:    true,
          },
        },
      },
    })

    if (!section) {
      return err(
        ERR.NOT_FOUND,
        `Section "${input.sectionKey}" not found for idea ${input.ideaId} in this workspace.`,
      )
    }

    return ok({
      id:            section.id,
      ideaId:        section.ideaId,
      sectionKey:    section.sectionKey,
      phase:         section.phase,
      tier:          section.tier,
      status:        section.status,
      content:       section.content ?? null,
      rawText:       section.rawText,
      qualityScore:  section.qualityScore,
      criticNotes:   section.criticNotes,
      errorMsg:      section.errorMsg,
      startedAt:     section.startedAt?.toISOString() ?? null,
      completedAt:   section.completedAt?.toISOString() ?? null,
      citations:     section.citations.map((c) => ({
        id:         c.id,
        url:        c.url,
        title:      c.title,
        domain:     c.domain,
        sourceType: c.sourceType,
        quote:      c.quote,
        isAlive:    c.isAlive,
      })),
    })
  },
}

registerTool(ideaSectionReadTool)
