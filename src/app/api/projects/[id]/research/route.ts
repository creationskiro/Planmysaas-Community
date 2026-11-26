import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { hasGroundingStage, groundingHiddenReason } from "@/lib/projects/origin"
import { loadProjectAttachments, prepareAttachments } from "@/lib/ai/attachments"
import { understandingSchema, formatUnderstandingForPrompt } from "@/lib/idea-validation/understanding"
import { runResearchPipeline } from "@/lib/research/pipeline"
import { notifyResearchComplete } from "@/lib/notifications/notify"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"
import { scoreCompetitorStrength, assignPositionTaxonomy } from "@/lib/competitor-research/scoring"
import { expandCompetitorList } from "@/lib/competitor-research/expand"
import { getLatestExistingAppFacts, formatExistingAppForPrompt } from "@/lib/upgrade-mode/existing-app-facts"
import { formatInformalSourcesForPrompt } from "@/lib/informal-sources/format-for-prompt"

// Sized from what this route actually takes, not from a guess.
//
// The three research runs that ever completed took 105s, 210s and 223s, and
// every failure sat at 282-303s — against the old maxDuration of 90. The
// request was killed mid-generation, the run row stayed "running", and the
// stale-run reaper below stamped it "Timed out — generation took too long"
// five minutes later: a message about the symptom, from a different part of
// the system, long after the cause.
//
// 300 would still have been too tight. Those numbers were measured at
// maxTokens 8000; this route now asks for 16000, so a run gets slower, and a
// median of 210s leaves nothing for six web searches going long, competitor
// expansion, scoring and the writes that follow.
export const maxDuration = 600

// GET: list research runs for a project
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  // Auto-fix stuck runs — if "running" for more than 5 minutes, mark as failed
  // Ten minutes, not five. maxDuration is 300s, so a five-minute threshold
  // raced a generation that was still legitimately running and reported it as
  // a timeout the moment anyone refreshed the page.
  const fiveMinAgo = new Date(Date.now() - 10 * 60 * 1000)
  await db.researchRun.updateMany({
    where: {
      projectId: project.id,
      status: "running",
      createdAt: { lt: fiveMinAgo },
    },
    data: { status: "failed", errorMessage: "Timed out — generation took too long", completedAt: new Date() },
  }).catch(() => {})

  const runs = await db.researchRun.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { sourceItems: true, clusters: true, competitors: true, insights: true } },
    },
  })
  return NextResponse.json(runs)
}

// POST: run premium research — structured 8-section output
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const dep = await enforceStageDeps(project.id, "research")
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

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "research", projectId: project.id })
  if (block) return block

  const fullProject = await db.project.findUnique({
    where: { id: project.id },
    include: { idea: true },
  })
  if (!fullProject) return NextResponse.json({ error: "Project not found" }, { status: 404 })

  const idea = fullProject.idea
  const today = new Date().toISOString().split("T")[0]

  // ── Proprietary cache lookup ──────────────────────────────────────────
  // Pull known competitor data from our cache BEFORE Claude touches web
  // search. Every hit is a web_search call we skip (faster + cheaper +
  // more consistent answers on hot names like Notion/Linear/Slack).
  const { lookup: lookupCache, renderCacheBlock } = await import("@/lib/saas-cache")
  const competitorNames = (idea?.competitors ?? "")
    .split(/[,;\n]/)
    .map(s => s.trim())
    .filter(s => s.length > 0 && s.length < 80)
  const cachedProducts = competitorNames.length > 0 ? await lookupCache(competitorNames) : []
  const cacheBlock     = renderCacheBlock(cachedProducts)

  // Build rich context from all available project data
  const context = [
    `Product: ${fullProject.name}`,
    // Founder-notes ("CLAUDE.md for your project") always first so Claude
    // weights the founder's durable preferences over generic research norms.
    fullProject.founderNotes ? `FOUNDER NOTES (always respect these):\n${fullProject.founderNotes}` : "",
    idea?.oneLineSummary ? `Summary: ${idea.oneLineSummary}` : "",
    idea?.problemStatement ? `Problem: ${idea.problemStatement}` : "",
    idea?.targetAudience ? `Target Audience: ${idea.targetAudience}` : "",
    idea?.businessModel ? `Business Model: ${idea.businessModel}` : "",
    idea?.keyFeatures ? `Core Features: ${(idea.keyFeatures as string[]).join(", ")}` : "",
    idea?.founderRules ? `Founder Rules: ${idea.founderRules}` : "",
    idea?.geoMarket ? `Geographic Market: ${idea.geoMarket}` : "",
    idea?.productGoal ? `Product Goal: ${idea.productGoal}` : "",
    idea?.constraints ? `Constraints: ${idea.constraints}` : "",
    idea?.competitors ? `Known Competitors: ${idea.competitors}` : "",
    cacheBlock,   // empty string if no cache hits — filter() drops it
    // Upgrade-Mode existing-app facts — when present, the model knows
    // this is a v2 plan against a real codebase and adapts its
    // competitor research + recommendations accordingly. Greenfield
    // projects get an empty string here so prompt shape is unchanged.
    formatExistingAppForPrompt(await getLatestExistingAppFacts(project.id)),
    // Founder-pasted informal sources (Figma / Notion / Sheets / n8n /
    // interview notes / waitlist signal). Empty when the wizard captured
    // none — additive, never breaks greenfield prompt shape.
    formatInformalSourcesForPrompt((fullProject.informalSources as any[] | null) ?? null),
    `Research Date: ${today}`,
  ].filter(Boolean).join("\n")

  const run = await db.researchRun.create({
    data: { projectId: project.id, status: "running", depth: "standard", sources: ["web"], startedAt: new Date() },
  })

  // Background generation — wrapped in Nova v3 pipeline (lock + BYOK +
  // lessons + NovaTask + Sentinel + Critic). Same generator body as before.
  const result = await runWithNovaPipeline({
    stage:        "research",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { researchRunId: run.id },
    generator: async (extras) => {
      void extras
      try {
    const businessModel = idea?.businessModel ?? ""

    const systemPrompt = `You are a senior product research analyst. Your job is to produce accurate, evidence-aware, strategically useful market research for software founders. Today is ${today}.

ACCURACY RULES (most important):
- Prefer what is visibly true on a competitor's product page, pricing page, and docs today.
- Lower weight of stale blog posts, affiliate listicles, or old SEO comparisons.
- If evidence is incomplete, use softer language ("appears to", "likely", "based on available signals") instead of false certainty.
- Never invent missing features. Never claim a tool "lacks X" unless clearly supported.
- Distinguish between: has capability, supports capability, competes on capability, owns the workflow. A broad platform may include a feature without owning that workflow.

COMPETITOR CLASSIFICATION (strict — read every rule):
A competitor is ONLY "direct" if ALL THREE are true:
  1. Same target user (not just overlapping industry — the same role/buyer)
  2. Same workflow moment (not just the same general category — the exact same step in the user's workflow)
  3. Same core product promise (not just related features — the same primary value proposition)
If any of the three is weak or partial, classify as "adjacent" instead.

HARD RULES — violations are errors:
- ChatGPT, Claude, Gemini, or any general-purpose AI = ALWAYS "substitute", NEVER "direct" or "adjacent" (unless the product being researched IS a general AI assistant)
- Spreadsheets, manual review, Slack-based feedback, email chains = ALWAYS "manual-alternative", NEVER "direct"
- A platform that INCLUDES a related feature but is primarily built for a different job = "adjacent" at most
- A tool that generates content broadly but does not own the specific workflow = "substitute" or "adjacent", not "direct"
- An email platform or outbound tool that includes subject line features as part of a larger product = "adjacent", not "direct" (it has the capability but does not own the workflow)
- When in doubt, downgrade: direct → adjacent, adjacent → substitute. Fewer correct labels beat more wrong ones.

MANDATORY MIX: Include at least 1 substitute tool AND 1 manual alternative in every research run.

WEAKNESS LANGUAGE (critical — avoid absolutes):
- Do NOT write "X does not do this" or "Y lacks this" unless clearly evidenced.
- Prefer relative phrasing: "broader than a dedicated solution for this", "supports this indirectly but not as a core workflow", "includes this capability but not positioned around it", "strong at generation, less focused on evaluation".
- Compare relative focus, not absolute presence/absence.

PATTERN RULES:
- If 3+ competitors share the same gap, summarize as a market pattern in "competitorPatterns" instead of repeating in each card.
- Patterns should be observations about the market, not about individual tools.

WRITING RULES:
- Easy professional English. Short clear sentences. Founder-friendly, not academic.
- Vary language across summaries — never reuse the same sentence template.
- Every section must answer "so what?" for THIS specific product.
- Clearly separate: findings (what was found) → patterns (what repeats) → implications (what it means) → actions (what to do).
- Return structured JSON only. No markdown outside JSON.

PROBLEM RULES:
- Each cluster must explain the economic/workflow cost, not just list examples.
- Explain why teams pay to solve this and what it means for the product.
- Rank by actual business importance, not by how easy they sound.

FEATURE RULES:
- Phase clearly: must-have-now, high-value-next, team-premium, long-term-moat.
- If the project has a business model (${businessModel || "not specified"}), classify each feature as: aligns with current plan, improves current plan, or future packaging.
- Explicitly delay features that are attractive but heavy.

SCORE RULES:
- opportunityScore (1-10) based on: workflow overlap (25%), user overlap (25%), weakness exploitability (20%), differentiation room (20%), evidence confidence (10%).
- If evidence confidence is low, cap the score at 6 regardless of other factors.
- Explain the score basis in scoreLegend.`

    const userPrompt = `Conduct product research for the project below. Return JSON with this EXACT structure:

{
  "researchSummary": {
    "marketType": "string",
    "strongestOpportunity": "string (1-2 sentences, specific to this product)",
    "recommendedWedge": "string",
    "keyRecommendation": "string",
    "researchConfidence": "high|medium|limited",
    "primaryBuyer": "string",
    "wedgeTag": "string"
  },
  "competitors": [
    {
      "name": "string",
      "url": "string",
      "category": "direct|adjacent|substitute|manual-alternative",
      "oneLiner": "string (why THIS competitor matters for THIS product — not a generic description)",
      "strengths": ["string (specific, evidenced from product page or known capabilities)"],
      "weaknesses": ["string (relative phrasing — 'broader than a dedicated X', not 'lacks X')"],
      "strategicImplication": "string (what this means for the user's product positioning)",
      "opportunityScore": number,
      "confidence": "high|medium|limited",

      "// Premium signals (omit any field you don't actually know — never guess)": "",
      "foundedYear": "number (e.g. 2018)",
      "fundingStage": "bootstrapped|seed|series-a|series-b|series-c+|public|acquired",
      "estimatedEmployees": "number rounded to nearest 10/50/100/500/1000",
      "estimatedTraffic": "number — monthly visitors rough estimate (1k / 10k / 100k / 1M / 10M+)"
    }
  ],
  "competitorPatterns": ["string (market-level patterns, not individual tool notes — e.g. 'Most tools in this space optimize for content generation but do not provide a dedicated pre-send decision layer')"],
  "scoreLegend": "string (e.g. 'Workflow overlap 25% + user overlap 25% + weakness exploitability 20% + differentiation room 20% + evidence confidence 10%. Scores capped at 6 when evidence is limited.')",
  "problemClusters": [
    {
      "theme": "string",
      "severity": "high|medium|low",
      "painType": "operational|economic|workflow|trust|team",
      "explanation": "string (why this problem exists and persists — not just a label)",
      "commercialImplication": "string (why teams pay to solve this)",
      "productImplication": "string (what this means for what to build)",
      "examples": ["string (specific scenarios, not generic descriptions)"]
    }
  ],
  "marketGaps": [
    {
      "gap": "string (what the market is failing to offer — not a feature idea)",
      "whyItMatters": "string",
      "opportunitySize": "high|medium|low",
      "category": "core-wedge|differentiation|long-term-moat",
      "recommendation": "string"
    }
  ],
  "strategicInsights": [
    {
      "title": "string (clean readable title — not a category label like 'pricing' or 'trust')",
      "insight": "string (what the research found)",
      "whyItMatters": "string (why this matters for this product)",
      "suggestedAction": "string (concrete next step)"
    }
  ],
  "productDirection": {
    "bestWedge": "string",
    "initialPositioning": "string",
    "productPromise": "string",
    "buildFirst": ["string"],
    "dontOverbuild": ["string (features that are attractive but heavy — delay explicitly)"],
    "delayToLater": ["string"]
  },
  "suggestedFeatures": [
    {
      "name": "string",
      "rationale": "string",
      "priority": "must-have-now|high-value-next|team-premium|long-term-moat",
      "solves": "string (which problem cluster this addresses)",
      "phase": "mvp|v2|v3",
      "planFit": "string (aligns with current plan | improves current plan | future packaging)"
    }
  ],
  "finalTakeaway": {
    "bestOpportunity": "string",
    "strongestPositioning": "string",
    "productType": "string",
    "trapToAvoid": "string"
  }
}

CLASSIFICATION REQUIREMENTS:
- Include 5-8 competitors total.
- MANDATORY: at least 1 substitute tool (e.g. ChatGPT, generic AI) AND 1 manual alternative (e.g. spreadsheets, manual review).
- ChatGPT/Claude/Gemini = ALWAYS "substitute". Spreadsheets/manual = ALWAYS "manual-alternative". No exceptions.
- A platform that includes related features but is broader = "adjacent" at most, never "direct".
- If evidence for a competitor is limited, set confidence to "limited" and cap score at 6.

VALIDATION STEP — before returning, verify each competitor:
For each competitor, mentally check: "Does this tool have the SAME target user AND the SAME workflow moment AND the SAME core product promise?" If any answer is "no" or "partially", it is NOT direct. Downgrade to adjacent or substitute.

OTHER COUNTS:
- 1-3 market-level patterns.
- 4-6 problem clusters ranked by real business severity.
- 5-8 market gaps — only gaps, not feature ideas.
- 5-8 strategic insights with concrete actions.
- 8-12 features phased with plan fit.

Product context:
${context}`

    // Switched from OpenAI → Anthropic so we can turn on Claude's native
    // server-side web_search tool. Claude decides when to fire each search
    // (typically: when our cache returned 0 known competitors, or when the
    // founder's stack/market is obscure). Failover inside generate() still
    // drops back to OpenAI if Anthropic is down — we just lose web_search
    // on that path, the rest of the pipeline keeps working.
    // Whatever the founder attached on the idea page. Anthropic reads images
    // and PDFs as native blocks; text-like files are fetched and inlined,
    // because there is no URL block for those and an uploaded spec the model
    // cannot open is an upload that did nothing.
    const attachedFiles = await loadProjectAttachments({
      projectId:   project.id,
      workspaceId: project.workspaceId,
    })
    const { blocks: rawAttachmentBlocks, promptText: attachmentText } =
      await prepareAttachments(attachedFiles)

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

    // Once the founder has confirmed a reading, that reading IS what the files
    // said — it names what was taken from each of them. Re-sending the binaries
    // pays for the same document twice: the first project to attach one had a
    // 293 KB PDF worth 343k input tokens and $1.03 per call, against an upload
    // cap that allows 5 MB, or about $18. Text attachments still ride along in
    // the prompt; they are capped at 20k characters and cost cents.
    const attachmentBlocks = confirmedBlock ? [] : rawAttachmentBlocks
    if (confirmedBlock && rawAttachmentBlocks.length > 0) {
      console.log(`[research] ${project.id} — ${rawAttachmentBlocks.length} binary attachment(s) held back; the confirmed reading already carries them`)
    }

    const result = await generate({
      provider:        "anthropic",
      // Without these the spend lands as "unattributed" — which is how the
      // per-workspace cost view ended up a single "(no workspace)" row
      // holding 206 of 207 calls.
      purpose:         "project.research",
      meta:            { workspaceId: project.workspaceId, userId, projectId: project.id },
      systemPrompt,
      userPrompt:      `${confirmedBlock}${attachmentText ? `${userPrompt}\n\n${attachmentText}` : userPrompt}`,
      attachments:     attachmentBlocks,
      // 8000 was not enough for this schema and the failure was invisible:
      // the response stopped mid-object, still looked like JSON, and surfaced
      // as "JSON parse failed even after repair attempt". A competitor set
      // with strengths, weaknesses, pricing and positioning each, plus
      // patterns, insights and clusters, runs well past it. The router will
      // auto-expand from here if a run still needs more, but starting at a
      // realistic budget avoids paying for two extra full calls to find that
      // out.
      maxTokens:       16000,
      temperature:     0.3,
      webSearch:       true,
      webSearchMaxUses: 6,  // cache hits reduce effective use in most runs
      // The whole AI call, failover included — generate() shares this budget
      // across providers rather than giving each a fresh one. 200s was below
      // the median completed run (210s) and would have timed out most of them;
      // 360s clears the slowest on record with room for a bigger output, and
      // still leaves four minutes of the route's 600 for everything after.
      timeoutMs:       360_000,
    })
    const parsed = await safeParseJSON<any>(result.content, "anthropic")

    // ── LAYER 2+3: Research Pipeline — Validate + Correct + Critique ──
    const pipeline = await runResearchPipeline(parsed, context, { skipCritic: false })

    console.log(`[research] Pipeline: quality=${pipeline.qualityScore}, corrections=${pipeline.meta.corrections}, issues=${pipeline.meta.totalIssues}, criticRan=${pipeline.meta.criticRan}`)

    await db.$transaction(async (tx) => {
      // Store all structured sections + pipeline metadata in deepResearchJson
      await tx.researchRun.update({
        where: { id: run.id },
        data: {
          deepResearchJson: {
            researchSummary: parsed.researchSummary ?? null,
            competitorPatterns: parsed.competitorPatterns ?? [],
            scoreLegend: parsed.scoreLegend ?? null,
            productDirection: parsed.productDirection ?? null,
            finalTakeaway: parsed.finalTakeaway ?? null,
            // Pipeline QC metadata
            qualityScore: pipeline.qualityScore,
            validationIssues: pipeline.validation.issues.length,
            corrections: pipeline.meta.corrections,
            criticScore: pipeline.critic?.overallScore ?? null,
            criticSummary: pipeline.critic?.summary ?? null,
          },
        },
      })

      if (parsed.problemClusters?.length) {
        await tx.problemCluster.createMany({
          data: parsed.problemClusters.map((c: any) => ({
            researchRunId: run.id,
            theme: c.theme,
            frequency: c.frequency ?? 1,
            severity: c.severity,
            examples: [
              ...(c.examples ?? []),
              // Store structured data in examples JSON — UI will parse these
              ...(c.explanation ? [`__explanation__${c.explanation}`] : []),
              ...(c.commercialImplication ? [`__commercial__${c.commercialImplication}`] : []),
              ...(c.productImplication ? [`__product__${c.productImplication}`] : []),
            ],
          })),
        })
      }

      for (const comp of parsed.competitors ?? []) {
        // Keep encoded description for legacy UI compatibility — older
        // research-page client parses category / confidence / impl from here.
        // First-class columns (tier / strength / position) ship alongside.
        const cat = comp.category ?? "direct"
        const conf = comp.confidence ?? "medium"
        const impl = comp.strategicImplication ?? ""
        const desc = comp.oneLiner ?? comp.description ?? ""
        const encodedDesc = `__cat__${cat}__conf__${conf}__impl__${impl}||${desc}`

        // Premium upgrade — derive strength + position from the LLM's signals.
        // signals are optional; missing ones contribute 0 to the score.
        const signals = {
          foundedYear:        typeof comp.foundedYear === "number" ? comp.foundedYear : null,
          fundingStage:       typeof comp.fundingStage === "string" ? comp.fundingStage : null,
          estimatedEmployees: typeof comp.estimatedEmployees === "number" ? comp.estimatedEmployees : null,
          estimatedTraffic:   typeof comp.estimatedTraffic === "number" ? comp.estimatedTraffic : null,
        }
        const strength = scoreCompetitorStrength(signals)
        const ageYears = signals.foundedYear && signals.foundedYear > 1990
          ? new Date().getFullYear() - signals.foundedYear : 0
        const position = assignPositionTaxonomy({ strength, ageYears })

        // Map "manual-alternative" → "manual" so the new tier column stays
        // a clean 4-value enum. Old encoded description keeps the original.
        const tier = cat === "manual-alternative" ? "manual" : cat

        await tx.competitor.create({
          data: {
            researchRunId:      run.id,
            name:               comp.name,
            url:                comp.url,
            description:        encodedDesc,
            strengths:          comp.strengths ?? [],
            weaknesses:         comp.weaknesses ?? [],
            opportunityScore:   comp.opportunityScore ?? 5,
            strength,
            position,
            tier,
            foundedYear:        signals.foundedYear,
            fundingStage:       signals.fundingStage,
            estimatedEmployees: signals.estimatedEmployees,
            estimatedTraffic:   signals.estimatedTraffic,
            discoveredVia:      "primary-search",
          },
        })
      }

      // Proprietary cache upsert happens AFTER the tx commits (see below)
      // — Prisma's tx client can't be closed-over into our cache helpers,
      // and competitor rows being visible first avoids any weird partial
      // states if the cache side-channel ever errors.

      if (parsed.marketGaps?.length) {
        await tx.featureGap.createMany({
          data: parsed.marketGaps.map((g: any) => ({
            researchRunId: run.id,
            feature: g.gap,
            opportunity: g.whyItMatters ?? g.recommendation ?? "",
            priority: g.opportunitySize === "high" ? "high" : g.opportunitySize === "medium" ? "medium" : "low",
          })),
        })
      }

      if (parsed.strategicInsights?.length) {
        await tx.researchInsight.createMany({
          data: parsed.strategicInsights.map((i: any) => ({
            researchRunId: run.id,
            category: i.title ?? i.category ?? "Insight",
            insight: i.insight ?? "",
            reasoning: [
              i.whyItMatters ? `Why it matters: ${i.whyItMatters}` : "",
              i.suggestedAction ? `Action: ${i.suggestedAction}` : "",
            ].filter(Boolean).join("\n") || (i.reasoning ?? ""),
          })),
        })
      }

      if (parsed.suggestedFeatures?.length) {
        await tx.suggestedFeature.createMany({
          data: parsed.suggestedFeatures.map((f: any) => ({
            researchRunId: run.id,
            name: f.name,
            rationale: [f.rationale, f.planFit ? `Plan fit: ${f.planFit}` : "", f.solves ? `Solves: ${f.solves}` : ""].filter(Boolean).join(" · "),
            priority: f.priority === "must-have-now" ? "high" : f.priority === "high-value-next" ? "medium" : "low",
          })),
        })
      }

      // Store suggested modules from buildFirst
      if (parsed.productDirection?.buildFirst?.length) {
        await tx.suggestedModule.createMany({
          data: parsed.productDirection.buildFirst.map((m: string) => ({
            researchRunId: run.id,
            name: m,
            rationale: "Priority from product direction analysis",
          })),
        })
      }
    })

    await db.researchRun.update({
      where: { id: run.id },
      data: { status: "completed", completedAt: new Date() },
    })

    // Proprietary SaaS-cache side-channel — feed every extracted competitor
    // back into the cache so the NEXT research run that touches the same
    // name gets it free (no web_search, no AI re-guessing). Runs AFTER the
    // tx commits so a cache-write error can't rollback the user's actual
    // research output. Best-effort — failures are logged + ignored.
    if (parsed.competitors?.length) {
      try {
        const { upsertBatch, canonicalize } = await import("@/lib/saas-cache")
        const toCache = (parsed.competitors as any[])
          .filter((c: any) => c?.name && canonicalize(c.name).length > 0)
          .map((c: any) => ({
            canonicalName: c.name,
            displayName:   c.name,
            website:       c.url ?? null,
            pricingUrl:    c.pricingUrl ?? null,
            category:      fullProject.category ?? null,
            tags:          Array.isArray(c.tags) ? c.tags : [],
            pricing:       c.pricing ?? null,
            features:      [
              ...((c.strengths as string[]) ?? []),
              ...((c.features  as string[]) ?? []),
            ].slice(0, 20),
            positioning:   c.oneLiner ?? c.description ?? null,
            painPoints:    (c.weaknesses as string[]) ?? [],
            sourceUrls:    c.url ? [c.url] : [],
          }))
        if (toCache.length > 0) {
          const res = await upsertBatch(toCache)
          console.log(`[saas-cache] research ${run.id}: +${res.inserted} new · ~${res.updated} refreshed`)
        }
      } catch (e: any) {
        console.error("[saas-cache] upsert failed:", e?.message)
      }
    }

    // Premium upgrade — recursive expansion: take top-K strongest competitors,
    // ground via saas-cache, ask LLM for THEIR competitors. 1 level deep,
    // capped at 20 total. Default ON; failure here doesn't fail the run.
    let expansion: Awaited<ReturnType<typeof expandCompetitorList>> | null = null
    try {
      expansion = await expandCompetitorList(run.id)
      console.log(
        `[research/expand] run=${run.id} expanded=${expansion.expanded} ` +
        `skipped=${expansion.skipped} attempted=${expansion.attempted} ` +
        `cap=${expansion.reachedCap}`
      )
    } catch (e: any) {
      console.warn("[research/expand] failed (non-fatal):", e?.message)
    }

    await db.buildEvent.create({
      data: {
        projectId: project.id,
        type: "research_completed",
        status: "success",
        meta: {
          runId: run.id,
          ...(expansion ? {
            expansionExpanded:  expansion.expanded,
            expansionSkipped:   expansion.skipped,
            expansionAttempted: expansion.attempted,
            expansionParents:   expansion.parents,
            expansionReachedCap: expansion.reachedCap,
          } : {}),
        },
      },
    })

    notifyResearchComplete(userId, project.name, project.id)

    const charge = await chargeAndReturn({
      workspaceId: project.workspaceId,
      action: "research",
      projectId: project.id,
      userId,
    })

    // Milestone mail — fires exactly once per workspace the first time a
    // research run completes. Dedup via Workspace.firstResearchEmailSentAt.
    // Fire-and-forget so an SMTP hiccup never blocks the pipeline.
    ;(async () => {
      try {
        const ws = await db.workspace.findUnique({
          where:  { id: project.workspaceId },
          select: { firstResearchEmailSentAt: true, owner: { select: { email: true, name: true } } },
        })
        if (ws && !ws.firstResearchEmailSentAt && ws.owner?.email) {
          const { sendFirstResearchEmail } = await import("@/lib/email/send")
          const balanceAfter =
            typeof (charge as any)?.balanceAfter === "number" ? (charge as any).balanceAfter :
            typeof (charge as any)?.balance      === "number" ? (charge as any).balance      : 0
          await sendFirstResearchEmail(ws.owner.email, {
            name:         ws.owner.name ?? "there",
            projectName:  project.name,
            projectId:    project.id,
            balanceAfter,
          })
          await db.workspace.update({
            where: { id: project.workspaceId },
            data:  { firstResearchEmailSentAt: new Date() },
          })
        }
      } catch (e: any) {
        console.error("[research] first-research mail:", e?.message)
      }
    })()
      } catch (err: any) {
        console.error("[research]", err)
        await db.researchRun.update({
          where: { id: run.id },
          data: { status: "failed", errorMessage: err.message, completedAt: new Date() },
        }).catch(() => {})
      }
      // Final summary so Sentinel + Critic have something to inspect.
      const summary = await db.researchRun.findUnique({
        where:  { id: run.id },
        select: {
          status: true,
          _count: { select: { competitors: true, gaps: true, insights: true, clusters: true } },
        },
      })
      return {
        researchRunId:    run.id,
        status:           summary?.status ?? "unknown",
        competitorCount:  summary?._count.competitors ?? 0,
        gapCount:         summary?._count.gaps ?? 0,
        insightCount:     summary?._count.insights ?? 0,
        clusterCount:     summary?._count.clusters ?? 0,
      }
    },
  })

  return pipelineResponse(result)
}
