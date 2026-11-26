/**
 * Project Blueprint completion email notifier.
 * ─────────────────────────────────────────────────────────────────────────────
 * Dispatches a transactional email when a full automated blueprint generation
 * completes (Autopilot / Generate All).
 *
 * Negative constraint: Must NEVER be triggered when a founder manually generates
 * individual stages one by one.
 */

import { db } from "@/lib/db"
import { APP_URL } from "@/lib/edition"

export interface SendBlueprintReadyEmailOpts {
  projectId: string
  userId?:   string
}

export async function sendBlueprintReadyEmail(opts: SendBlueprintReadyEmailOpts): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: opts.projectId },
    select: {
      id:          true,
      name:        true,
      description: true,
      techStack:   true,
      workspace: {
        select: {
          id:    true,
          owner: {
            select: { id: true, email: true, name: true },
          },
        },
      },
      architectureVersions: {
        where:   { status: { in: ["active", "complete", "draft"] } },
        orderBy: { createdAt: "desc" },
        take:    1,
        select:  {
          nodes: { select: { id: true } },
        },
      },
      featureSpecVersions: {
        where:   { status: { in: ["active", "complete", "draft"] } },
        orderBy: { createdAt: "desc" },
        take:    1,
        select:  {
          specs: { select: { id: true } },
        },
      },
      phasePlanVersions: {
        where:   { status: { in: ["active", "complete", "draft"] } },
        orderBy: { createdAt: "desc" },
        take:    1,
        select:  {
          phases: { select: { id: true } },
        },
      },
      promptPacks: {
        orderBy: { createdAt: "desc" },
        take:    1,
        select:  {
          items: { select: { id: true } },
        },
      },
      frontendBlueprintVersions: {
        take:   1,
        select: { id: true },
      },
    },
  }).catch((err) => {
    console.warn(`[blueprint-notification] Failed to load project ${opts.projectId}:`, (err as Error)?.message)
    return null
  })

  if (!project) return

  // Resolve target recipient user
  let targetUser: { email: string; name: string | null } | null = null
  if (opts.userId) {
    targetUser = await db.user.findUnique({
      where:  { id: opts.userId },
      select: { email: true, name: true },
    }).catch(() => null)
  }

  if (!targetUser?.email) {
    targetUser = project.workspace?.owner ?? null
  }

  if (!targetUser?.email) {
    // No recipient email found — silently return
    return
  }

  const baseUrl = APP_URL
  const projectUrl = `${baseUrl}/app/projects/${project.id}/overview`

  const moduleCount = project.architectureVersions[0]?.nodes?.length ?? null
  const specsCount = project.featureSpecVersions[0]?.specs?.length ?? null
  const phasesCount = project.phasePlanVersions[0]?.phases?.length ?? null
  const promptsCount = project.promptPacks[0]?.items?.length ?? null
  const hasFrontendBlueprint = project.frontendBlueprintVersions.length > 0

  let techStack: string | null = null
  if (Array.isArray(project.techStack) && project.techStack.length > 0) {
    techStack = project.techStack.map(String).join(", ")
  } else if (typeof project.techStack === "string" && project.techStack.trim()) {
    techStack = project.techStack
  }

  const recipientName = targetUser.name?.split(" ")[0] ?? "there"

  // Lazy imports so cold path doesn't incur unnecessary bundle weight
  const [{ projectBlueprintReadyEmail }, { sendMail }] = await Promise.all([
    import("@/emails/project-blueprint-ready"),
    import("@/lib/email/mailer"),
  ])

  const html = projectBlueprintReadyEmail({
    recipientName,
    projectName:          project.name,
    projectSummary:       project.description,
    techStack,
    moduleCount,
    specsCount,
    phasesCount,
    promptsCount,
    hasFrontendBlueprint,
    projectUrl,
  })

  await sendMail({
    to:       targetUser.email,
    subject:  `Your SaaS blueprint is ready — ${project.name}`,
    html,
    category: "project-blueprint-ready",
  })
}
