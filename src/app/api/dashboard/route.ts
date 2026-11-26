import { NextResponse } from "next/server"
import { getUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import {
  getWorkspaceWithMembers,
  getDashboardStats,
  getRecentProjects,
  getRecentActivity,
  getWorkspaceProjects,
} from "@/lib/cache"
import { PLANS, type PlanId } from "@/lib/credits/plans"

/* ─────────────────────────────────────────────────────────────
 * GET /api/dashboard
 * Returns the full dashboard payload used by dashboard-client.tsx:
 * core stats, credits, velocity, streak, pipeline bottleneck, team,
 * spend breakdown, checklist, docs, and recent lists.
 * ───────────────────────────────────────────────────────────── */

export async function GET() {
  try {
    const { dbUser } = await getUser()
    const userId = dbUser.id
    // getActiveWorkspaceId now handles authz + fallback-to-oldest-workspace
    // internally, so this id is always one the caller legitimately belongs
    // to (or null when they have no workspace at all). Closes the P0-2
    // cross-tenant leak where a tampered cookie leaked workspace credits.
    const activeWorkspaceId = await getActiveWorkspaceId()
    if (!activeWorkspaceId) {
      return NextResponse.json({ error: "No workspace" }, { status: 404 })
    }

    const workspace = await getWorkspaceWithMembers(activeWorkspaceId)
    if (!workspace) {
      return NextResponse.json({ error: "No workspace" }, { status: 404 })
    }

    const isWorkspaceOwner = workspace.ownerId === userId
    const currentMember = (workspace.members as any[])?.find(m => m.userId === userId)
    if (!isWorkspaceOwner && !currentMember) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const role = isWorkspaceOwner ? "owner" : (currentMember?.role ?? "viewer")
    const canSeeAll = role === "owner" || role === "admin"
    const isOwner = isWorkspaceOwner
    const workspaceId = workspace.id

    /* ── Full workspace; credits are the owning ACCOUNT's (lib/billing/account.ts) ── */
    const fullWorkspace = await db.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        name: true,
        createdAt: true,
        owner: { select: { credits: true, lifetimeCredits: true, lifetimeSpent: true, creditsResetAt: true } },
      },
    })

    /* ── Subscription (plan metadata) ── */
    const subscription = await db.subscription.findUnique({
      where: { userId: workspace.ownerId }, // the account's (lib/billing/account.ts)
      select: {
        plan: true,
        status: true,
        currentPeriodEnd: true,
        cancelAtPeriodEnd: true,
        gateway: true,
      },
    })

    // Same entitlement rule as /app/billing: only trust subscription.plan
    // when the subscription is in a "good" status. Otherwise fall back to
    // free — workspace.plan can drift (abandoned checkout, canceled sub
    // whose downgrade never fired) and must never be shown on its own.
    const VALID_SUB_STATUSES = ["active", "trialing", "past_due"]
    const hasValidSub = !!subscription && VALID_SUB_STATUSES.includes(subscription.status)
    const planId: PlanId = (hasValidSub && subscription?.plan
      ? (["free", "starter", "pro", "team"].includes(subscription.plan.toLowerCase())
          ? (subscription.plan.toLowerCase() as PlanId)
          : "free")
      : "free")
    const planConfig = PLANS[planId] || PLANS.free

    /* ── Core stats + lists (all cached 10-30s) ── */
    const [stats, recentProjects, recentActivity, allProjects] = await Promise.all([
      getDashboardStats(workspaceId, userId, canSeeAll),
      getRecentProjects(workspaceId, userId, canSeeAll),
      getRecentActivity(workspaceId, userId, canSeeAll),
      getWorkspaceProjects(workspaceId, userId, canSeeAll),
    ])

    const projectFilter = canSeeAll
      ? { workspaceId }
      : { workspaceId, members: { some: { userId } } }

    /* ── Credit ledger (last 30 days) ── */
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 3600 * 1000)
    const ledger = await db.creditLedger.findMany({
      where: { workspaceId, createdAt: { gte: thirtyDaysAgo } },
      select: { delta: true, reason: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    })

    // Daily spend series (30 days, zero-filled)
    const spendByDay: Record<string, number> = {}
    for (let i = 0; i < 30; i++) {
      const d = new Date(Date.now() - i * 24 * 3600 * 1000)
      spendByDay[d.toISOString().slice(0, 10)] = 0
    }
    for (const e of ledger) {
      if (e.delta < 0 && e.reason.startsWith("charge:")) {
        const key = new Date(e.createdAt).toISOString().slice(0, 10)
        if (key in spendByDay) spendByDay[key] += Math.abs(e.delta)
      }
    }
    const spendSeries = Object.entries(spendByDay)
      .map(([date, spend]) => ({ date, spend }))
      .sort((a, b) => a.date.localeCompare(b.date))

    // Top spend categories from "charge:<action>" reasons
    const spendByAction: Record<string, number> = {}
    for (const e of ledger) {
      if (e.delta < 0 && e.reason.startsWith("charge:")) {
        const action = e.reason.slice(7)
        spendByAction[action] = (spendByAction[action] || 0) + Math.abs(e.delta)
      }
    }
    const topActions = Object.entries(spendByAction)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([action, spend]) => ({ action, spend }))
    const totalSpend30d = spendSeries.reduce((s, d) => s + d.spend, 0)

    /* ── Velocity (this week vs last week) ── */
    const now = Date.now()
    const ONE_WEEK = 7 * 24 * 3600 * 1000

    const [projectsThisWeek, projectsLastWeek, eventsThisWeek, eventsLastWeek] = await Promise.all([
      db.project.count({ where: { ...projectFilter, createdAt: { gte: new Date(now - ONE_WEEK) } } }),
      db.project.count({
        where: {
          ...projectFilter,
          createdAt: { gte: new Date(now - 2 * ONE_WEEK), lt: new Date(now - ONE_WEEK) },
        },
      }),
      db.buildEvent.count({
        where: { project: projectFilter, createdAt: { gte: new Date(now - ONE_WEEK) } },
      }),
      db.buildEvent.count({
        where: {
          project: projectFilter,
          createdAt: { gte: new Date(now - 2 * ONE_WEEK), lt: new Date(now - ONE_WEEK) },
        },
      }),
    ])

    /* ── Build streak (consecutive active days, skip today if no events) ── */
    const sixtyDaysAgo = new Date(now - 60 * 24 * 3600 * 1000)
    const recentEvents = await db.buildEvent.findMany({
      where: { project: projectFilter, createdAt: { gte: sixtyDaysAgo } },
      select: { createdAt: true },
    })
    const activeDays = new Set(
      recentEvents.map(e => new Date(e.createdAt).toISOString().slice(0, 10))
    )
    let streak = 0
    for (let i = 0; i < 60; i++) {
      const day = new Date(now - i * 24 * 3600 * 1000).toISOString().slice(0, 10)
      if (activeDays.has(day)) streak++
      else if (i > 0) break
    }

    /* ── Pipeline bottleneck (stage most projects are missing) ── */
    const PIPELINE_KEYS = [
      "researchRuns",
      "architectureVersions",
      "featureSpecVersions",
      "technicalDesignVersions",
      "phasePlanVersions",
      "promptPacks",
    ] as const
    const activeProjectsForAnalysis = (allProjects || []).filter((p: any) => p.status !== "archived")
    const bottleneck = activeProjectsForAnalysis.length > 0
      ? PIPELINE_KEYS.map(k => {
          const missing = activeProjectsForAnalysis.filter((p: any) => (p._count?.[k] ?? 0) === 0).length
          return { stage: k, missing, total: activeProjectsForAnalysis.length }
        }).sort((a, b) => b.missing - a.missing)[0]
      : null

    /* ── Team members ──
     * Only workspace owner or admin members can see member activity/details.
     * Regular members (editor/viewer) get the count but no per-member data —
     * keeps the frontend shape stable (team.members always exists). */
    let viewerIsAdmin = false
    if (!isWorkspaceOwner) {
      const viewerMembership = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { role: true },
      }).catch(() => null)
      viewerIsAdmin = (viewerMembership?.role ?? "").toLowerCase() === "admin"
    }
    const canSeeMemberActivity = isWorkspaceOwner || viewerIsAdmin

    const members = canSeeMemberActivity
      ? await db.workspaceMember.findMany({
          where: { workspaceId },
          select: {
            role: true,
            user: { select: { id: true, name: true, email: true, avatarUrl: true } },
          },
        })
      : []
    const memberCount = canSeeMemberActivity
      ? members.length
      : await db.workspaceMember.count({ where: { workspaceId } })

    /* ── Docs + prompt packs ── */
    const [docCount, recentDocCount, promptPackCount] = await Promise.all([
      db.document.count({ where: { project: projectFilter } }).catch(() => 0),
      db.document.count({
        where: { project: projectFilter, createdAt: { gte: new Date(now - ONE_WEEK) } },
      }).catch(() => 0),
      db.promptPack.count({ where: { project: projectFilter } }).catch(() => 0),
    ])

    /* ── Feedback counts ── */
    const [feedbackCount, bugCount] = await Promise.all([
      db.feedbackItem.count({ where: { project: projectFilter } }).catch(() => 0),
      db.bugReport.count({ where: { project: projectFilter } }).catch(() => 0),
    ])

    /* ── Checklist progress ── */
    const [checklistTotal, checklistDone] = await Promise.all([
      db.checklistItem.count({ where: { project: projectFilter } }).catch(() => 0),
      db.checklistItem.count({ where: { project: projectFilter, checked: true } }).catch(() => 0),
    ])

    return NextResponse.json({
      userId,
      userName: dbUser.name ?? dbUser.email?.split("@")[0] ?? "there",
      currentUserRole: role,
      canCreateProjects: canSeeAll,
      isOwner,
      workspace: {
        id: workspaceId,
        name: fullWorkspace?.name ?? workspace.name,
        createdAt: fullWorkspace?.createdAt,
      },
      plan: {
        id: planId,
        label: planConfig.label,
        creditsPerCycle: planConfig.creditsPerCycle,
        priceMonthly: planConfig.priceMonthly,
      },
      credits: {
        current: fullWorkspace?.owner.credits ?? 0,
        allowance: planConfig.creditsPerCycle,
        lifetimeGranted: fullWorkspace?.owner.lifetimeCredits ?? 0,
        lifetimeSpent: fullWorkspace?.owner.lifetimeSpent ?? 0,
        resetAt: fullWorkspace?.owner.creditsResetAt ?? null,
        spend30d: totalSpend30d,
        spendSeries,
        topActions,
      },
      subscription: subscription
        ? {
            plan: subscription.plan,
            status: subscription.status,
            currentPeriodEnd: subscription.currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
            gateway: subscription.gateway,
          }
        : null,
      stats,
      velocity: {
        projectsThisWeek,
        projectsLastWeek,
        eventsThisWeek,
        eventsLastWeek,
      },
      streak,
      bottleneck,
      team: {
        count: memberCount,
        members: members.map(m => ({
          id: m.user.id,
          name: m.user.name,
          email: m.user.email,
          avatarUrl: m.user.avatarUrl,
          role: m.role,
        })),
      },
      docs: { total: docCount, last7Days: recentDocCount },
      promptPacks: promptPackCount,
      feedback: { feedbackCount, bugCount },
      checklist: { total: checklistTotal, done: checklistDone },
      recentProjects,
      recentActivity,
      allProjects,
    })
  } catch (e: any) {
    // Capture to observability so the admin gets an email and the error
    // shows up in /admin/errors. Include what context we have; swallow
    // capture failures so we never block the response.
    try {
      const { reportError } = await import("@/lib/observability/report")
      await reportError({
        level: "error",
        kind: "api",
        error: e,
        route: "/api/dashboard",
        method: "GET",
      })
    } catch { /* observability must never throw */ }
    return NextResponse.json({ error: e?.message ?? "Dashboard failed to load" }, { status: 500 })
  }
}
