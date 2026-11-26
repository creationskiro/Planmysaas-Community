/**
 * Upgrade Section U.1 — Product Snapshot
 * ───────────────────────────────────────────────────────────────────────────
 * Builds a structured "what does this product do today?" baseline that the
 * remaining upgrade sections (U.2 positioning, U.3 tech-debt, U.4 opportunity,
 * U.5 verdict) all read from. Inputs:
 *   - rawInput (user's narrative description of the product)
 *   - upgradeIntake.github / publicRepo / liveUrl / liveProbe (metadata)
 *   - upgradeIntake.upgradeGoal (the v2 thesis — informs framing)
 *
 * Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §U.1
 *
 * Refusal contract: if neither a repo nor a live URL is connected, the model
 * MUST set dataConfidence="low" and lean on rawInput. We don't fabricate
 * tech-stack guesses without anchored evidence.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

const surfaceItemSchema = z.object({
  name: z.string(),
  kind: z.enum(["page", "feature", "api", "integration", "automation"]).catch("feature"),
  notes: z.string().optional(),
})

const techStackEntrySchema = z.object({
  layer: z.enum([
    "frontend", "backend", "database", "infra", "auth",
    "payments", "ai", "analytics", "other",
  ]).catch("other"),
  name: z.string(),
  versionGuess: z.string().optional(),
  evidence: z.string(),
  confidence: z.enum(["low", "medium", "high"]),
})

export const upgradeSnapshotSchema = z.object({
  productOneLiner: z.string().min(10).max(8000),
  productLongDescription: z.string().min(50).max(8000),
  userTypes: z.array(z.string()).min(0).max(6),
  primaryUseCase: z.string(),
  surfaceArea: z.array(surfaceItemSchema).min(0).max(20),
  techStack: z.array(techStackEntrySchema).min(0).max(20),
  inferredScale: z.object({
    userBaseHint: z.enum([
      "pre-launch", "small (<1k)", "growing (1k-10k)",
      "mid (10k-100k)", "large (100k+)", "unknown",
    ]),
    reasoning: z.string(),
  }),
  currentPositioningGuess: z.string(),
  dataConfidence: z.enum(["low", "medium", "high"]),
  dataConfidenceReasoning: z.string().optional(),
})

export type UpgradeSnapshotContent = z.infer<typeof upgradeSnapshotSchema>

export const upgradeSnapshotDef: SectionDef = {
  key: "upgrade-snapshot",
  label: "Product Snapshot",
  phase: 1,
  tiers: ["upgrade-quick"],
  dependencies: [],
  maxBudgetTokens: 18_000,

  buildPrompt(ctx) {
    const u = ctx.upgradeIntake
    const connection = u?.github
      ? `GitHub: ${u.github.repoOwner}/${u.github.repoName} (default branch: ${u.github.defaultBranch})\n  URL: ${u.github.repoUrl}`
      : u?.publicRepo
        ? `Public repo: ${u.publicRepo.repoUrl}`
        : "(no repo connected — rely on rawInput + live URL only)"

    const liveBlock = u?.liveUrl
      ? [
          `Live URL: ${u.liveUrl}`,
          u.liveProbe
            ? `  Probe: HTTP ${u.liveProbe.status}${u.liveProbe.server ? ` · server=${u.liveProbe.server}` : ""}${u.liveProbe.framework ? ` · framework=${u.liveProbe.framework}` : ""}`
            : "  (probe not yet run)",
          u.liveProbe?.title ? `  Title: ${u.liveProbe.title}` : "",
          u.liveProbe?.description ? `  Description: ${u.liveProbe.description}` : "",
        ].filter(Boolean).join("\n")
      : "(no live URL provided)"

    return {
      systemPrompt: [
        "You are profiling an EXISTING SaaS product for its founder, who is contemplating a v2.",
        "Your job is to capture the product as it actually exists TODAY — neutrally, without endorsing or critiquing.",
        "Downstream sections will judge positioning, tech-debt, and v2 opportunities; this section is the baseline.",
        "",
        "EVIDENCE RULES:",
        "- Tech-stack entries: only include items you can anchor to evidence (repo file, probe header, screenshot,",
        "  framework signature in HTML, founder narrative). Each entry MUST set `confidence` honestly.",
        "- Surface area: list user-visible pages/features/APIs you have evidence for. Don't enumerate hypotheticals.",
        "- Inferred scale: use traffic-rank lookups, pricing-page tier signals, social-media follower hints — never fabricate a hard user count.",
        "",
        "STYLE RULES:",
        "- productOneLiner: literally 'X for Y, with Z' shape. No fluff like 'innovative platform'.",
        "- productLongDescription: 4-6 sentences. What it is, who uses it, how they use it, what it charges (if known).",
        "- currentPositioningGuess: 1-2 sentences on where it sits in its category (e.g., 'mid-market alternative to Linear for European startups').",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a JSON object. No prose before/after. No fences. Raw {...}.",
        '- dataConfidence MUST be one of: "low" | "medium" | "high".',
        '- userTypes is 1-6 short labels (e.g., "freelance developers", "agency operators").',
      ].join("\n"),

      userPrompt: [
        "Founder's narrative description of the product:",
        ctx.rawInput,
        "",
        "v2 goal (founder's own words — frames why they want a snapshot):",
        u?.upgradeGoal ?? "(not provided)",
        "",
        "Connection metadata:",
        connection,
        "",
        "Live presence:",
        liveBlock,
        "",
        "Goal dimensions hinting at the v2 direction:",
        (u?.goalDimensions && u.goalDimensions.length > 0)
          ? u.goalDimensions.join(", ")
          : "(none specified)",
        // 2026-05-30: scan facts injected by orchestrator-v3 from the latest
        // UpgradeScanRun. When present, this evidence block contains the
        // detected framework, prisma models, dependency counts, commit
        // cadence — anchored to real repo state. Use these AS GROUND TRUTH
        // for tech-stack confidence and surface-area extraction.
        u?.scanFactsPrompt ?? "",
        "",
        "Use web_search when a public URL or repo is available to verify framework signals, pricing tiers,",
        "and any third-party reviews. Skip web_search if neither a repo URL nor live URL is provided.",
        "",
        "Return JSON with this exact shape:",
        "{",
        '  "productOneLiner": "...",',
        '  "productLongDescription": "...",',
        '  "userTypes": ["...", "..."],',
        '  "primaryUseCase": "...",',
        '  "surfaceArea": [ { "name": "...", "kind": "page|feature|api|integration|automation", "notes"?: "..." } ],',
        '  "techStack":   [ { "layer": "frontend|backend|database|infra|auth|payments|ai|analytics|other", "name": "...", "versionGuess"?: "...", "evidence": "...", "confidence": "low|medium|high" } ],',
        '  "inferredScale": { "userBaseHint": "pre-launch|small (<1k)|growing (1k-10k)|mid (10k-100k)|large (100k+)|unknown", "reasoning": "..." },',
        '  "currentPositioningGuess": "...",',
        '  "dataConfidence": "low|medium|high",',
        '  "dataConfidenceReasoning"?: "..."',
        "}",
      ].join("\n"),

      webSearch: Boolean(u?.liveUrl || u?.github?.repoUrl || u?.publicRepo?.repoUrl),
      webSearchMaxUses: 4,
      maxTokens: 4_500,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof upgradeSnapshotSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(upgradeSnapshotSchema, json)
    } catch (e) {
      throw new Error(`upgrade-snapshot ${(e as Error).message}`)
    }
    const warnings: string[] = []
    if (parsed.data.dataConfidence === "low") {
      warnings.push("Low data confidence — limited public evidence for this product.")
    }
    if (parsed.data.techStack.length === 0) {
      warnings.push("No tech-stack evidence — downstream tech-debt analysis will be narrative-only.")
    }
    return { content: parsed.data, warnings }
  },
}
