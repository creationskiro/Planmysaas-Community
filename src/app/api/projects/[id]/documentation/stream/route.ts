import { NextRequest, NextResponse } from "next/server"
import { MODELS } from "@/lib/ai/models"
import { recordOpenAIResponse } from "@/lib/ai/usage"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import OpenAI from "openai"
import { withRetry } from "@/lib/ai/retry"
import { DOC_TITLES, DOC_PROMPTS, checkDependencies, buildPersona, buildVisualMandate } from "@/lib/documentation/generation"
import { buildVisualBundle, renderVisualBundleForPrompt, enforceVisualBundle, dedupeSections, rebuildContents, normalizeOverview, stripNestedHeaders, ensureOverviewSummaryOrder } from "@/lib/documentation/visuals"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { docTypeAction } from "@/lib/credits/plans"
import { startRun } from "@/lib/ai/usage-context"

// True token-level streaming: SSE emits { type: "section" } events as each
// section completes + { type: "done" } at the end.
//
// Output format — markdown-native so tables, ```chart, ```mermaid blocks
// pass through untouched (previous single-line JSON format made the model
// drop visuals because escaping multi-line content was unreliable):
//
//   <<SEC>>
//   TITLE: Section Name
//   <blank line>
//   ...full markdown content, multi-line, with tables / charts / mermaid...
//   <<ENDSEC>>
//
// Parser: split on <<SEC>> and <<ENDSEC>>, pull TITLE and the rest.

export const maxDuration = 300
export const dynamic = "force-dynamic"

const SEC_START = "<<SEC>>"
const SEC_END = "<<ENDSEC>>"

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const body = await req.json().catch(() => ({}))
  const docType: string = body.type ?? "prd"

  const action = docTypeAction(docType)
  const block = await preflightOr402({ workspaceId: project.workspaceId, action, projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: action, workspaceId: project.workspaceId, userId, projectId: project.id })

  // Fetch full project context (same include as non-streaming path)
  const fullProject = await db.project.findUnique({
    where: { id: project.id },
    include: {
      idea: true,
      productDefinition: true,
      architectureVersions: {
        orderBy: { createdAt: "desc" }, take: 1,
        include: { nodes: true },
      },
      featureSpecVersions: {
        orderBy: { createdAt: "desc" }, take: 1,
        include: { specs: true },
      },
      technicalDesignVersions: {
        orderBy: { createdAt: "desc" }, take: 1,
        include: {
          dataModels: true, services: true,
          apiGroups: { include: { endpoints: true } },
          jobs: true,
        },
      },
      phasePlanVersions: {
        orderBy: { createdAt: "desc" }, take: 1,
        include: { phases: true },
      },
      researchRuns: {
        where: { status: { in: ["completed", "complete", "skills_pending"] } },
        orderBy: { createdAt: "desc" }, take: 1,
        include: { competitors: true, insights: true, gaps: true },
      },
      analysisRuns: {
        where: { status: "complete" }, orderBy: { createdAt: "desc" }, take: 1,
      },
    },
  })
  if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const depError = checkDependencies(docType, fullProject)
  if (depError) return NextResponse.json({ error: depError }, { status: 422 })

  const promptFn = DOC_PROMPTS[docType]
  if (!promptFn) return NextResponse.json({ error: `Unknown doc type: ${docType}` }, { status: 400 })

  // Compute next version tag + create doc record
  const existingCount = await db.document.count({
    where: { projectId: project.id, type: docType },
  })
  const versionTag = `v${existingCount + 1}`
  const doc = await db.document.create({
    data: {
      projectId: project.id, type: docType,
      title: DOC_TITLES[docType] ?? docType,
      status: "generating", versionTag,
    },
  })

  const persona = buildPersona(docType)
  const visualMandate = buildVisualMandate(docType)
  const visualBundle = buildVisualBundle(docType, fullProject)
  const visualBundleText = renderVisualBundleForPrompt(visualBundle)

  // Stream response
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: any) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`))
      }

      send({ type: "doc", doc })

      try {
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })
        const systemPrompt = buildStreamingSystemPrompt(persona, visualMandate)
        const userPrompt = promptFn(fullProject) +
          (visualBundleText ? `\n\n${visualBundleText}` : "") +
          `\n\n=== OUTPUT FORMAT ===\n` +
          `Return each section wrapped in these literal delimiters, nothing else:\n\n` +
          `${SEC_START}\n` +
          `TITLE: <Section Title>\n\n` +
          `<full markdown content — multi-line, with tables, \`\`\`chart blocks, \`\`\`mermaid blocks, blockquotes, etc.>\n` +
          `${SEC_END}\n\n` +
          `Repeat ${SEC_START} … ${SEC_END} for every section. Do NOT escape newlines. Do NOT wrap in JSON. Include every visual (tables/charts/mermaid) exactly as you would in a normal markdown file.`

        const openaiStream = await withRetry(() => openai.chat.completions.create({
          model: MODELS.openai.cheap,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user",   content: userPrompt },
          ],
          temperature: 0.5,
          stream: true,
          stream_options: { include_usage: true },
        }), { label: `doc-stream:${docType}` })

        let buffer = ""
        let order = 0

        const processBuffer = async () => {
          while (true) {
            const startIdx = buffer.indexOf(SEC_START)
            if (startIdx === -1) break
            const endIdx = buffer.indexOf(SEC_END, startIdx + SEC_START.length)
            if (endIdx === -1) break // wait for more tokens
            const sectionBlock = buffer.slice(startIdx + SEC_START.length, endIdx).trim()
            buffer = buffer.slice(endIdx + SEC_END.length)
            const parsed = parseSectionBlock(sectionBlock)
            if (parsed) {
              const saved = await db.documentSection.create({
                data: {
                  documentId: doc.id,
                  title: parsed.title,
                  content: parsed.content,
                  order: order++,
                },
              })
              send({ type: "section", section: saved })
            }
          }
        }

        for await (const chunk of openaiStream) {
          // The last chunk carries the usage block and no choices.
          if (chunk.usage) recordOpenAIResponse(chunk, { model: MODELS.openai.cheap, purpose: "documentation" })
          const token = chunk.choices[0]?.delta?.content ?? ""
          if (!token) continue
          buffer += token
          await processBuffer()
          if (order === 0) send({ type: "tokens", count: buffer.length })
        }

        // Final flush — any trailing section without final delimiter
        await processBuffer()
        if (buffer.includes(SEC_START) && !buffer.includes(SEC_END)) {
          // Model cut off mid-section; salvage what we can.
          const startIdx = buffer.indexOf(SEC_START)
          const tail = buffer.slice(startIdx + SEC_START.length).trim()
          const parsed = parseSectionBlock(tail)
          if (parsed) {
            const saved = await db.documentSection.create({
              data: { documentId: doc.id, title: parsed.title, content: parsed.content, order: order++ },
            })
            send({ type: "section", section: saved })
          }
        }

        if (order === 0) throw new Error("No sections produced by model")

        // Clean up the doc server-side:
        //  1. Merge any duplicate-titled sections the model emitted.
        //  2. Inject pre-built visuals that the model skipped.
        // We re-write the DB from scratch for this doc so the order reflects
        // the deduped result.
        const savedSections = await db.documentSection.findMany({
          where: { documentId: doc.id },
          orderBy: { order: "asc" },
        })
        const deduped = dedupeSections(
          savedSections.map((s) => ({ title: s.title, content: s.content }))
        )
        const ordered = ensureOverviewSummaryOrder(deduped)
        const enforced = normalizeOverview(stripNestedHeaders(rebuildContents(enforceVisualBundle(ordered, visualBundle))))

        // If dedupe collapsed sections or enforce added content, reconcile
        // the DB: delete everything, re-create in the new order, then stream
        // the refreshed list back to the client.
        const changed =
          enforced.length !== savedSections.length ||
          enforced.some((s, i) =>
            savedSections[i]?.title !== s.title ||
            savedSections[i]?.content !== s.content
          )
        if (changed) {
          await db.documentSection.deleteMany({ where: { documentId: doc.id } })
          for (let i = 0; i < enforced.length; i++) {
            const s = enforced[i]
            const saved = await db.documentSection.create({
              data: { documentId: doc.id, title: s.title, content: s.content, order: i },
            })
            send({ type: "section", section: saved })
          }
        }

        await db.document.update({ where: { id: doc.id }, data: { status: "complete" } })
        await chargeAndReturn({ workspaceId: project.workspaceId, action, projectId: project.id, userId })
        send({ type: "done", total: order })
      } catch (err: any) {
        const msg = err?.message ?? "Streaming generation failed"
        console.error("[doc-stream] failed:", msg)
        await db.document.update({
          where: { id: doc.id },
          data: { status: "failed", title: (DOC_TITLES[docType] ?? docType) + ` (Failed: ${msg.slice(0, 120)})` },
        }).catch(() => {})
        send({ type: "error", message: msg })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}

// Extract { title, content } from a section block. Expected shape:
//   TITLE: <title>
//   <blank line>
//   <markdown content>
// Tolerant: first line with "TITLE:" becomes title; everything after is content.
function parseSectionBlock(block: string): { title: string; content: string } | null {
  const lines = block.split("\n")
  let title = ""
  let i = 0
  for (; i < lines.length; i++) {
    const m = lines[i].match(/^\s*TITLE\s*:\s*(.+)$/i)
    if (m) { title = m[1].trim(); i++; break }
    // Tolerate first non-empty line as title when model omits TITLE: prefix
    if (lines[i].trim() && !title) {
      title = lines[i].trim().replace(/^#+\s*/, "").trim()
      i++; break
    }
  }
  const content = lines.slice(i).join("\n").replace(/^\s+/, "").trimEnd()
  if (!title || !content) return null
  return { title, content }
}

function buildStreamingSystemPrompt(persona: string, visualMandate: string): string {
  return `${persona}

You are producing executive-grade product documentation (McKinsey / BCG / Stripe docs team caliber).

VOICE & TONE — non-negotiable:
- Write like a human expert, not an AI. Plain, confident, direct prose.
- BANNED phrases (never use): "delve into", "leverage", "seamless", "robust", "cutting-edge", "game-changer", "unlock the power of", "harness", "elevate", "empower", "revolutionize", "synergy", "holistic", "at the end of the day", "it's worth noting", "furthermore", "moreover", "in conclusion", "world-class", "industry-leading", "paradigm shift".
- Short, concrete sentences. Active voice. Plain English. No jargon.
- Decisive — state recommendations, don't hedge.

STRUCTURE & VISUALS:
- Tables for comparisons, matrices, schemas, pricing tiers, role/permission grids.
- Bullet lists only for 3+ parallel items.
- Numbered lists for ordered sequences.
- Callouts with "> " for warnings or key insights.
- Mermaid fenced blocks for architecture/flow/sequence/ER/gantt diagrams.
- \`\`\`chart fenced JSON blocks (types: bar, metrics, timeline, donut, progress) for quantitative data ONLY when numbers are defensible.
- Bold **terms** on first introduction.

GROUNDING & HONESTY (most important):
- Every claim, number, name, feature MUST come from the input payload. Do not invent.
- Missing data → "TBD — requires input from founder" or omit. Never fabricate.
- BANNED placeholders: "Acme", "Example Inc.", "Lorem ipsum", fantasy TAMs, made-up competitors/customers/investors.
- Numbers must state their assumption. No inflation, no sandbagging.
- Thin input → shorter doc, not padded.

DOCUMENT STRUCTURE (every doc):
1. "Document Overview" (≤90 words): Audience, Author role, Date, Version, Purpose.
2. "Executive Summary" (100–140 words): TL;DR with key takeaway, 2-3 key facts, the ask.
3. "Contents": numbered list of every subsequent section title.
4. Core doc-specific sections (from the user prompt).
5. For decision sections, end with:
   **Recommendation:** <call>
   **Why:** <reason>
   **Tradeoff accepted:** <what we give up>
   **Revisit when:** <trigger>
6. Last: "Glossary & Acronyms" table (omit if < 4 domain terms).

CONFIDENCE TAGS on numbers/claims:
- \`[Input]\` — from project payload
- \`[Assumption]\` — computed; state the assumption
- \`[Benchmark]\` — industry reference
- \`[TBD]\` — needs founder input

WORD BUDGETS:
- Overview ≤90, Executive Summary 100–140, Contents list-only
- Core sections 150–400 (hero sections ~350, support ~200)
- Concise + grounded beats padded + vague.

CROSS-REFERENCES: use "see §N" where N is the section number (Overview = §1).

VISUALS (strict): "PRE-BUILT VISUALS" (user prompt) are the ONLY visuals in this doc. Include each block verbatim exactly once in the named section. Do NOT duplicate them. Do NOT create your own tables/charts/mermaid that overlap with pre-built blocks. Do NOT invent visuals that weren't given.

NO REPEATED SECTIONS: each section title appears exactly once. If content would repeat, collapse it into the earlier section and reference with "see §N".

OUTPUT: wrap EACH section between literal "${SEC_START}" and "${SEC_END}" markers on their own lines. Inside, put "TITLE: …" line, blank line, then multi-line markdown content. Include visuals literally — no escaping, no JSON wrapping.`
}
