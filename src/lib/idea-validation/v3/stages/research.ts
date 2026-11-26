/**
 * Stage 2: RESEARCH
 * ───────────────────────────────────────────────────────────────────────────
 * Given a section's plan, gather real evidence the draft stage can quote.
 *
 * Day 1 implementation: a single Sonnet call with web_search enabled, asked
 * to return an EvidencePack JSON. Cheap, works for proof-of-concept.
 *
 * Day 3+ will extend this with:
 *   - Pre-computed deterministic data per section (legal/tech/brand catalogs)
 *   - Parallel HN + Reddit + USPTO calls based on plan.evidenceNeeded
 *   - Cross-section evidence reuse (don't refetch what an earlier section
 *     already pulled)
 *
 * Skipping this stage is allowed — sections that don't need fresh data
 * (synthesis-only) get an empty EvidencePack and rely on upstream context.
 */

import { targetMarketBlock } from "../../market"
import { callLLM, MODELS } from "../llm"
import { shouldDisableWebSearch } from "../../section-config"
import { getPrecompute } from "../precompute/registry"
import type {
  EvidenceItem,
  EvidencePack,
  PlanInput,
  SectionPlan,
  StageMetrics,
} from "../types"
import type { IntakeAnswers, UpgradeIntakeAnswers } from "../../types"

interface ResearchInput {
  section: PlanInput["section"]
  plan: SectionPlan
  rawIdea: string
  tier: PlanInput["tier"]
  /** Passed through so the precompute layer can read intake.geography etc. */
  intake?: IntakeAnswers
  upgradeIntake?: UpgradeIntakeAnswers
}

const RESEARCH_SYSTEM_PROMPT = `You are an evidence researcher for a SaaS validation report. Your job is to find REAL data the next stage will quote.

You will be given:
- The founder idea
- The section being researched
- 3-6 research questions
- Concrete evidence needed

Use web_search to find specific, verifiable sources. Then return ONLY a JSON object in this shape:

{
  "items": [
    {
      "source": "https://full.url/path or RDAP:domain.in or HN:storyId",
      "sourceType": "web" | "hn" | "reddit" | "uspto" | "rdap" | "github" | "internal",
      "quote": "verbatim snippet from the source, max 500 chars",
      "relevance": "1-2 sentences in plain English on why this evidence matters for the founder",
      "confidence": "high" | "medium" | "low",
      "fetchedAt": "${new Date().toISOString()}"
    },
    ... up to 12 items
  ],
  "unansweredQuestions": [questions you could NOT find evidence for],
  "toolErrors": []
}

RULES:
- Return ONLY the JSON. No prose, no markdown fences.
- Every item MUST have a real source URL or named source — no fabrication.
- Quotes must be EXACT excerpts (or close paraphrases marked as such).
- relevance must use plain English: short sentences, common words, real numbers, friendly direct tone.
- If you cannot find evidence for a research question, add it to unansweredQuestions — being honest about gaps is more valuable than making things up.
- Prefer sources from the founder's TARGET MARKET (companies, regulations, pricing, salaries). Never fill a gap with another country's figures without saying so.
`

function parseEvidenceJson(raw: string): EvidencePack | null {
  let text = raw.trim()
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "").trim()
  }
  const first = text.indexOf("{")
  const last = text.lastIndexOf("}")
  if (first >= 0 && last > first) text = text.slice(first, last + 1)

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    const itemsArr = Array.isArray(parsed.items) ? parsed.items : []
    const items: EvidenceItem[] = []
    for (const raw of itemsArr) {
      if (typeof raw !== "object" || raw === null) continue
      const item = raw as Record<string, unknown>
      if (typeof item.source !== "string" || typeof item.quote !== "string") continue
      items.push({
        source: item.source.slice(0, 500),
        sourceType: (typeof item.sourceType === "string" && [
          "web", "hn", "reddit", "uspto", "rdap", "github", "internal",
        ].includes(item.sourceType))
          ? item.sourceType as EvidenceItem["sourceType"]
          : "web",
        quote: item.quote.slice(0, 500),
        relevance: typeof item.relevance === "string" ? item.relevance.slice(0, 400) : "",
        confidence: (item.confidence === "high" || item.confidence === "medium" || item.confidence === "low")
          ? item.confidence
          : "medium",
        fetchedAt: typeof item.fetchedAt === "string" ? item.fetchedAt : new Date().toISOString(),
      })
    }
    const unanswered = Array.isArray(parsed.unansweredQuestions)
      ? parsed.unansweredQuestions.filter((q): q is string => typeof q === "string").slice(0, 8)
      : []
    return {
      items: items.slice(0, 15),
      unansweredQuestions: unanswered,
      toolErrors: [],
    }
  } catch {
    return null
  }
}

export async function runResearchStage(input: ResearchInput): Promise<{
  evidence: EvidencePack
  metrics: StageMetrics
}> {
  const t0 = Date.now()

  // ── Precompute pass — deterministic catalog lookups first ─────────────
  // Sections registered in PRECOMPUTE_REGISTRY get their curated catalog data
  // BEFORE the LLM web_search call. Results are PREPENDED to whatever Sonnet
  // finds, so the draft sees deterministic facts first and LLM-found data
  // second. Non-fatal — precompute failure does not block the section.
  const precomputeFn = getPrecompute(input.section.key)
  let precomputedItems: EvidenceItem[] = []
  let precomputedErrors: string[] = []
  let questionsAfterPrecompute = input.plan.researchQuestions.slice()
  if (precomputeFn) {
    try {
      const r = await precomputeFn({
        rawIdea: input.rawIdea,
        intake: input.intake ?? {},
        upgradeIntake: input.upgradeIntake,
        tier: input.tier,
      })
      precomputedItems = r.items
      precomputedErrors = r.errors
      // Replace research questions with what's STILL needed after precompute
      // — saves LLM tokens by not re-asking what we already answered.
      if (r.stillNeeded.length > 0) {
        questionsAfterPrecompute = r.stillNeeded
      } else if (precomputedItems.length > 0) {
        // Precompute fully answered the plan — only need a quick LLM pass
        // to verify or add idea-specific colour.
        questionsAfterPrecompute = [
          `Verify the deterministic data and add any idea-specific colour the founder needs.`,
        ]
      }
    } catch (e) {
      precomputedErrors.push(`Precompute error: ${(e as Error)?.message ?? "unknown"}`)
    }
  }

  // Synthesis-only sections skip the LLM research entirely. But if precompute
  // found anything, return THOSE items — synthesis sections like risk-register
  // benefit from catalog data even if they don't web_search.
  if (shouldDisableWebSearch(input.section.key)) {
    return {
      evidence: {
        items: precomputedItems,
        unansweredQuestions: questionsAfterPrecompute,
        toolErrors: precomputedErrors,
      },
      metrics: {
        stage: "research",
        durationMs: Date.now() - t0,
        ok: true,
      },
    }
  }

  // If precompute returned items, share them with the LLM so it doesn't
  // duplicate research already in the catalog.
  const alreadyKnownBlock = precomputedItems.length > 0
    ? [
      ``,
      `# Catalog data already gathered (do NOT duplicate — add only NEW info)`,
      ...precomputedItems.slice(0, 10).map((it, i) =>
        `[${i + 1}] ${it.source}\n  "${it.quote.slice(0, 200)}"`,
      ),
    ].join("\n")
    : ""

  const userPrompt = [
    targetMarketBlock(input.intake),
    ``,
    `# Founder idea`,
    input.rawIdea.slice(0, 1_500),
    ``,
    `# Section being researched`,
    `${input.section.key} — ${input.section.label}`,
    ``,
    `# Research questions (answer with real evidence)`,
    ...questionsAfterPrecompute.map((q, i) => `${i + 1}. ${q}`),
    ``,
    `# Evidence needed`,
    ...input.plan.evidenceNeeded.map((e) => `- ${e}`),
    alreadyKnownBlock,
    ``,
    `Search the web for real sources, then return the JSON.`,
  ].join("\n")

  try {
    const res = await callLLM({
      systemPrompt: RESEARCH_SYSTEM_PROMPT,
      userPrompt,
      model: MODELS.sonnet,
      maxTokens: 4_000,
      temperature: 0.3,
      webSearch: true,
      webSearchMaxUses: 5,
    })

    const llmEvidence = parseEvidenceJson(res.text) ?? {
      items: [],
      unansweredQuestions: questionsAfterPrecompute.slice(),
      toolErrors: ["Research stage returned unparseable JSON; proceeding with precomputed evidence only."],
    }

    // Merge: precomputed items FIRST (deterministic, high-confidence), then
    // LLM-found items. Cap total at 18 to keep the draft prompt manageable.
    const mergedItems = [...precomputedItems, ...llmEvidence.items].slice(0, 18)

    return {
      evidence: {
        items: mergedItems,
        unansweredQuestions: llmEvidence.unansweredQuestions,
        toolErrors: [...precomputedErrors, ...llmEvidence.toolErrors],
      },
      metrics: {
        stage: "research",
        durationMs: Date.now() - t0,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        modelUsed: res.modelUsed,
        ok: true,
      },
    }
  } catch (e) {
    // Non-fatal: research LLM failure does not block the section. Draft will
    // run with precompute evidence (if any) and rely on upstream context for
    // the rest.
    return {
      evidence: {
        items: precomputedItems,
        unansweredQuestions: questionsAfterPrecompute.slice(),
        toolErrors: [
          ...precomputedErrors,
          (e as Error)?.message ?? "Unknown research error",
        ],
      },
      metrics: {
        stage: "research",
        durationMs: Date.now() - t0,
        ok: precomputedItems.length > 0,
        errorMsg: (e as Error)?.message ?? "Unknown research error",
      },
    }
  }
}
