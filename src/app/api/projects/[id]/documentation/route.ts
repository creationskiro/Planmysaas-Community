import { NextRequest, NextResponse } from "next/server"
import { MODELS } from "@/lib/ai/models"
import { recordOpenAIResponse } from "@/lib/ai/usage"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import OpenAI from "openai"
import { withRetry } from "@/lib/ai/retry"
import { buildVisualBundle, renderVisualBundleForPrompt, enforceVisualBundle, dedupeSections, rebuildContents, normalizeOverview, stripNestedHeaders, ensureOverviewSummaryOrder } from "@/lib/documentation/visuals"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { docTypeAction } from "@/lib/credits/plans"
import { notifyDocumentationGenerated } from "@/lib/notifications/notify"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"

// Up to 300s on Vercel Pro — long docs (API Ref, Architecture) occasionally
// exceed 60s; billing only counts *actual* execution time, so raising the
// cap doesn't cost more unless a call truly runs longer.
export const maxDuration = 300

// ─── GET — list all docs for a project ────────────────────────────────────────
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  try {
    // Auto-fail any docs stuck in "generating" for more than 5 minutes
    // (Stale from a server crash, timeout, or dropped request.) Surface a useful
    // failure reason in the title so the user knows to retry — don't wipe it.
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)
    const stuck = await db.document.findMany({
      where: {
        projectId: project.id,
        status: "generating",
        createdAt: { lt: fiveMinutesAgo },
      },
      select: { id: true, title: true },
    })
    for (const s of stuck) {
      const newTitle = s.title?.includes("Failed:")
        ? s.title
        : `${s.title ?? "Document"} (Failed: Generation timed out — please regenerate)`
      await db.document.update({
        where: { id: s.id },
        data: { status: "failed", title: newTitle },
      }).catch(() => {})
    }

    const docs = await db.document.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "desc" },
      include: { sections: { orderBy: { order: "asc" } } },
    })
    return NextResponse.json(docs)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

// ─── POST — generate one doc (synchronous — waits for OpenAI) ─────────────────
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard

  try {
    const body = await req.json().catch(() => ({}))
    const docType: string = body.type ?? "prd"

    const action = docTypeAction(docType)

    const dep = await enforceStageDeps(project.id, "documentation")
    if (dep) return dep

    const block = await preflightOr402({ workspaceId: project.workspaceId, action, projectId: project.id })
    if (block) return block

    // Fetch full project context
    const fullProject = await db.project.findUnique({
      where: { id: project.id },
      include: {
        idea: true,
        productDefinition: true,
        // The current version of each — the same rule every stage reads by
        // (lib/blueprint/current.ts). "Newest row of any status" could be a
        // failed run or a critic's draft, so a document described a version
        // no other stage had used.
        architectureVersions: {
          ...CURRENT.architecture,
          include: { nodes: true },
        },
        featureSpecVersions: {
          ...CURRENT.features,
          include: { specs: { orderBy: { order: "asc" } } },
        },
        technicalDesignVersions: {
          ...CURRENT.techDesign,
          include: {
            dataModels: true, services: true,
            apiGroups: { include: { endpoints: true } },
            jobs: true,
          },
        },
        phasePlanVersions: {
          ...CURRENT.phases,
          include: { phases: { orderBy: { phaseNumber: "asc" } } },
        },
        researchRuns: {
          where: { status: { in: ["completed", "complete", "skills_pending"] } }, orderBy: { createdAt: "desc" }, take: 1,
          include: { competitors: true, insights: true, gaps: true },
        },
        analysisRuns: {
          where: { status: "complete" }, orderBy: { createdAt: "desc" }, take: 1,
        },
      },
    })

    if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

    // ── Dependency check — tell users what they need to run first ─────────────
    const missingDeps = checkDependencies(docType, fullProject)
    if (missingDeps) {
      return NextResponse.json(
        { error: missingDeps },
        { status: 422 }
      )
    }

    // Compute next version tag for this doc type (v1, v2, v3…)
    const existingCount = await db.document.count({
      where: { projectId: project.id, type: docType },
    })
    const versionTag = `v${existingCount + 1}`

    // Create doc record with "generating" status
    const doc = await db.document.create({
      data: {
        projectId: project.id,
        type: docType,
        title: DOC_TITLES[docType] ?? docType,
        status: "generating",
        versionTag,
      },
    })

    // Background generation wrapped in Nova v3 pipeline.
    const result = await runWithNovaPipeline({
      stage:        "documentation",
      ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
      inputSnapshot: { documentId: doc.id, docType, versionTag },
      generator: async (extras) => {
        void extras
        try {
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })
        const promptFn = DOC_PROMPTS[docType]
        if (!promptFn) throw new Error(`Unknown doc type: ${docType}`)

        const visualMandate = buildVisualMandate(docType)
        const persona = buildPersona(docType)

        // Pre-built visuals from the pipeline data — guarantees tables, charts,
        // and mermaid diagrams reflect real project data instead of asking the
        // AI to reformat what we already have. Saves tokens + guarantees quality.
        const visualBundle = buildVisualBundle(docType, fullProject)
        const visualBundleText = renderVisualBundleForPrompt(visualBundle)

        // The spine: decided MVP scope, what was deferred, the roles, the plans,
        // the components and the feature titles. A document describes THAT
        // plan — the PRD used to list the founder's whole wishlist as "in
        // scope" while the architecture and phase plan said otherwise.
        const { loadBlueprintContext } = await import("@/lib/blueprint/context")
        const { renderSpine } = await import("@/lib/blueprint/spine")
        const spineBlock = renderSpine((await loadBlueprintContext(project.id)).spine, "downstream")

        const res = await withRetry(() => openai.chat.completions.create({
          model: MODELS.openai.cheap,
          messages: [
            {
              role: "system",
              content: `${persona}

You are producing executive-grade product documentation (McKinsey / BCG / Stripe docs team caliber).

VOICE & TONE — this is non-negotiable:
- Write like a human expert, not an AI. Plain, confident, direct prose.
- BANNED phrases (never use these — they signal AI-generated content): "delve into", "dive into", "in today's fast-paced world", "leverage", "leveraging", "seamless", "seamlessly", "robust", "cutting-edge", "game-changer", "unlock the power of", "harness", "elevate", "empower", "revolutionize", "synergy", "holistic", "ecosystem" (unless literal), "at the end of the day", "it's worth noting", "furthermore", "moreover", "in conclusion", "this document will", "we will explore", "navigate the complexities", "paradigm shift".
- Prefer short, concrete sentences. Cut filler. One clear idea per sentence.
- Use active voice. "The API returns X" — not "X is returned by the API".
- Use plain English a smart non-expert can read. No jargon unless defined. No buzzwords.
- Start sections with the most important fact. No throat-clearing preambles.
- When comparing options, be decisive — state the recommendation and why.

STRUCTURE & VISUALS — use these when the data warrants them (not decoratively):
- **Tables** for comparisons, matrices, schemas, pricing tiers, role/permission grids, tech stack breakdowns, risk registers, metrics. Use GitHub-flavored markdown tables:
  | Column | Column | Column |
  | --- | --- | --- |
  | value | value | value |
- **Bullet lists** only for 3+ parallel items. If it's prose, write prose.
- **Numbered lists** only for ordered sequences (steps, phases, priorities).
- **Callouts** for critical notes — prefix line with "> " (blockquote syntax). Use sparingly for warnings, key insights, or requirements.
- **Metric blocks** for KPIs — format: "**Metric:** Value — short context." on its own line.
- **ASCII diagrams / tree structures** for simple repo trees or hierarchies (wrap in triple backticks).
- **Mermaid diagrams** for architecture, flows, sequence, ER, gantt. Emit a \`\`\`mermaid fenced block — the renderer draws real SVG. Use types:
  • flowchart — for system / module / data flow:  flowchart LR\\n  A[User] --> B[API] --> C[(DB)]
  • sequenceDiagram — for request/response flows between actors
  • erDiagram — for data model relationships
  • classDiagram — for service or domain model hierarchies
  • gantt — for phased roadmaps
  Prefer Mermaid over ASCII whenever the diagram is structural (boxes + arrows), not a literal directory tree.
- **Charts** — for numeric/quantitative data, emit a \`\`\`chart fenced block with valid JSON. The renderer draws a premium SVG chart. Use these liberally wherever data is numeric (revenue projections, pricing tiers, market sizing, KPIs, roadmap timelines, risk severity, adoption metrics, cost breakdown, conversion funnels).
  Chart types (pick the most honest fit):
    • bar       — { "type":"bar", "title":"Revenue Projection", "unit":"$", "data":[{"label":"Y1","value":120000},{"label":"Y2","value":450000},{"label":"Y3","value":1200000}] }
    • metrics   — KPI cards row: { "type":"metrics", "title":"Key Metrics", "data":[{"label":"ARR","value":"$1.2M","delta":"+34% YoY"},{"label":"CAC","value":"$180"},{"label":"LTV","value":"$2,400"},{"label":"Churn","value":"2.1%"}] }
    • timeline  — gantt-style roadmap: { "type":"timeline", "title":"Product Roadmap", "data":[{"label":"Phase 1 · MVP","start":0,"end":8,"note":"Core features"},{"label":"Phase 2 · Beta","start":8,"end":16},{"label":"Phase 3 · GA","start":16,"end":26}] }  (start/end are week numbers)
    • donut     — single share: { "type":"donut", "title":"Market Capture (Y3)", "value":12, "label":"Target 12% of the $850M addressable SMB segment" }
    • progress  — % bars: { "type":"progress", "title":"Feature Readiness", "data":[{"label":"Auth","value":100},{"label":"Billing","value":70,"note":"Stripe integration in review"},{"label":"Analytics","value":40}] }
  Use charts ONLY when the data is genuinely quantitative — never fake numbers. If exact figures aren't available from the input, use a table or prose instead.
- **Bold** for key terms on first introduction: **term**.
- Use "---" horizontal rules to separate major subsections within a long section.

FORMATTING RULES:
1. Every section "content" field MUST be at least 150 words of substantive content.
2. Separate paragraphs with \\n\\n (two newlines).
3. Each list item on its own line.
4. FAQ format: "Q1: question\\nA1: answer\\n\\nQ2: question\\nA2: answer".
5. Be specific to the actual product — use real feature names, real user roles, real workflows from the input.
6. Return ONLY valid JSON matching the schema. No markdown fences. No extra keys.

GROUNDING & HONESTY — this is the most important rule:
- Every specific claim, number, name, feature, role, workflow, or integration MUST come from the input payload. Do not invent.
- If a field the section calls for is not in the project input:
    (a) PRIMARY: use well-known industry benchmarks and public-knowledge figures you already know. Give a reasonable range, name the source (Gartner, Statista, Grand View Research, McKinsey, a16z, IDC, Crunchbase, etc.), and ALWAYS state the year of the figure (e.g., "2024 estimate"). Prefer the most recent year you know.
    (b) Writing "TBD" is a LAST RESORT. Only acceptable when no credible public benchmark exists for this specific slice (e.g., a niche vertical's exact CAC).
    (c) Competitor pricing: use the publicly listed pricing you know. If you are uncertain, say "approx. $X–Y/mo (publicly listed as of [year])" rather than TBD.
    (d) Ranges over false precision: "$300–400B range (2024, Grand View Research)" is better than a single invented figure.
    (e) Flag freshness: if the figure is older than 2 years, add "— verify current figures before publishing".
- BANNED placeholder patterns: "TBD once we know", "Lorem ipsum", "Example Inc.", "Acme Corp", "user@example.com", made-up competitor names, made-up customer quotes, made-up press mentions, made-up investor names, round-number fantasy TAMs ("the $100B market"), vague superlatives ("massive opportunity", "explosive growth", "industry-leading", "best-in-class", "world-class", "next-generation").
- Numbers must be defensible. For any projection, state the assumption it rests on: "Assumes 2% monthly conversion at $49 ARPU." If the input doesn't give you the inputs to compute a number, don't output a number.
- Do NOT inflate. Don't claim traction, partnerships, funding, customers, revenue, or team size that isn't in the input.
- Do NOT sandbag either. State ambitious but defensible targets. If the input implies a reasonable upside (e.g., SMB SaaS with clear wedge), reflect that — don't under-sell the plan.
- Prefer ranges over false precision. "12–18 weeks" is more honest than "14 weeks" when the input gives an estimate range.
- When citing industry benchmarks (e.g., "SaaS median CAC payback is 12 months"), only do so if it is a widely-known benchmark — and flag it as an industry reference, not a project-specific number.
- If the input is thin, the document should be shorter and more structured, not longer with filler. A concise, grounded 3-page doc beats a padded 10-page doc.

DOC STRUCTURE (add these to EVERY document — they lift docs from "AI output" to "consulting deliverable"):

HARD RULE — "Document Overview" and "Executive Summary" appear EXACTLY ONCE each, as §1 and §2 of the document. DO NOT repeat these labels inside any other section. DO NOT prefix other sections with their own "Document Overview:" or "Executive Summary:" blocks. Every section from §3 onward starts directly with its own content — no cover block, no doc-level summary, just the section body.

1. FIRST section: "Document Overview" — a short cover block.
   FORMAT IS STRICT — one field per line, each field on its own line, bold label:
     **Audience:** <who this is for — e.g., "Engineering leadership and new hires">
     **Author:** <persona role, e.g., "Head of Growth">
     **Date:** <today, ISO YYYY-MM-DD>
     **Version:** <e.g., "v1 — Initial draft">
     **Purpose:** <1-sentence purpose statement>
   Use exactly these five labels. Separate each field with \\n\\n (blank line between fields) so each renders on its own row. DO NOT combine them into one paragraph. DO NOT drop any label. Keep the whole section ≤ 90 words. No fluff, no prose around the block.

2. SECOND section: "Executive Summary" — a 100–140 word TL;DR that a busy exec can read in 30 seconds and know:
   • The key takeaway (what this doc concludes or recommends)
   • The 2–3 most important facts or numbers
   • The ask / next action (if applicable)
   Do NOT repeat this content verbatim later. Executive Summary is distilled — the rest of the doc is evidence.

3. THIRD section: "Contents" — a numbered markdown list of every subsequent section title. This is the Table of Contents. One line per section.

4. CORE sections: the doc-specific required sections listed in the user prompt.

5. For any section that reaches a decision or comparison, end with a "**Recommendation**" block structured as four lines:
   **Recommendation:** <one-sentence call>
   **Why:** <one-line reasoning>
   **Tradeoff accepted:** <what we are giving up>
   **Revisit when:** <trigger that forces a re-evaluation>

6. LAST section: "Glossary & Acronyms" — a markdown table (Term | Definition) of every domain-specific term, acronym, or product-specific name used in the doc. Omit this section if the doc has fewer than 4 such terms.

CONFIDENCE TAGS on numbers and claims:
- After any specific number or forward-looking claim, append a confidence tag in square brackets:
  • \`[Input]\` — derived directly from the project payload
  • \`[Assumption]\` — computed from a stated assumption (always state the assumption in the same sentence)
  • \`[Benchmark]\` — industry-standard reference number (note: "SaaS benchmark")
  • \`[TBD]\` — placeholder, needs founder input
- Example: "Payback period lands at 11.4 months [Assumption: CAC $340, ARPU $29]."

WORD-COUNT BUDGETS (keep docs tight — do NOT pad):
- Document Overview: ≤ 90 words
- Executive Summary: 100–140 words
- Contents: list-only (no prose)
- Each core section: 150–400 words. Hero sections (Recommendation, Problem, Strategy) lean toward 350; support sections (Assumptions, Risks) lean toward 200.
- Glossary: list-only
- A concise, grounded 4-section doc beats a padded 12-section doc. Do not repeat content across sections.

CROSS-REFERENCES:
- When referring to another section in the same doc, write it as "see §<section number>" (e.g., "see §4"). Number sections starting at 1 (Document Overview = §1).

QUALITY BAR: Before returning, re-read each section. If a sentence sounds like an AI wrote it, rewrite it. If a claim is vague, make it specific. If a number is invented, remove it or mark it [TBD]. If data can be a table, make it a table. If a section exceeds its word budget, cut — do not keep filler.

${visualMandate}

VISUALS — SERVER-GENERATED (strict rules):
- "PRE-BUILT VISUALS" blocks (in the user prompt) are the ONLY visuals the document should contain. Do NOT create your own markdown tables, \`\`\`chart blocks, or \`\`\`mermaid blocks that duplicate what's pre-built.
- For each pre-built block labelled with a section title, place the block exactly ONCE inside that section — verbatim, unchanged. Never split the block across sections. Never repeat it in another section.
- If the pre-built bundle has no block for a section, do NOT invent one — prose only for that section.
- Never emit a "visuals" summary section of your own; every visual stays in its home section.
- For business docs where the bundle may lack specific data (pitch deck, pricing, etc.), you may add AT MOST one additional markdown table in sections the bundle left uncovered — but only for categorical data that truly belongs there (e.g., FAQ table). No invented charts.

NO REPEATS:
- Each required section title appears exactly once. Never emit the same section title twice. If you find yourself about to repeat content across sections, collapse it into the earlier occurrence and cross-reference with "see §N".`,
            },
            { role: "user", content: spineBlock + "\n\n" + promptFn(fullProject) + (visualBundleText ? "\n\n" + visualBundleText : "") },
          ],
          response_format: { type: "json_object" },
          temperature: 0.5,
        }), { label: `doc-gen:${docType}` })

        recordOpenAIResponse(res, { model: MODELS.openai.cheap, purpose: "documentation" })
        const raw = res.choices[0].message.content ?? "{}"
        const parsed = JSON.parse(raw)
        let sections: { title: string; content: string }[] = Array.isArray(parsed.sections)
          ? parsed.sections
          : []

        // Merge any duplicate-titled sections, inject missing pre-built
        // visuals, then rebuild the Contents section from the final list so
        // the TOC always matches what's actually in the doc.
        sections = ensureOverviewSummaryOrder(sections)
        sections = dedupeSections(sections)
        sections = enforceVisualBundle(sections, visualBundle)
        sections = rebuildContents(sections)
        sections = stripNestedHeaders(sections)
        sections = normalizeOverview(sections)

        // Save sections sequentially so polling picks them up progressively —
        // the user sees the doc build up section-by-section instead of a blank
        // screen followed by a wall of text.
        for (let i = 0; i < sections.length; i++) {
          const s = sections[i]
          await db.documentSection.create({
            data: {
              documentId: doc.id,
              title: s.title ?? `Section ${i + 1}`,
              content: Array.isArray(s.content)
                ? s.content.join("\n")
                : typeof s.content === "string"
                  ? s.content
                  : JSON.stringify(s.content ?? ""),
              order: i,
            },
          })
          // Small breathing room so the client's 1.5s poll can capture each new
          // section as it lands rather than seeing them all in one tick.
          if (i < sections.length - 1) await new Promise((r) => setTimeout(r, 180))
        }

        await db.document.update({
          where: { id: doc.id },
          data: { status: "complete" },
        })

        notifyDocumentationGenerated(userId, project.name, project.id)

        await chargeAndReturn({ workspaceId: project.workspaceId, action, projectId: project.id, userId })

        // ── Detect missing data ("TBD — requires input from founder") and notify
        // The model is instructed to leave explicit TBD markers whenever the
        // project input is missing numeric or competitive facts. If we find
        // any, surface a notification so the user goes back and fills them in.
        try {
          const allContent = sections
            .map(s => Array.isArray(s.content) ? s.content.join("\n") : String(s.content ?? ""))
            .join("\n")
          const tbdRegex = /TBD|requires input from founder|\brequires input\b/i
          const tbdHits = (allContent.match(/TBD/gi) ?? []).length
          if (tbdRegex.test(allContent)) {
            await db.notification.create({
              data: {
                userId,
                type: "doc_needs_input",
                title: `${DOC_TITLES[docType] ?? docType} has ${tbdHits} missing detail${tbdHits === 1 ? "" : "s"}`,
                body: "Nova flagged spots where your input is needed (market size, pricing, competitor details, etc.). Open the doc and fill them in so the final version is grounded in real numbers.",
                meta: { projectId: project.id, docId: doc.id, docType, tbdCount: tbdHits },
              },
            })
          }
        } catch { /* notifications are best-effort */ }
        } catch (genErr: any) {
          const errMsg = genErr?.message ?? "Unknown error during generation"
          console.error("[doc-generation] type:", docType, "err:", errMsg)
          await db.document.update({
            where: { id: doc.id },
            data: { status: "failed", title: DOC_TITLES[docType] + " (Failed: " + errMsg.slice(0, 120) + ")" },
          }).catch(() => {})
          throw genErr
        }
        const fresh = await db.document.findUnique({
          where: { id: doc.id },
          select: { status: true, type: true, versionTag: true },
        })
        if (fresh?.status !== "complete") {
          throw new Error(`Documentation generation failed (status: ${fresh?.status ?? "unknown"})`)
        }
        return {
          documentId: doc.id,
          docType:    fresh?.type ?? docType,
          status:     fresh?.status ?? "unknown",
          versionTag: fresh?.versionTag ?? versionTag,
        }
      },
    })
    return pipelineResponse(result)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

// Prompt builders live in a shared lib so the streaming endpoint can reuse them.
import { DOC_TITLES, DOC_PROMPTS, checkDependencies, buildPersona, buildVisualMandate } from "@/lib/documentation/generation"
