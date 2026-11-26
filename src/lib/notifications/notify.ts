import { db } from "@/lib/db"

/**
 * Create an in-app notification for a user.
 * Fire-and-forget — never throws, never blocks the caller.
 */
export function notify(
  userId: string,
  type: string,
  title: string,
  body?: string,
  meta?: Record<string, any>,
) {
  return db.notification.create({
    data: { userId, type, title, body, meta: meta ?? undefined },
  }).catch((err) => {
    console.error("[notify]", err?.message)
  })
}

// ─── Pre-built notification templates ───────────────────────────────────────

export function notifyResearchComplete(userId: string, projectName: string, projectId: string) {
  return notify(userId, "research_complete",
    "Research completed",
    `Market research for "${projectName}" is ready to review.`,
    { projectId },
  )
}

export function notifyArchitectureGenerated(userId: string, projectName: string, projectId: string, nodeCount?: number) {
  return notify(userId, "architecture_generated",
    "Architecture generated",
    `System architecture for "${projectName}" is ready${nodeCount ? ` with ${nodeCount} modules` : ""}.`,
    { projectId, nodeCount },
  )
}

export function notifyFeaturesGenerated(userId: string, projectName: string, projectId: string, specCount?: number) {
  return notify(userId, "features_generated",
    "Feature specs generated",
    `${specCount ?? "Feature"} specs for "${projectName}" are ready.`,
    { projectId, specCount },
  )
}

export function notifyPhasesGenerated(userId: string, projectName: string, projectId: string, phaseCount?: number) {
  return notify(userId, "phases_generated",
    "Phase plan generated",
    `${phaseCount ?? ""} development phases for "${projectName}" are ready.`,
    { projectId, phaseCount },
  )
}

export function notifyTechDesignGenerated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "technical_design_generated",
    "Technical design generated",
    `Technical design for "${projectName}" is ready to review.`,
    { projectId },
  )
}

export function notifyPromptsGenerated(userId: string, projectName: string, projectId: string, promptCount?: number) {
  return notify(userId, "prompts_generated",
    "Prompt pack generated",
    `${promptCount ?? ""} AI prompts for "${projectName}" are ready to use.`,
    { projectId, promptCount },
  )
}

export function notifyFrontendBlueprintGenerated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "frontend_blueprint_generated",
    "Frontend blueprint generated",
    `Frontend blueprint for "${projectName}" is ready.`,
    { projectId },
  )
}

export function notifyAutopilotComplete(userId: string, projectName: string, projectId: string) {
  return notify(userId, "autopilot_complete",
    "Full blueprint ready",
    `All stages for "${projectName}" are complete — architecture, features, phases, prompts, and more.`,
    { projectId },
  )
}

export function notifyAutopilotFailed(userId: string, projectName: string, projectId: string, error?: string) {
  return notify(userId, "autopilot_failed",
    "Generation failed",
    `Something went wrong while generating "${projectName}"${error ? `: ${error}` : ". Please try again."}`,
    { projectId },
  )
}

export function notifyGenerationComplete(userId: string, projectName: string, projectId: string) {
  return notify(userId, "generation_complete",
    "Blueprint generated",
    `Full blueprint for "${projectName}" is ready to review.`,
    { projectId },
  )
}

export function notifyCreditsLow(userId: string, remaining: number, allowance: number) {
  return notify(userId, "credits_low",
    "Credits running low",
    `You have ${remaining} of ${allowance} credits remaining. Upgrade or wait for renewal.`,
    { remaining, allowance },
  )
}

// ─── Analysis & Validation ──────────────────────────────────────────────────

export function notifyAnalysisComplete(userId: string, projectName: string, projectId: string) {
  return notify(userId, "analysis_complete",
    "Analysis completed",
    `Business analysis for "${projectName}" is ready to review.`,
    { projectId },
  )
}

export function notifyIdeaValidationComplete(userId: string, projectName: string, projectId: string) {
  return notify(userId, "idea_validation_complete",
    "Idea validation ready",
    `Validation results for "${projectName}" are ready.`,
    { projectId },
  )
}

// ─── Documentation & Exports ────────────────────────────────────────────────

export function notifyDocumentationGenerated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "documentation_generated",
    "Documentation generated",
    `Documentation for "${projectName}" is ready to review.`,
    { projectId },
  )
}

export function notifyExportCreated(userId: string, projectName: string, projectId: string, format?: string) {
  return notify(userId, "export_created",
    "Export ready",
    `${format ? format.toUpperCase() + " export" : "Export"} for "${projectName}" is ready to download.`,
    { projectId, format },
  )
}

// ─── Frameworks (Decisions, Initiatives, Event Flows, Release Planning) ─────

export function notifyDecisionsGenerated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "decisions_generated",
    "Architecture decisions ready",
    `Architecture decisions for "${projectName}" have been generated.`,
    { projectId },
  )
}

export function notifyInitiativesGenerated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "initiatives_generated",
    "Strategic initiatives ready",
    `Strategic initiatives for "${projectName}" have been generated.`,
    { projectId },
  )
}

export function notifyEventFlowsGenerated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "event_flows_generated",
    "Event flows generated",
    `Event flow definitions for "${projectName}" are ready.`,
    { projectId },
  )
}

export function notifyReleasePlanGenerated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "release_plan_generated",
    "Release plan ready",
    `Release plan for "${projectName}" has been generated.`,
    { projectId },
  )
}

// ─── Project & Team ─────────────────────────────────────────────────────────

export function notifyProjectCreated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "project_created",
    "Project created",
    `"${projectName}" is ready — start by describing your idea.`,
    { projectId },
  )
}

export function notifyTeamInviteSent(userId: string, email: string) {
  return notify(userId, "team_invite_sent",
    "Invite sent",
    `Team invite sent to ${email}.`,
    { email },
  )
}

export function notifyTeamMemberJoined(userId: string, memberName: string) {
  return notify(userId, "team_member_joined",
    "New team member",
    `${memberName} joined your workspace.`,
    { memberName },
  )
}

// ─── Tracking (Bugs, Improvements, Change Requests) ────────────────────────

export function notifyBugReported(userId: string, projectName: string, projectId: string, bugTitle: string) {
  return notify(userId, "bug_reported",
    "Bug reported",
    `New bug in "${projectName}": ${bugTitle}`,
    { projectId },
  )
}

export function notifyImprovementSuggested(userId: string, projectName: string, projectId: string) {
  return notify(userId, "improvement_suggested",
    "Improvement suggested",
    `New improvement suggestion for "${projectName}".`,
    { projectId },
  )
}

export function notifyChangeRequestCreated(userId: string, projectName: string, projectId: string) {
  return notify(userId, "change_request_created",
    "Change request created",
    `New change request for "${projectName}".`,
    { projectId },
  )
}
