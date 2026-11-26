import { cache } from "react"
import { unstable_cache } from "next/cache"
import { db } from "@/lib/db"

// ─────────────────────────────────────────────────────────────────
// REQUEST-LEVEL CACHE (React.cache)
// Deduplicates within a single render: layout + page + metadata
// share one DB call instead of making 3 identical calls
// ─────────────────────────────────────────────────────────────────

/**
 * Get a project by ID — deduplicated per-request.
 */
export const getProject = cache(async (id: string) => {
  return db.project.findUnique({
    where: { id },
    select: {
      id: true, name: true, slug: true, category: true, projectType: true,
      status: true, description: true, targetAudience: true, businessModel: true,
      targetPlatform: true, techStack: true, designDirection: true,
      createdAt: true, updatedAt: true, workspaceId: true,
    },
  })
})

/**
 * Get minimal project info (name only) — for layout/headers.
 */
export const getProjectName = cache(async (id: string) => {
  return db.project.findUnique({
    where: { id },
    select: { name: true },
  })
})

/**
 * Get workspace with member check — deduplicated per-request.
 */
export const getWorkspaceWithMembers = cache(async (workspaceId: string) => {
  return db.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true, name: true, ownerId: true,
      members: { select: { userId: true, role: true } },
    },
  })
})

// ─────────────────────────────────────────────────────────────────
// CROSS-REQUEST CACHE (unstable_cache)
// Scoped by workspaceId AND user capability (owner/admin vs scoped member).
// ─────────────────────────────────────────────────────────────────

/**
 * Dashboard stats — cached 30s, revalidated when projects change.
 */
export const getDashboardStats = (workspaceId: string, userId: string, canSeeAll: boolean) =>
  unstable_cache(
    async () => {
      const filter = {
        workspaceId,
        ...(canSeeAll ? {} : { members: { some: { userId } } }),
      }

      const [projectCount, researchCount, exportCount, versionCount] = await Promise.all([
        db.project.count({ where: filter }),
        db.researchRun.count({ where: { project: filter } }),
        db.exportBundle.count({ where: { project: filter } }).catch(() => 0),
        db.productVersion.count({ where: { project: filter } }).catch(() => 0),
      ])

      return { projectCount, researchCount, exportCount, versionCount }
    },
    [`dashboard-stats-${workspaceId}-${canSeeAll ? "all" : userId}`],
    { revalidate: 30 }
  )()

/**
 * Recent projects — cached 15s.
 */
export const getRecentProjects = (workspaceId: string, userId: string, canSeeAll: boolean) =>
  unstable_cache(
    async () => {
      const filter = {
        workspaceId,
        ...(canSeeAll ? {} : { members: { some: { userId } } }),
      }

      return db.project.findMany({
        where: filter,
        orderBy: { updatedAt: "desc" },
        take: 4,
        select: {
          id: true, name: true, description: true, updatedAt: true, category: true,
          _count: { select: { researchRuns: true } },
        },
      })
    },
    [`recent-projects-${workspaceId}-${canSeeAll ? "all" : userId}`],
    { revalidate: 15 }
  )()

/**
 * Recent build activity — cached 10s.
 */
export const getRecentActivity = (workspaceId: string, userId: string, canSeeAll: boolean) =>
  unstable_cache(
    async () => {
      const filter = {
        workspaceId,
        ...(canSeeAll ? {} : { members: { some: { userId } } }),
      }

      return db.buildEvent.findMany({
        where: { project: filter },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true, type: true, status: true, createdAt: true,
          project: { select: { id: true, name: true } },
        },
      })
    },
    [`recent-activity-${workspaceId}-${canSeeAll ? "all" : userId}`],
    { revalidate: 10 }
  )()

/**
 * All projects for a workspace — cached 15s.
 */
export const getWorkspaceProjects = (workspaceId: string, userId: string, canSeeAll: boolean) =>
  unstable_cache(
    async () => {
      const filter = {
        workspaceId,
        ...(canSeeAll ? {} : { members: { some: { userId } } }),
      }

      return db.project.findMany({
        where: filter,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true, name: true, description: true, category: true,
          projectType: true, status: true, updatedAt: true, createdAt: true,
          _count: {
            select: {
              featureSpecVersions: true,
              architectureVersions: true,
              researchRuns: true,
              phasePlanVersions: true,
              promptPacks: true,
              technicalDesignVersions: true,
            },
          },
          buildEvents: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { type: true, status: true, createdAt: true },
          },
        },
      })
    },
    [`workspace-projects-${workspaceId}-${canSeeAll ? "all" : userId}`],
    { revalidate: 15 }
  )()
