/**
 * Research Quality Control — LLM Critic
 *
 * Layer 3 of the research pipeline.
 * Uses a fast, cheap model to judge quality of generated research.
 * Returns a quality assessment + specific revision instructions.
 *
 * Only runs when the deterministic validator passes but quality score
 * is below threshold, OR when there are structural concerns.
 */

import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"

export interface CriticResult {
  overallScore: number
  passed: boolean
  issues: { section: string; severity: "high" | "medium" | "low"; issue: string; fix: string }[]
  summary: string
}

/**
 * Run LLM critic on generated research.
 * Uses a fast model with low tokens to keep cost minimal.
 */
export async function criticizeResearch(
  researchJson: any,
  projectContext: string
): Promise<CriticResult> {
  // Build a compressed version of the research for the critic
  const compressed = {
    summary: researchJson.researchSummary ?? null,
    competitorCount: researchJson.competitors?.length ?? 0,
    competitorCategories: (researchJson.competitors ?? []).map((c: any) => ({
      name: c.name,
      category: c.category,
      score: c.opportunityScore,
    })),
    problemCount: researchJson.problemClusters?.length ?? 0,
    topProblems: (researchJson.problemClusters ?? []).slice(0, 3).map((p: any) => p.theme),
    gapCount: researchJson.marketGaps?.length ?? 0,
    insightCount: researchJson.strategicInsights?.length ?? 0,
    featureCount: researchJson.suggestedFeatures?.length ?? 0,
    hasDirection: !!researchJson.productDirection,
    hasTakeaway: !!researchJson.finalTakeaway,
  }

  const result = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    temperature: 0.2,
    maxTokens: 1500,
    systemPrompt: `You are a research quality auditor. Score research quality 0-100 and identify issues. Be strict but fair. Return JSON only.`,
    userPrompt: `Score this product research output. Check:
1. Are competitor categories correct? (direct = same user + workflow + promise, substitute = general tools like ChatGPT, manual = spreadsheets/manual review)
2. Are weaknesses evidence-based or overstated?
3. Are findings, patterns, insights, and recommendations properly separated?
4. Is the output specific to the product or generic?
5. Are features properly phased?

Product context: ${projectContext.slice(0, 500)}

Research summary: ${JSON.stringify(compressed)}

Return JSON:
{
  "overallScore": number (0-100),
  "issues": [{ "section": "string", "severity": "high|medium|low", "issue": "string", "fix": "string" }],
  "summary": "string (1-2 sentence quality assessment)"
}`,
  })

  try {
    const parsed = await safeParseJSON<CriticResult>(result.content, "openai")
    return {
      overallScore: parsed.overallScore ?? 70,
      passed: (parsed.overallScore ?? 70) >= 60,
      issues: parsed.issues ?? [],
      summary: parsed.summary ?? "Quality assessment completed.",
    }
  } catch {
    // If critic fails, don't block — pass through with default score
    return {
      overallScore: 70,
      passed: true,
      issues: [],
      summary: "Critic unavailable — default pass.",
    }
  }
}
