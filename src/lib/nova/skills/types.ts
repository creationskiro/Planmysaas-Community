/**
 * Nova v3 §11 Skills Library — type contracts.
 *
 * A skill = a named, parameterized prompt + recommended toolset, stored
 * as a NovaSkill row. Runs via the Nova chat agent loop with `/skill <name>`.
 */

export type SkillArgType = "string" | "text"

export interface SkillArg {
  name:         string
  label:        string
  type:         SkillArgType
  required?:    boolean
  placeholder?: string
  default?:     string
}

export interface SkillSeed {
  name:             string
  displayName:      string
  description:      string
  category:         "validate" | "ship" | "audit" | "research" | "prompts" | "general"
  promptTemplate:   string                // {{argName}} placeholders
  argSchema?:       SkillArg[]
  recommendedTools: string[]              // informational; not enforced yet
  capability?:      "canRunAI" | "canResearch" | "canRead"
}

export interface SkillRunInput {
  skillName: string
  args?:     Record<string, string>
}

export interface SkillRunResolved {
  skillId:          string
  name:             string
  displayName:      string
  finalPrompt:      string
  recommendedTools: string[]
  capability:       string
}
