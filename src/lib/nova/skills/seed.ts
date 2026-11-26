/**
 * 7 system seed skills (spec §11). These are upserted into NovaSkill on
 * first request via `ensureSystemSkillsSeeded()`. Workspace-owned skills
 * live alongside but are owned/edited by users.
 */

import type { SkillSeed } from "./types"

export const SYSTEM_SKILL_SEEDS: SkillSeed[] = [
  {
    name:        "validate-idea",
    displayName: "Validate Idea",
    description: "Run the Researcher sub-agent against the project's idea to check for market fit, competitor density, and red flags. Recomputes the BCS score afterwards.",
    category:    "validate",
    capability:  "canResearch",
    recommendedTools: ["research.web", "memory.search", "bcs.recompute"],
    promptTemplate: [
      "Validate the current project idea using the Researcher sub-agent.",
      "Cover (1) competitor density + concrete names, (2) market signal — is anyone searching / paying for this?,",
      "(3) at least three risks or red flags.",
      "{{focus}}",
      "After the research output, call bcs.recompute so the dashboard reflects the new signal.",
    ].join("\n"),
    argSchema: [
      { name: "focus", label: "Optional focus area", type: "text", placeholder: "e.g. focus on SMBs in our first market, ignore enterprise comparisons" },
    ],
  },
  {
    name:        "ship-mvp",
    displayName: "Ship MVP",
    description: "Generate a tight phase plan capped at 8 weeks with must-have features only. Defers nice-to-have work to phase 2+.",
    category:    "ship",
    recommendedTools: ["phases.regenerate"],
    promptTemplate: [
      "Call phases.regenerate with explicit MVP discipline:",
      "- Maximum 8 weeks across all phases combined.",
      "- Phase 1 contains ONLY must-have features. No analytics, no admin tooling, no marketing site.",
      "- Each subsequent phase adds one cohesive bucket (auth → billing → integrations → polish).",
      "- Use this context override: {{mvpContext}}",
      "After it lands as a draft, summarise the cuts you made vs. the current feature spec.",
    ].join("\n"),
    argSchema: [
      { name: "mvpContext", label: "MVP constraints", type: "text", required: true, placeholder: "e.g. solo founder, 6 weeks, no paid ads, must launch with payments live", default: "Solo founder; 6-week runway; must launch with payments + a single core flow." },
    ],
  },
  {
    name:        "audit-architecture",
    displayName: "Audit Architecture",
    description: "Spawn the Critic sub-agent against the latest architecture version. Surfaces missing services, weak boundaries, and over-engineering.",
    category:    "audit",
    recommendedTools: ["architecture.read", "memory.search"],
    promptTemplate: [
      "Audit the latest architecture version using the Critic sub-agent.",
      "Check specifically: (1) are there services that should exist but don't (auth, billing, observability),",
      "(2) any layer-jumping in edges (UI calling DB directly), (3) any over-engineering for an MVP-stage product.",
      "Return PROCEED / REFINE / PIVOT with concrete reasoning per item.",
      "{{extra}}",
    ].join("\n"),
    argSchema: [
      { name: "extra", label: "Additional concerns", type: "text", placeholder: "e.g. especially scrutinise the payment flow" },
    ],
  },
  {
    name:        "plan-launch",
    displayName: "Plan Launch",
    description: "Produce a release plan + go-to-market checklist: pre-launch, launch day, week 1, week 4. Tied to the project's idea + features.",
    category:    "ship",
    recommendedTools: ["features.read", "phases.read"],
    promptTemplate: [
      "Build a launch plan with these four buckets, each with concrete dated checkboxes:",
      "1. Pre-launch (T-14 to T-1)",
      "2. Launch day (T+0)",
      "3. Week 1 (T+1 to T+7)",
      "4. Week 4 (T+8 to T+28)",
      "Tie every item back to a specific feature or phase from the project.",
      "Include channels: {{channels}}",
      "End with a one-line success metric for each bucket.",
    ].join("\n"),
    argSchema: [
      { name: "channels", label: "Launch channels", type: "string", default: "Twitter, Product Hunt, IndieHackers, founder's network", placeholder: "comma-separated channel list" },
    ],
  },
  {
    name:        "find-competitors",
    displayName: "Find Competitors",
    description: "Web research for competitors + a positioned comparison table (price, target user, moat). Caches results in NovaMemory.",
    category:    "research",
    capability:  "canResearch",
    recommendedTools: ["research.web", "memory.write"],
    promptTemplate: [
      "Research competitors for the project's idea using the web research tool.",
      "Return a markdown table with columns: name | URL | pricing | target user | strongest feature | weakest gap.",
      "Aim for 5-10 competitors. Skip vague aggregators.",
      "After the table, name the 2 closest threats and 1 underserved gap we can own.",
      "{{geoFilter}}",
    ].join("\n"),
    argSchema: [
      { name: "geoFilter", label: "Geography filter (optional)", type: "string", placeholder: "e.g. focus on our first market only" },
    ],
  },
  {
    name:        "prompts-for-cursor",
    displayName: "Prompts for Cursor",
    description: "Generate a copy-paste prompt pack tuned for Cursor IDE — assumes the agent can read the workspace and run terminal commands.",
    category:    "prompts",
    recommendedTools: ["prompts.regenerate"],
    promptTemplate: [
      "Call prompts.regenerate with this Cursor-tuned context override:",
      "- Each prompt assumes Cursor's @-mention file context is available.",
      "- Tell the agent to read existing files first via @ before writing new ones.",
      "- Prefer 'Apply changes' style — explicit file paths + diffs.",
      "- Include 'Test plan' as a bullet list at the end of every prompt.",
      "{{extra}}",
    ].join("\n"),
    argSchema: [
      { name: "extra", label: "Extra Cursor context", type: "text", placeholder: "e.g. user is on Cursor 0.43 with claude-sonnet model" },
    ],
  },
  {
    name:        "prompts-for-claude-code",
    displayName: "Prompts for Claude Code",
    description: "Generate a prompt pack tuned for Claude Code CLI — assumes Bash / Read / Edit / Write tools and TodoWrite for tracking.",
    category:    "prompts",
    recommendedTools: ["prompts.regenerate"],
    promptTemplate: [
      "Call prompts.regenerate with this Claude-Code-tuned context override:",
      "- Assume Bash, Read, Edit, Write, Grep, Glob, TodoWrite tools.",
      "- Each prompt should start by reading the relevant file with the Read tool, not by guessing.",
      "- Use TodoWrite to break multi-step prompts into trackable steps.",
      "- Stage commits explicitly with `git add <file>` (never `git add -A`).",
      "{{extra}}",
    ].join("\n"),
    argSchema: [
      { name: "extra", label: "Extra Claude Code context", type: "text", placeholder: "e.g. running on macOS with zsh" },
    ],
  },
]
