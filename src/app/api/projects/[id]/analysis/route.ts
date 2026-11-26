import { NextRequest, NextResponse } from "next/server"
import { MODELS } from "@/lib/ai/models"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { hasGroundingStage, groundingHiddenReason } from "@/lib/projects/origin"
import { loadProjectAttachments, prepareAttachments } from "@/lib/ai/attachments"
import { understandingSchema, formatUnderstandingForPrompt } from "@/lib/idea-validation/understanding"
import { notifyAnalysisComplete } from "@/lib/notifications/notify"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"

// Same problem research had: a 12k-token structured generation whose provider
// call defaulted to a 300s timeout, inside a route allowed 120s. The request
// died first and the run looked like a mystery timeout.
//
// Generous on purpose. Research, the comparable route, has completed runs at
// 105-223s, and there is no timing history for this one to size against.
// Allowing more time costs nothing when a run is quick; allowing too little
// costs the founder a failed run and the credits behind it.
export const maxDuration = 600

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  try {
    // Auto-fix stuck runs older than 5 minutes
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000)
    await db.analysisRun.updateMany({
      where: { projectId: project.id, status: "running", createdAt: { lt: fiveMinAgo } },
      data: { status: "failed", errorMessage: "Timed out", completedAt: new Date() },
    }).catch(() => {})

    const runs = await db.analysisRun.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "desc" },
    })
    return NextResponse.json(runs)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const dep = await enforceStageDeps(project.id, "analysis")
  if (dep) return dep

  // Research and Analysis exist to ground a project that skipped validation.
  // A project promoted from a completed validation already holds these answers
  // in its report, in more depth, and has been charged for them once — so this
  // refuses BEFORE preflight, and the founder is never billed for a second,
  // thinner copy. The tab is hidden for those projects; this is the same rule
  // enforced where it actually costs money.
  const originRow = await db.project.findUnique({
    where: { id: project.id },
    select: { origin: true },
  })
  if (!hasGroundingStage(originRow?.origin)) {
    return NextResponse.json(
      {
        error: groundingHiddenReason(originRow?.origin),
        code: "grounding_not_applicable",
        validationUrl: `/app/projects/${project.id}/validation`,
      },
      { status: 409 },
    )
  }

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "analysis", projectId: project.id })
  if (block) return block

  try {
    const fullProject = await db.project.findUnique({
      where: { id: project.id },
      include: {
        idea: true,
        researchRuns: {
          where: { status: { in: ["complete", "completed"] } },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { clusters: true, competitors: true, gaps: true, insights: true },
        },
      },
    })
    if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const run = await db.analysisRun.create({
      data: { projectId: project.id, status: "running", startedAt: new Date() },
    })

    const result = await runWithNovaPipeline({
      stage:        "analysis",
      ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
      inputSnapshot: { analysisRunId: run.id },
      generator: async (extras) => {
        void extras
        await generateAnalysis(run.id, fullProject, userId)
        const fresh = await db.analysisRun.findUnique({
          where: { id: run.id }, select: { status: true },
        })
        return { analysisRunId: run.id, status: fresh?.status ?? "unknown" }
      },
    })
    return pipelineResponse(result)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

async function generateAnalysis(runId: string, project: any, userId: string) {
  try {
    const idea = project.idea
    const research = project.researchRuns?.[0]
    const deep = research?.deepResearchJson ?? {}
    const today = new Date().toISOString().split("T")[0]

    // Ground analysis in what validation ALREADY found (personas, PMF, WTP,
    // real competitors, verdict) so it sharpens/uses that data instead of
    // re-deriving it from scratch and possibly contradicting the report.
    const { getValidationPromptBlock } = await import("@/lib/project-validation/validation-block")
    const validationBlock = await getValidationPromptBlock(project.id)

    // Build rich context from project + research
    const context = [
      validationBlock ? `VALIDATION FINDINGS (ground your analysis in these — do not re-derive or contradict):\n${validationBlock}\n` : "",
      `Product: ${project.name}`,
      idea?.oneLineSummary ? `Summary: ${idea.oneLineSummary}` : "",
      idea?.problemStatement ? `Problem: ${idea.problemStatement}` : "",
      idea?.targetAudience ? `Audience: ${idea.targetAudience}` : "",
      idea?.businessModel ? `Business Model: ${idea.businessModel}` : "",
      idea?.founderRules ? `Founder Rules: ${idea.founderRules}` : "",
      idea?.geoMarket ? `Market: ${idea.geoMarket}` : "",
      idea?.constraints ? `Constraints: ${idea.constraints}` : "",
      idea?.productGoal ? `Goal: ${idea.productGoal}` : "",
      idea?.keyFeatures ? `Core Features: ${(idea.keyFeatures as string[]).join(", ")}` : "",
    ].filter(Boolean).join("\n")

    // Research findings to carry forward
    const researchContext = research ? [
      `\nRESEARCH FINDINGS (from latest run — carry these forward, do not genericize):`,
      research.competitors?.length ? `Competitors: ${research.competitors.map((c: any) => {
        const desc = c.description ?? ""
        const cat = desc.includes("__cat__") ? desc.match(/__cat__([^_]+)/)?.[1] ?? "unknown" : "unknown"
        return `${c.name} (${cat})`
      }).join(", ")}` : "",
      research.clusters?.length ? `Key Pains: ${research.clusters.map((c: any) => `${c.theme} [${c.severity}]`).join(", ")}` : "",
      research.gaps?.length ? `Market Gaps: ${research.gaps.map((g: any) => g.feature).join(", ")}` : "",
      research.insights?.length ? `Key Insights: ${research.insights.slice(0, 5).map((i: any) => i.insight).join("; ")}` : "",
      deep.researchSummary?.recommendedWedge ? `Recommended Wedge: ${deep.researchSummary.recommendedWedge}` : "",
      deep.researchSummary?.strongestOpportunity ? `Strongest Opportunity: ${deep.researchSummary.strongestOpportunity}` : "",
      deep.competitorPatterns?.length ? `Market Patterns: ${deep.competitorPatterns.join("; ")}` : "",
    ].filter(Boolean).join("\n") : ""

    const systemPrompt = `You are a senior product strategist. You produce honest, project-specific business analysis for software founders. Today is ${today}.

CRITICAL RULES — read every one:

ANTI-GENERIC:
- Every section must be specific to THIS product. If a bullet could apply to any SaaS startup, rewrite it.
- Do not fill framework boxes for the sake of completeness. If a section adds no project-specific insight, compress it.
- Use research findings directly. Do not re-genericize insights that were already specific.

ANTI-FAKE-PRECISION:
- Do NOT output exact market sizes (e.g. "$2.4B") unless you can explain the basis. Use ranges or directional estimates.
- Do NOT output exact CAGR unless sourced. Use "growing", "stable", "declining" with confidence level.
- Numeric scores MUST be backed by reasoning. A score of 72 without reasoning is worse than "Moderate — because X".
- If precision is not defensible, do not fake it.

EXPANSION DISCIPLINE:
- Do NOT recommend expanding into a "suite" or "platform" unless the wedge has proven retention.
- If founder rules say "keep it narrow" or "MVP lean", respect that strictly.
- Adjacent features should be labeled "validate-next" not "build-now".
- The system should protect the founder's focus, not broaden it prematurely.

MOAT HONESTY:
- Separate: current strengths, near-term differentiators, future moat candidates.
- Do not label future hopes as current moats.
- Early-stage products rarely have moats — say so honestly.

SCORING GUIDELINES:
- overallScore: provide BOTH a numeric 0-100 score AND a qualitative label. The number enables visualization, the label provides nuance.
- PMF dimensions: provide BOTH a numeric 0-100 score AND a level (Strong/Moderate/Weak). Justify each.
- Porter's forces: provide BOTH a numeric 1-10 score AND a level (High/Medium/Low). Justify each.
- Risk matrix: provide BOTH numeric 1-10 scores for likelihood and impact AND High/Medium/Low labels.
- All numeric scores MUST have reasoning backing them.

TAM/SAM/SOM RULES:
- Label all estimates as "Directional estimate".
- Explain what TAM includes, what SAM excludes, what SOM assumes.
- Use ranges if exact numbers aren't defensible.
- Do NOT inflate by merging adjacent categories.

RESEARCH BRIDGE:
- If research identified a specific wedge, carry it through the analysis. Do not contradict it.
- If research found specific buyer types (e.g. agencies vs solo reps), reflect that in GTM.
- If research identified substitutes (ChatGPT, manual review), reflect them in competitive positioning.

Return structured JSON only. No markdown outside JSON.`

    const userPrompt = `Analyze this product and return JSON with this EXACT structure:

{
  "executiveSummary": "2-3 sentences, project-specific",
  "overallScore": 65,
  "overallLabel": "nuanced label like Promising but vulnerable",
  "analysisConfidence": "high|medium|limited",

  "swot": {
    "strengths": ["project-specific strength 1", "strength 2", "...4-6 items"],
    "weaknesses": ["honest weakness 1", "weakness 2", "...4-6 items"],
    "opportunities": ["tied to research findings", "...4-6 items"],
    "threats": ["including substitutes", "...4-6 items"]
  },

  "tam": {
    "estimateType": "directional",
    "tam": "$1-3B or description",
    "tamBasis": "what this includes",
    "sam": "range or description",
    "samBasis": "what this excludes from TAM",
    "som": "realistic capture estimate",
    "somBasis": "assumptions",
    "growthSignal": "Growing — expanding AI sales tooling spend",
    "marketMaturity": "Early Growth|Growth|Mature|Declining",
    "confidence": "high|medium|limited"
  },

  "portersFiveForces": {
    "competitiveRivalry": { "score": 7, "level": "High|Medium|Low", "reasoning": "project-specific reasoning" },
    "threatOfNewEntrants": { "score": 6, "level": "High|Medium|Low", "reasoning": "..." },
    "bargainingPowerBuyers": { "score": 5, "level": "High|Medium|Low", "reasoning": "..." },
    "bargainingPowerSuppliers": { "score": 4, "level": "High|Medium|Low", "reasoning": "..." },
    "threatOfSubstitutes": { "score": 8, "level": "High|Medium|Low", "reasoning": "..." }
  },

  "businessModelCanvas": {
    "valuePropositions": ["sharp, tied to specific workflow", "...3-5 items"],
    "customerSegments": ["specific segments from research", "...3-5 items"],
    "channels": ["prioritized acquisition channels", "...3-5 items"],
    "customerRelationships": ["how you engage/retain", "...2-4 items"],
    "revenueStreams": ["monetization approaches", "...2-4 items"],
    "keyResources": ["critical resources needed", "...3-5 items"],
    "keyActivities": ["core activities", "...3-5 items"],
    "keyPartnerships": ["essential partnerships", "...2-4 items"],
    "costStructure": ["major cost drivers", "...3-5 items"]
  },

  "competitivePositioning": {
    "positionStatement": "use the research wedge, not a broader label",
    "currentStrengths": ["what exists now", "...3-5 items"],
    "nearTermDifferentiators": ["achievable in 3-6 months", "...3-5 items"],
    "futureMoatCandidates": ["label honestly as potential", "...2-4 items"],
    "vulnerabilities": ["honest about what is missing", "...3-5 items"]
  },

  "riskMatrix": [
    {
      "risk": "specific risk description",
      "category": "Market|Tech|Execution|Financial",
      "likelihood": 7,
      "impact": 8,
      "likelihoodLabel": "High|Medium|Low",
      "impactLabel": "High|Medium|Low",
      "reasoning": "why this likelihood and impact",
      "mitigation": "actionable mitigation strategy"
    }
  ],

  "pmfScore": {
    "score": 62,
    "label": "Promising — strong pain, moderate defensibility",
    "confidence": "high|medium|limited",
    "mainStrength": "the single biggest PMF advantage",
    "mainBlocker": "the single biggest PMF blocker",
    "dimensions": [
      {
        "dimension": "Problem Clarity",
        "score": 78,
        "level": "Strong|Moderate|Weak",
        "confidence": "high|medium|limited",
        "reasoning": "why this score — not just a label"
      }
    ]
  },

  "strategicRecommendations": [
    {
      "phase": "build-now|validate-next|expand-later|avoid",
      "priority": "Critical|High|Medium|Low",
      "recommendation": "specific, actionable recommendation",
      "rationale": "why this matters",
      "timeframe": "Week 1-2 or Month 1 or Quarter 2"
    }
  ],

  "goToMarketStrategy": {
    "launchApproach": "specific launch strategy",
    "targetSegment": "specific — from research buyer findings",
    "acquisitionChannels": ["prioritized channels", "...3-6 items"],
    "pricingStrategy": "specific pricing recommendation",
    "keyMetrics": ["metrics to track", "...4-6 items"],
    "expansionDiscipline": "when to expand scope — not before what milestone"
  }
}

IMPORTANT RULES:
- overallScore MUST be a number 0-100, NOT a string.
- All "score" fields in portersFiveForces MUST be numbers 1-10, NOT strings.
- All "likelihood" and "impact" in riskMatrix MUST be numbers 1-10, NOT strings.
- All "score" fields in pmfScore and dimensions MUST be numbers 0-100, NOT strings.
- Return 5-8 risks in riskMatrix, sorted by severity.
- Return exactly 6 PMF dimensions: Problem Clarity, Solution Fit, Market Size, Willingness to Pay, Competitive Advantage, Execution Readiness.
- Return 5-8 strategic recommendations spanning all phases.
- Carry research findings forward — do not re-genericize.
- If founder rules exist, respect them in recommendations.
- Do not recommend suite expansion unless wedge is proven.
- Be honest about moats and defensibility.

${context}
${researchContext}

Analysis date: ${today}`

    // This step runs on OpenAI, which takes no PDF content block, so only the
    // text-like attachments reach it — the rest are named in the preamble so
    // the model knows material exists that it has not been shown. Research,
    // which runs on Anthropic, reads those in full and its output is part of
    // this prompt already.
    const attachedFiles = await loadProjectAttachments({
      projectId:   project.id,
      workspaceId: project.workspaceId,
    })
    const { promptText: attachmentText } = await prepareAttachments(attachedFiles)

    // The reading the founder confirmed, if they did. It leads the prompt and
    // wins over the idea form wherever the two disagree — it has been checked
    // by the one person who knows the answer. An UNCONFIRMED reading is
    // ignored: that is the model agreeing with itself.
    const confirmedRow = await db.project.findUnique({
      where:  { id: project.id },
      select: { understanding: true, understandingConfirmedAt: true },
    }).catch(() => null)
    let confirmedBlock = ""
    if (confirmedRow?.understandingConfirmedAt && confirmedRow.understanding) {
      const u = understandingSchema.safeParse(confirmedRow.understanding)
      if (u.success) confirmedBlock = formatUnderstandingForPrompt(u.data) + "\n\n"
    }

    const result = await generate({
      provider: "openai",
      // Without these the spend lands as "unattributed" — which is how the
      // per-workspace cost view ended up a single "(no workspace)" row
      // holding 206 of 207 calls.
      purpose:         "project.analysis",
      meta:            { workspaceId: project.workspaceId, userId, projectId: project.id },
      model: MODELS.openai.chat,
      systemPrompt,
      userPrompt: `${confirmedBlock}${attachmentText ? `${userPrompt}\n\n${attachmentText}` : userPrompt}`,
      maxTokens: 12000,
      temperature: 0.3,
      // The whole AI call including failover — generate() shares this across
      // providers rather than giving each a fresh budget.
      timeoutMs: 360_000,
    })

    const analysis = await safeParseJSON<any>(result.content, "openai")

    await db.analysisRun.update({
      where: { id: runId },
      data: {
        status: "complete",
        completedAt: new Date(),
        providerId: JSON.stringify(analysis),
      },
    })

    await db.buildEvent.create({
      data: {
        projectId: project.id,
        type: "analysis_completed",
        status: "success",
        meta: { runId },
      },
    })

    notifyAnalysisComplete(userId, project.name, project.id)

    await chargeAndReturn({
      workspaceId: project.workspaceId,
      action: "analysis",
      projectId: project.id,
      userId,
    })
  } catch (err: any) {
    console.error("[analysis] generation error:", err)
    await db.analysisRun.update({
      where: { id: runId },
      data: { status: "failed", errorMessage: err.message },
    })
  }
}
