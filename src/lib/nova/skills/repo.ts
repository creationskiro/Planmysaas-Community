/**
 * Skills repo: list / fetch / seed / resolve.
 *
 * Resolution returns the *materialised* prompt with {{args}} substituted —
 * the chat panel can drop this straight into the message stream.
 */

import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"

import { SYSTEM_SKILL_SEEDS } from "./seed"
import type { SkillArg, SkillRunResolved, SkillSeed } from "./types"

let seededOnce = false

/** Idempotent seed of system skills. Safe to call from any route. */
export async function ensureSystemSkillsSeeded(): Promise<void> {
  if (seededOnce) return
  for (const s of SYSTEM_SKILL_SEEDS) {
    await upsertSystemSkill(s)
  }
  seededOnce = true
}

async function upsertSystemSkill(s: SkillSeed): Promise<void> {
  // Compound unique key {ownerType, ownerId, name} doesn't work via Prisma's
  // upsert when ownerId is NULL, so we do find → create/update by hand.
  const existing = await db.novaSkill.findFirst({
    where: { ownerType: "system", name: s.name },
    select: { id: true },
  })
  const data = {
    displayName:      s.displayName,
    description:      s.description,
    category:         s.category,
    promptTemplate:   s.promptTemplate,
    argSchema:        (s.argSchema ?? []) as unknown as Prisma.InputJsonValue,
    recommendedTools: (s.recommendedTools ?? []) as unknown as Prisma.InputJsonValue,
    capability:       s.capability ?? "canRunAI",
  }
  if (existing) {
    await db.novaSkill.update({ where: { id: existing.id }, data })
  } else {
    await db.novaSkill.create({
      data: { ...data, name: s.name, ownerType: "system", ownerId: null },
    })
  }
}

/** List skills visible to the given workspace. System skills + workspace's own. */
export async function listSkillsForWorkspace(workspaceId: string) {
  await ensureSystemSkillsSeeded()
  return db.novaSkill.findMany({
    where: {
      enabled: true,
      OR: [
        { ownerType: "system" },
        { ownerType: "workspace", ownerId: workspaceId },
      ],
    },
    orderBy: [{ ownerType: "asc" }, { category: "asc" }, { name: "asc" }],
  })
}

/** Resolve a skill by name (workspace-scoped) and substitute args. */
export async function resolveSkill(
  workspaceId: string,
  skillName: string,
  args: Record<string, string> = {},
): Promise<{ ok: true; skill: SkillRunResolved } | { ok: false; reason: string }> {
  await ensureSystemSkillsSeeded()
  const skill = await db.novaSkill.findFirst({
    where: {
      name: skillName,
      enabled: true,
      OR: [
        { ownerType: "system" },
        { ownerType: "workspace", ownerId: workspaceId },
      ],
    },
  })
  if (!skill) return { ok: false, reason: `Skill "${skillName}" not found.` }

  const argSchema = (Array.isArray(skill.argSchema) ? skill.argSchema : []) as unknown as SkillArg[]

  const missing = argSchema.filter(a => a.required && !args[a.name]?.trim()).map(a => a.name)
  if (missing.length > 0) {
    return { ok: false, reason: `Missing required arg(s): ${missing.join(", ")}` }
  }

  let prompt = skill.promptTemplate
  for (const a of argSchema) {
    const v = args[a.name]?.trim() || a.default || ""
    prompt = prompt.split(`{{${a.name}}}`).join(v)
  }
  prompt = prompt.replace(/\{\{[^}]+\}\}/g, "").replace(/\n{3,}/g, "\n\n").trim()

  return {
    ok: true,
    skill: {
      skillId:          skill.id,
      name:             skill.name,
      displayName:      skill.displayName,
      finalPrompt:      prompt,
      recommendedTools: (Array.isArray(skill.recommendedTools) ? skill.recommendedTools : []) as string[],
      capability:       skill.capability,
    },
  }
}
