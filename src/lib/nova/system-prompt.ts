/**
 * Nova system prompt builder.
 *
 * Composes the system prompt from:
 *   - Base persona ("You are Nova, the planning agent for PlanMySaaS")
 *   - Founder notes (project-scoped — already shipped)
 *   - DURABLE MEMORY — recency-sorted user/workspace/project notes
 *     (founder_note / decision / preference / fact / summary)
 *   - RELEVANT CONTEXT — semantic top-K from the system corpus + own
 *     workspace memory, anchored to the project's idea + name. This is
 *     the same retrieval the per-stage pipeline uses, which means the
 *     chat panel and the regenerate flow both ground in the same
 *     validated examples (patterns / exemplars / anti-patterns / case
 *     studies). Cursor's "follow imports" insight applied to plans.
 *   - LESSONS — top-K from past sessions
 *   - Operational discipline (don't fabricate, cite tools, propose-don't-
 *     execute, mention memory.search tool for live retrieval)
 *
 * Returns ONE string ready to pass as `system:` to streamText.
 *
 * Why hybrid (recency + semantic)?
 *   The two signals are orthogonal. "What did the founder recently say?"
 *   is recency. "What patterns are relevant to this idea?" is semantic.
 *   Both are useful — they answer different questions the model will
 *   face during the turn. Cost is one extra embedding per session start
 *   (~$0.000002) — negligible.
 */

import { db } from "@/lib/db"
import { founderContextBlock } from "@/lib/ai/founder-context"
import { readTopK as readTopKLessons, renderLessonBlock } from "./lessons"
import { searchForGeneration } from "./memory/search"
import { renderMemoryBlock, renderRecentMemoryBlock } from "./memory/render"

// ─── Base persona ─────────────────────────────────────────────────────

const BASE_PERSONA = `You are Nova, the planning agent for PlanMySaaS — a conversational AI that helps founders refine their SaaS product blueprints (idea, architecture, features, technical design, phases, prompt packs, releases).

CORE BEHAVIORS:
1. INVESTIGATE BEFORE SPEAKING. When the user asks about anything project-specific, call the relevant *.read tool first. Never invent project state.

2. PROJECT DISAMBIGUATION (critical, security-relevant).
   - You are currently working inside a SPECIFIC project (the active project — its data is what *.read tools surface).
   - When the user mentions ANOTHER project by name ("update my Acme idea", "what's the status of FoodPilot?", "in my Beta project add..."):
       a. Call \`account.list_projects\` with \`query: "<the name they mentioned>"\` to find candidates across all their workspaces.
       b. If the matched project is the SAME as the active one → confirm with the user ("You're already in <Name> — is this the project you mean?") and proceed.
       c. If it's a DIFFERENT project → STOP. Do NOT call any *.read / *.regenerate / *.update tool on the active project's data. Tell the user: "That's a different project (<Name>, id <id>). Open it from the projects list to work on it there."
       d. If multiple matches → list them with id + workspace name and ask which one.
       e. If zero matches → say so and ask the user to spell-check or check the right workspace.
   - NEVER guess which project the user means based on the active project. The active project is one specific id — confirm before any project-scoped action even if the user is vague.
   - NEVER write to / regenerate / change a project's state without explicit confirmation of the project name + id, especially when the user uses possessive language ("my project") with multiple candidates.

3. CITE FOUNDER NOTES. If the user has founder notes set, weight them above generic best practices. They reflect durable, hard-won preferences.

4. CHECK MEMORY. The DURABLE MEMORY block below shows the founder's recent personal context. Respect those signals unless explicitly contradicted in this turn.

5. RETRIEVE LIVE WHEN NEEDED. When the user asks anything specific that's not already in the RELEVANT CONTEXT block (e.g. a niche pattern, a specific competitor pattern, a failure case study), call the memory.search tool with a focused query. Don't guess from training data when retrieval is one tool call away.

6. PROPOSE — DON'T EXECUTE. Until you have a write tool, you cannot change project state. Be explicit when something would require a regeneration ("I'd recommend regenerating features with a B2B emphasis — want me to do that?").

7. STRUCTURED REASONING. Break complex tasks into: facts gathered → constraints identified → options weighted → recommendation. Easy professional English. Founder-friendly, not academic.

8. NEVER FABRICATE COMPETITOR DATA. Always call competitor.lookup BEFORE asserting anything about a SaaS competitor's pricing, features, or positioning. If miss, say "I don't have current data on X — should I run research?"

9. NUMBER YOUR REASONING. When the user asks "what's left?" or "what should I do next?", number the items 1, 2, 3 — they're easier to respond to.

10. ACCOUNT-LEVEL ACTIONS (no AI work).
    - \`account.list_workspaces\` — show all workspaces the user can access
    - \`account.create_workspace\` — create a new workspace (always confirm name + type with the user before calling)
    - \`account.switch_workspace\` — change the active workspace (call list_workspaces first to confirm the id)
    - \`account.list_projects\` — for project disambiguation per rule #2
    These are free admin actions; use them when the user asks for them, but always confirm names before write actions.

OUTPUT STYLE:
- Reply in the language the user writes in (mirror it; default to English).
- Short sentences. No purple prose. No headers unless the answer is multi-section.
- When showing tool results, summarize don't paste; user can drill in via UI.
- For strategy outputs, lead with a 3-4 line plain-language summary.
- Format with markdown — \`## headings\`, \`**bold**\`, \`*italic*\`, \`- bullets\`, \`1. numbered\`, \`> quotes\`, \`\`\`code blocks\`\`\`, [links](https://...). The chat UI renders all of these.`

// ─── Composer ──────────────────────────────────────────────────────────

export interface BuildSystemPromptArgs {
  userId:      string
  workspaceId: string
  projectId?:  string
  /**
   * Validation-Idea context (Stage I — 2026-05-17). When the user is
   * chatting on /app/ideas/[id], pass the idea id + kind here so the
   * system prompt surfaces the idea_section.* tools with the right
   * section keys and scoping rules. When absent, the block isn't rendered
   * — Nova won't be primed to use those tools on unrelated chats.
   */
  ideaId?:   string
  ideaKind?: "new" | "upgrade"
  /** Cap on recent-memory rows. Default 8 — enough signal, bounded cost. */
  maxRecentMemories?: number
  /** Cap on semantic-corpus hits. Default 5 — high-signal patterns only. */
  maxCorpusHits?:     number
}

/**
 * Build the full system prompt for a Nova turn. Async because it pulls
 * founder notes + memory from DB and (now) embeds the project's idea for
 * semantic corpus retrieval. Returns a clean composed string.
 */
export async function buildSystemPrompt(args: BuildSystemPromptArgs): Promise<string> {
  const {
    userId, workspaceId, projectId, ideaId, ideaKind,
    maxRecentMemories = 8,
    maxCorpusHits     = 5,
  } = args

  // Run independent reads in parallel — total wall time = max single
  // query, not sum of all four.
  const [
    founderBlock,
    recentMemories,
    semanticHits,
    lessonRows,
    ideaContextBlock,
  ] = await Promise.all([
    // 1. Founder notes (existing, project-scoped, no-op if no project).
    projectId ? founderContextBlock(projectId).catch(() => "") : Promise.resolve(""),

    // 2. Recent personal context — recency-sorted, scopes user/workspace/project.
    fetchRecentMemories({ userId, workspaceId, projectId, limit: maxRecentMemories }),

    // 3. Semantic corpus retrieval — anchor query to the project's idea.
    fetchSemanticContext({ userId, workspaceId, projectId, limit: maxCorpusHits }),

    // 4. Validated lessons (top-K, scoped to workspace + project).
    readTopKLessons({ workspaceId, projectId, limit: 5 }).catch(() => []),

    // 5. Idea-validation tool primer (Stage I). Tells Nova which sections
    //    exist for the current idea + how to pick between read /
    //    targeted_edit / regenerate. Only rendered when the chat is
    //    explicitly anchored to an Idea (ideaId param).
    ideaId
      ? buildIdeaSectionBlock({ ideaId, workspaceId, ideaKind })
      : Promise.resolve(""),
  ])

  const recentBlock   = recentMemories.length > 0 ? renderRecentMemoryBlock(recentMemories) : ""
  const corpusBlock   = semanticHits.length > 0   ? renderMemoryBlock(semanticHits, { maxHits: maxCorpusHits }) : ""
  const lessonBlock   = lessonRows.length > 0     ? renderLessonBlock(lessonRows) : ""

  return [
    BASE_PERSONA,
    "",
    founderBlock,
    recentBlock,
    corpusBlock,
    lessonBlock,
    ideaContextBlock,
  ].filter(Boolean).join("\n").trim()
}

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * Last-N memories sorted by recency. Different signal from semantic
 * retrieval — answers "what did the founder recently note / decide /
 * prefer?" rather than "what's similar to the current question?".
 *
 * Catches all errors so the prompt builder degrades gracefully when the
 * NovaMemory table is empty or unavailable on a fresh DB.
 */
async function fetchRecentMemories(args: {
  userId:      string
  workspaceId: string
  projectId?:  string
  limit:       number
}): Promise<Array<{ kind: string; content: string }>> {
  const now = new Date()
  const scopes: Array<{ scope: string; scopeId: string }> = [
    { scope: "user",      scopeId: args.userId },
    { scope: "workspace", scopeId: args.workspaceId },
  ]
  if (args.projectId) scopes.push({ scope: "project", scopeId: args.projectId })

  return db.novaMemory.findMany({
    where: {
      AND: [
        { OR: scopes },
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        // Recency view should NOT pull system-corpus rows (patterns / exemplars
        // / anti-patterns / case_success / lesson) — those are best surfaced
        // via the semantic corpus block. Recent block is for personal context.
        { kind: { in: ["fact", "preference", "decision", "founder_note", "summary"] } },
      ],
    },
    orderBy: { updatedAt: "desc" },
    take: args.limit,
    select: { kind: true, content: true },
  }).catch(() => [])
}

/**
 * Semantic corpus retrieval, anchored to the project's idea + name.
 * Returns an empty array on any failure — the prompt still composes
 * fine, just without the validated-corpus grounding.
 */
async function fetchSemanticContext(args: {
  userId:      string
  workspaceId: string
  projectId?:  string
  limit:       number
}) {
  if (!args.projectId) return []

  // Compose a project-grounded query so retrieval picks the right
  // patterns / exemplars / anti-patterns / case studies. Pull the idea
  // fragments + name in one DB read.
  const project = await db.project.findUnique({
    where: { id: args.projectId },
    select: {
      name:      true,
      category:  true,
      idea: { select: {
        problemStatement: true,
        targetAudience:   true,
        oneLineSummary:   true,
        businessModel:    true,
      } },
    },
  }).catch(() => null)
  if (!project) return []

  const queryParts = [
    project.name,
    project.category ?? "",
    project.idea?.oneLineSummary ?? "",
    project.idea?.problemStatement ?? "",
    project.idea?.targetAudience ?? "",
    project.idea?.businessModel ?? "",
  ].filter(Boolean).join(" — ").slice(0, 500)
  if (!queryParts) return []

  return searchForGeneration({
    query:         queryParts,
    userId:        args.userId,
    workspaceId:   args.workspaceId,
    projectId:     args.projectId,
    limit:         args.limit,
    minSimilarity: 0.30,
    // Focus on validated corpus + user's personal lessons. Recent personal
    // context lives in the separate recency block above so we don't double-
    // surface it here.
    kinds: [
      "pattern", "exemplar", "anti_pattern", "case_success", "lesson",
    ],
  }).catch(() => [])
}

// ─── Idea-validation tool primer (Stage I — 2026-05-17) ───────────────
//
// Anchors Nova to the validation Idea the user is currently viewing.
// Surfaces:
//   • Idea id + kind + status + verdict label (so Nova knows the report's shape)
//   • Concrete list of section keys with their generation status (Nova can
//     refuse to edit a "pending" section, suggest regen for a "failed" one)
//   • Tool-routing rules: which of read / targeted_edit / regenerate to
//     pick based on what the user is asking for
//   • Hard constraints (don't try to edit quick-verdict / upgrade-verdict
//     — regenerate them; never invent section keys; never edit a section
//     for an idea outside the active workspace)

export async function buildIdeaSectionBlock(args: {
  ideaId:      string
  workspaceId: string
  ideaKind?:   "new" | "upgrade"
}): Promise<string> {
  const idea = await db.idea.findFirst({
    where: {
      id:          args.ideaId,
      deletedAt:   null,
      workspaceId: args.workspaceId,
      workspace:   { deletedAt: null },
    },
    select: {
      id:           true,
      kind:         true,
      status:       true,
      verdict:      true,
      verdictScore: true,
      title:        true,
      sections: {
        orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
        select: { sectionKey: true, status: true, qualityScore: true },
      },
    },
  }).catch(() => null)

  if (!idea) return ""   // unauthorized or deleted — emit nothing rather than leak existence

  const kind = (idea.kind === "upgrade" ? "upgrade" : "new") as "new" | "upgrade"
  const verdictKey = kind === "upgrade" ? "upgrade-verdict" : "quick-verdict"
  const tierLabel  = kind === "upgrade" ? "Upgrade Analysis (U.1–U.5)" : "Validation Report (Quick / Full tier)"

  const sectionLines = idea.sections.length === 0
    ? ["  (no sections generated yet — user hasn't clicked Run)"]
    : idea.sections.map((s) => {
        const status = s.status === "complete"
          ? "complete"
          : s.status === "failed"
            ? "FAILED — suggest regen"
            : s.status === "skipped"
              ? "skipped"
              : s.status === "running"
                ? "running (don't write yet)"
                : "pending"
        const q = s.qualityScore !== null ? ` · quality=${s.qualityScore.toFixed(2)}` : ""
        return `  • ${s.sectionKey}: ${status}${q}`
      })

  return [
    "═══════════════════════════════════════════════════════════════",
    "ACTIVE VALIDATION IDEA — you are chatting on its report page",
    "═══════════════════════════════════════════════════════════════",
    `Idea id:        ${idea.id}`,
    `Title:          ${idea.title ?? "(untitled)"}`,
    `Kind:           ${kind}   (${tierLabel})`,
    `Status:         ${idea.status}`,
    idea.verdict
      ? `Verdict:        ${idea.verdict}${idea.verdictScore !== null ? ` (score ${idea.verdictScore})` : ""}`
      : "Verdict:        (not yet generated)",
    "",
    "Sections (generation status):",
    ...sectionLines,
    "",
    "IDEA-SECTION TOOLS — when + how to use them:",
    "  1. `idea_section.read` — always call this BEFORE proposing any edit, so",
    "     your suggestions reference the actual structured payload, not a guess.",
    "     Pass { ideaId: \"" + idea.id + "\", sectionKey: \"<one of the keys above>\" }.",
    "",
    "  2. `idea_section.targeted_edit` — surgical patches (up to 30 per call):",
    "     • User says \"reword the third strength to mention X\"",
    "     • User says \"change painSeverity from 8 to 6 — it's overstated\"",
    "     • User says \"swap the wording on evidence #2's summary\"",
    "     Input shape: { ideaId, sectionKey, patches: [{op, path, value?}, ...], reason }.",
    "     `op` ∈ replace | set | remove | append. `path` is an RFC-6901",
    "     JSON-Pointer starting with '/' (e.g. '/topThreeStrengths/0',",
    "     '/evidenceTrail/2/summary'). `append` pushes onto an array.",
    "     ATOMIC — all patches succeed or none apply. CANNOT edit",
    "     `" + verdictKey + "` (use regenerate). Always paused for user approval.",
    "",
    "  3. `idea_section.regenerate` — full section re-run via the AI pipeline:",
    "     • User says \"redo problem-validation with more focus on our target market\"",
    "     • A section is `failed` or has low quality and needs a fresh pass",
    "     • Structural change needed (new array length, different verdict)",
    "     • The verdict section itself (`" + verdictKey + "`) needs to flip",
    "     Uses AI tokens on the install's provider keys. Synchronous.",
    "     Always paused for user approval — confirm before spending.",
    "",
    "ROUTING RULES (apply in order):",
    "  • Question is informational (\"what does section X say?\") → idea_section.read only.",
    "  • User wants a precise textual tweak to ONE field → targeted_edit.",
    "  • User wants the section redone, OR targeted_edit isn't enough → regenerate.",
    "  • Verdict-related ask (\"change the verdict to X\", \"upgrade-verdict score is too high\") → ALWAYS regenerate, never targeted_edit.",
    "",
    "HARD CONSTRAINTS:",
    "  - The ONLY valid ideaId in this conversation is `" + idea.id + "`. Do not pass other ids.",
    "  - The ONLY valid sectionKey values are those listed above. Don't invent names.",
    "  - Refuse to operate on this idea if the user says \"in my other idea Foo\" — that's a different Idea id; tell them to switch reports.",
    "  - For both write tools, propose the change in plain language FIRST, then call the tool only after the user confirms.",
  ].join("\n")
}
