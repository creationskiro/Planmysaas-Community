import { NextRequest, NextResponse } from "next/server"
import { MODELS } from "@/lib/ai/models"
import { recordOpenAIResponse } from "@/lib/ai/usage"
import { db } from "@/lib/db"
import { requireProjectCapability } from "@/lib/project-guard"
import OpenAI from "openai"
import { withRetry } from "@/lib/ai/retry"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"

// Two-pass "Polish" — senior-reviewer critique + rewrite. Costs 1 credit.
// Produces a new v(n+1) document with status="complete" and the polished content.
export const maxDuration = 300

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  const resolved = await params
  const guard = await requireProjectCapability(Promise.resolve({ id: resolved.id }), "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  try {
    // Load the source document + sections
    const source = await db.document.findUnique({
      where: { id: resolved.docId },
      include: { sections: { orderBy: { order: "asc" } } },
    })
    if (!source || source.projectId !== project.id) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 })
    }
    if (source.status !== "complete" || !source.sections.length) {
      return NextResponse.json(
        { error: "Only completed documents can be polished. Please regenerate first." },
        { status: 400 }
      )
    }

    const block = await preflightOr402({ workspaceId: project.workspaceId, action: "documentation.polish", projectId: project.id })
    if (block) return block

    // Compute next version tag
    const existingCount = await db.document.count({
      where: { projectId: project.id, type: source.type },
    })
    const versionTag = `v${existingCount + 1}`

    // Create polished doc record with "generating" status. parentId points
    // back to the source so the diff view can compare section-by-section.
    // Keep the original title clean — the version dropdown already shows
    // the polished lineage (parentId + Sparkles badge in the UI).
    const polished = await db.document.create({
      data: {
        projectId: project.id,
        type: source.type,
        title: source.title.replace(/\s*\(Polished v\d+\)\s*$/i, "").trim(),
        status: "generating",
        versionTag,
        parentId: source.id,
      },
    })

    // Background critique + rewrite — wrapped in Nova v3 pipeline.
    const result = await runWithNovaPipeline({
      stage:        "documentation_polish",
      ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
      inputSnapshot: { sourceDocId: source.id, polishedDocId: polished.id, docType: source.type },
      generator: async (extras) => {
        void extras
        const started = Date.now()
        let sectionCount = 0
        try {
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })

        const sourceJson = JSON.stringify(
          source.sections.map((s) => ({ title: s.title, content: s.content })),
          null, 2
        )

        // Single-pass polish — critique + rewrite in one OpenAI call.
        // Saves ~50% of polish tokens vs the previous two-pass flow with zero
        // quality loss (the model can reason internally without emitting the
        // critique JSON separately).
        const polishPrompt = `You are a senior editor at a top consulting firm, reviewing the doc below for the CEO. Silently identify every issue (AI-tells like delve/leverage/seamless/robust/elevate/paradigm-shift/world-class/industry-leading, vague claims, invented numbers, weak recommendations, missing Exec Summary / Recommendation blocks / confidence tags / glossary, filler, repetition, buzzwords). Then rewrite the entire document fixing them — ADDITIVE only, never strip substance.

DOCUMENT TYPE: ${source.type}
DOCUMENT TITLE: ${source.title}

ORIGINAL (JSON of sections):
${sourceJson}

HARD PRESERVATION RULES (breaking these fails the polish):
1. Every markdown table, \`\`\`chart JSON block, \`\`\`mermaid block, blockquote, numbered list, and code block from the original MUST appear in your rewrite. Only exception: a visual containing INVENTED data — replace numbers, keep structure.
2. Every fact, feature name, role, workflow, endpoint, data field, phase from the original MUST remain.
3. Section order + titles stay (only change an obviously wrong title).
4. Section length does not collapse — 300-word prose stays ~300 words.
5. Count of tables + charts + mermaid blocks in your output >= count in original.

ADDITIVE CHANGES — what polish does:
- Rewrite AI-sounding sentences to tight, active-voice prose.
- Add missing Exec Summary / Recommendation blocks / confidence tags [Input]/[Assumption]/[Benchmark]/[TBD] / Glossary.
- Add 1–2 NEW visuals where data supports it but the original lacked (e.g. comparison table, bar chart of numbers already in prose).
- Replace vague claims with specific ones where data allows.
- Mark genuinely invented numbers as [TBD], keep the surrounding table/sentence.

FORMAT REMINDERS:
- Tables: \`| col | col |\\n| --- | --- |\\n| v | v |\`
- Charts: \`\`\`chart\\n{"type":"bar|metrics|timeline|donut|progress","title":"...","data":[...]}\\n\`\`\`
- Mermaid: \`\`\`mermaid\\nflowchart LR\\n  A --> B\\n\`\`\`

Return JSON only: { "sections": [ { "title": "...", "content": "..." } ] }. No fences.

Before returning: mentally count visuals in original vs your rewrite — if fewer, redo.`

        const polishRes = await withRetry(() => openai.chat.completions.create({
          model: MODELS.openai.cheap,
          messages: [{ role: "user", content: polishPrompt }],
          response_format: { type: "json_object" },
          temperature: 0.3,
        }), { label: `polish:${source.type}` })
        recordOpenAIResponse(polishRes, { model: MODELS.openai.cheap, purpose: "documentation.polish" })
        const parsed = JSON.parse(polishRes.choices[0].message.content ?? "{}")
        const sections: { title: string; content: string }[] = Array.isArray(parsed.sections)
          ? parsed.sections
          : []

        if (!sections.length) throw new Error("Polish rewrite returned no sections")
        sectionCount = sections.length

        await Promise.all(
          sections.map((s, i) =>
            db.documentSection.create({
              data: {
                documentId: polished.id,
                title: s.title ?? `Section ${i + 1}`,
                content: Array.isArray(s.content)
                  ? s.content.join("\n")
                  : typeof s.content === "string"
                    ? s.content
                    : JSON.stringify(s.content ?? ""),
                order: i,
              },
            })
          )
        )

        await db.document.update({
          where: { id: polished.id },
          data: { status: "complete" },
        })

        await chargeAndReturn({ workspaceId: project.workspaceId, action: "documentation.polish", projectId: project.id, userId })

        // Log credit usage — 1 credit per Polish. When balance enforcement
        // lands, switch to a check-then-deduct guarded before creating the
        // polished doc.
        const tokensIn = polishRes.usage?.prompt_tokens ?? 0
        const tokensOut = polishRes.usage?.completion_tokens ?? 0
        await db.creditUsage.create({
          data: {
            projectId: project.id,
            userId,
            provider: "openai",
            tokensIn,
            tokensOut,
            costCents: 1, // conceptual "1 credit" per polish
            source: "doc-polish",
          },
        }).catch(() => {})

        console.log(`[doc-polish] ${source.type} polished in ${Date.now() - started}ms — ${tokensIn + tokensOut} tokens`)
        } catch (err: any) {
          const msg = err?.message ?? "Polish failed"
          console.error("[doc-polish] failed:", msg)
          await db.document.update({
            where: { id: polished.id },
            data: { status: "failed", title: source.title + ` (Polish failed: ${msg.slice(0, 120)})` },
          }).catch(() => {})
        }
        const fresh = await db.document.findUnique({
          where: { id: polished.id }, select: { status: true },
        })
        return {
          polishedDocId: polished.id,
          sourceDocId:   source.id,
          status:        fresh?.status ?? "unknown",
          sectionCount,
          durationMs:    Date.now() - started,
        }
      },
    })
    return pipelineResponse(result)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
