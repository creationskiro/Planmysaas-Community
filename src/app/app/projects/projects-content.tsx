import Link from "next/link"
import {
  FolderKanban, Zap, Clock, Search, Network,
  Milestone, Wand2, Code2, CheckCircle2,
} from "lucide-react"
import { ProjectCardMenu } from "@/components/shared/project-card-menu"
import { StarButton } from "@/components/shared/star-button"
import { ProjectGridSorted } from "./project-grid-sorted"
import { db } from "@/lib/db"

import { getUser } from "@/lib/auth"
import { PageHeader } from "@/components/layout/page-header"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { getWorkspaceWithMembers, getWorkspaceProjects } from "@/lib/cache"
import { ArchivedProjectsSection } from "./archived-section"
import { NewProjectButton } from "./new-project-button"
import { DemoExampleStrip } from "@/components/onboarding/DemoExampleStrip"

const ACCENT = "#FF7A00"

const typeColor: Record<string, string> = {
  "web-app":    ACCENT,
  "mobile-app": ACCENT,
  "api":        ACCENT,
  "saas":       ACCENT,
  "desktop":    ACCENT,
}

function timeAgo(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return "just now"
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

/* ── Pipeline stage tracker ── */
const STAGE_COLOR = "var(--fg-tertiary)"
const PIPELINE_STAGES = [
  { key: "researchRuns",              label: "Research", icon: Search,      color: STAGE_COLOR },
  { key: "architectureVersions",      label: "Architecture", icon: Network, color: STAGE_COLOR },
  { key: "featureSpecVersions",       label: "Features", icon: Zap,        color: STAGE_COLOR },
  { key: "technicalDesignVersions",   label: "Tech Design", icon: Code2,   color: STAGE_COLOR },
  { key: "phasePlanVersions",         label: "Phases", icon: Milestone,    color: STAGE_COLOR },
  { key: "promptPacks",              label: "Prompts", icon: Wand2,        color: STAGE_COLOR },
] as const

function PipelineBar({ counts }: { counts: Record<string, number> }) {
  const done = PIPELINE_STAGES.filter(s => (counts[s.key] ?? 0) > 0).length
  const pct = Math.round((done / PIPELINE_STAGES.length) * 100)
  
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {/* Progress bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ flex: 1, height: 4, backgroundColor: "var(--border)", borderRadius: 99, overflow: "hidden" }}>
          <div style={{
            height: "100%", width: `${pct}%`,
            backgroundColor: done === PIPELINE_STAGES.length ? "var(--success)" : "var(--fg-tertiary)",
            borderRadius: 99, transition: "width 0.3s ease",
          }} />
        </div>
        <span style={{ fontSize: 10, fontWeight: 700, color: done === PIPELINE_STAGES.length ? "var(--success)" : "var(--muted-fg)", flexShrink: 0 }}>
          {done}/{PIPELINE_STAGES.length}
        </span>
      </div>
      {/* Stage dots */}
      <div style={{ display: "flex", gap: 3 }}>
        {PIPELINE_STAGES.map(s => {
          const isDone = (counts[s.key] ?? 0) > 0
          return (
            <div
              key={s.key}
              title={`${s.label}: ${isDone ? "Done" : "Not started"}`}
              style={{
                width: 18, height: 18, borderRadius: 5,
                backgroundColor: isDone ? `${s.color}15` : "var(--muted)",
                border: `1px solid ${isDone ? `${s.color}30` : "transparent"}`,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              {isDone ? (
                <CheckCircle2 style={{ width: 9, height: 9, color: s.color }} />
              ) : (
                <div style={{ width: 4, height: 4, borderRadius: "50%", backgroundColor: "var(--border)" }} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export async function ProjectsContent() {
  const { dbUser } = await getUser()
  // getActiveWorkspaceId now resolves + access-checks internally and falls
  // back to the user's oldest workspace — no need for a second findFirst.
  const activeWorkspaceId = await getActiveWorkspaceId()

  let workspace = activeWorkspaceId
    ? await getWorkspaceWithMembers(activeWorkspaceId)
    : null

  if (!workspace) {
    // Fallback for users who lost their workspace somehow. The workspace is
    // recreated so the app works and shows the account's existing balance;
    // rendering a page must never grant credits. This used to hand out a fresh 100-credit "signup"
    // bonus every time a user without a workspace opened this page — delete
    // the workspace, reload, collect another 100.
    const created = await db.workspace.create({
      data: {
        name: "My Workspace",
        slug: `ws-${dbUser.id.slice(-6)}`,
        ownerId: dbUser.id,
      },
      select: { id: true, name: true, ownerId: true, members: { select: { userId: true, role: true } } },
    })
    workspace = created
  }

  if (!workspace) return null

  const isOwner = workspace.ownerId === dbUser.id
  const currentMember = (workspace.members as any[])?.find(m => m.userId === dbUser.id)
  const role = isOwner ? "owner" : (currentMember?.role ?? "viewer")
  const canSeeAll = role === "owner" || role === "admin"
  const canCreate = isOwner || role === "admin"
  const allProjects = await getWorkspaceProjects(workspace.id, dbUser.id, canSeeAll)

  const activeProjects = allProjects.filter(p => p.status !== "archived")
  const archivedProjects = allProjects.filter(p => p.status === "archived")

  return (
    <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", backgroundColor: "var(--bg)" }}>
      <PageHeader
        title="Projects"
        description={`${activeProjects.length} project${activeProjects.length !== 1 ? "s" : ""} in ${workspace.name}`}
        action={
          canCreate ? (
            <NewProjectButton label="New Project" />
          ) : (
            <span style={{ fontSize: 11, padding: "4px 10px", borderRadius: 99, fontWeight: 600, backgroundColor: "var(--muted)", color: "var(--muted-fg)", border: "1px solid var(--border)" }}>
              Viewer · Read only
            </span>
          )
        }
      />

      <div className="app-page-body" style={{ gap: 0 }}>
        <DemoExampleStrip />
        {activeProjects.length === 0 && archivedProjects.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 400, gap: 16 }}>
            <div style={{
              width: 56, height: 56, borderRadius: 16,
              backgroundColor: "var(--muted)", border: "1px solid var(--border)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <FolderKanban style={{ width: 24, height: 24, color: "var(--fg-tertiary)" }} />
            </div>
            <div style={{ textAlign: "center" }}>
              <h3 style={{ fontSize: 16, fontWeight: 600, color: "var(--fg)", marginBottom: 6 }}>
                {canCreate ? "No projects yet" : "No projects assigned"}
              </h3>
              <p style={{ fontSize: 13, color: "var(--muted-fg)", marginBottom: 20 }}>
                {canCreate
                  ? "Create your first SaaS blueprint to get started."
                  : "You don't have access to any projects in this workspace yet. Contact an owner or admin."}
              </p>
              {canCreate && <NewProjectButton label="Create Project" />}
            </div>
          </div>
        ) : (
          <>
            {/* Active projects grid */}
            {activeProjects.length > 0 && (
              <ProjectGridSorted projectIds={activeProjects.map(p => p.id)}>
                {activeProjects.map((project) => {
                  const pc = typeColor[project.projectType ?? "saas"] ?? ACCENT
                  const lastEvent = project.buildEvents?.[0]
                  const pipelineDone = PIPELINE_STAGES.filter(s => (project._count[s.key] ?? 0) > 0).length
                  const allDone = pipelineDone === PIPELINE_STAGES.length

                  return (
                    <div
                      key={project.id}
                      className="card-hover"
                      style={{
                        position: "relative", padding: "20px 22px",
                        backgroundColor: "var(--card)", border: "1px solid var(--border)",
                        borderRadius: 12, cursor: "pointer", boxShadow: "var(--shadow-xs)",
                        display: "flex", flexDirection: "column", gap: 14,
                      }}
                    >
                      <Link
                        href={`/app/projects/${project.id}/overview`}
                        style={{
                          textDecoration: "none", display: "block",
                          position: "absolute", inset: 0, borderRadius: 12,
                        }}
                        aria-label={`Open ${project.name}`}
                      />

                      {/* Header: icon + name + menu */}
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", position: "relative", pointerEvents: "none" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{
                            width: 36, height: 36, borderRadius: 10,
                            backgroundColor: "var(--muted)", border: "1px solid var(--border)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            flexShrink: 0,
                          }}>
                            <Zap style={{ width: 16, height: 16, color: "var(--fg-secondary)" }} />
                          </div>
                          <div>
                            <h3 style={{ fontSize: 14, fontWeight: 600, color: "var(--fg)", marginBottom: 2 }}>{project.name}</h3>
                            <p style={{ fontSize: 11, color: "var(--muted-fg)" }}>{project.category ?? "SaaS"}</p>
                          </div>
                        </div>
                        <div style={{ pointerEvents: "auto", display: "flex", alignItems: "center", gap: 2 }}>
                          <StarButton projectId={project.id} />
                          <ProjectCardMenu projectId={project.id} projectName={project.name} />
                        </div>
                      </div>

                      {/* Pipeline progress bar */}
                      <div style={{ position: "relative", pointerEvents: "none" }}>
                        <PipelineBar counts={project._count} />
                      </div>

                      {/* Footer: status + last activity */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, position: "relative", pointerEvents: "none" }}>
                        {/* Status badge */}
                        <span style={{
                          fontSize: 10, fontWeight: 700, padding: "2px 8px",
                          borderRadius: 99,
                          backgroundColor: allDone ? "var(--success-muted)" : `${pc}10`,
                          border: `1px solid ${allDone ? "var(--success)" : `${pc}25`}`,
                          color: allDone ? "var(--success)" : pc,
                        }}>
                          {allDone ? "Pipeline Complete" : `${pipelineDone}/${PIPELINE_STAGES.length} stages`}
                        </span>

                        {/* Last activity */}
                        <span style={{ fontSize: 10, color: "var(--muted-fg)", display: "flex", alignItems: "center", gap: 3 }}>
                          <Clock style={{ width: 9, height: 9 }} />
                          {lastEvent ? timeAgo(lastEvent.createdAt) : timeAgo(project.updatedAt)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </ProjectGridSorted>
            )}

            {activeProjects.length === 0 && archivedProjects.length > 0 && (
              <div style={{
                display: "flex", flexDirection: "column", alignItems: "center",
                justifyContent: "center", minHeight: 200, gap: 12,
              }}>
                <FolderKanban style={{ width: 20, height: 20, color: "var(--muted-fg)" }} />
                <p style={{ fontSize: 13, color: "var(--muted-fg)" }}>No active projects. Check the archive below.</p>
              </div>
            )}

            {/* Archived projects section */}
            {archivedProjects.length > 0 && (
              <ArchivedProjectsSection
                projects={archivedProjects.map(p => ({
                  id: p.id, name: p.name, category: p.category,
                  projectType: p.projectType, updatedAt: String(p.updatedAt),
                }))}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}
