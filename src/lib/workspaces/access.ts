// ────────────────────────────────────────────────────────────────────────────
// Workspace access resolution.
//
// Historical quirk: pre-atomic-signup users have a `Workspace` row with
// `ownerId = user.id` but NO matching `WorkspaceMember` row. Any query
// that only checks WorkspaceMember will miss their workspace — leading
// to "No workspace yet" empty states on /app/settings/api-keys, /app/team,
// etc.
//
// This module is the single source of truth for "does this user have
// access to this workspace" — it accepts both member rows AND direct
// ownership, and self-heals by creating the missing member row on first
// detection so subsequent queries use the normal membership path.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { getEffectivePlan } from "./effective-plan"

export interface WorkspaceAccess {
  workspaceId: string
  role:        string   // "owner" | "admin" | "editor" | "viewer"
  viaOwnerId:  boolean  // true when the user owns it but had no member row
}

/** Fetch every workspace the caller can access (member row OR direct owner).
 *  Auto-heals any missing WorkspaceMember rows so /app/team and other
 *  queries based on membership start working too. */
export async function listWorkspacesForUser(userId: string): Promise<{
  workspaces: { id: string; name: string; slug: string; plan: string; credits: number; role: string }[]
}> {
  const [memberships, ownedWorkspaces] = await Promise.all([
    db.workspaceMember.findMany({
      where: { userId },
      orderBy: { joinedAt: "asc" },
      select: { workspaceId: true, role: true },
    }),
    db.workspace.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, slug: true },
    }),
  ])

  const memberWsIds = new Set(memberships.map(m => m.workspaceId))

  // Self-heal — any owned workspace missing a member row gets one.
  // Sequential, not parallel, because this is a once-per-user recovery;
  // we don't need to optimise for the common case where every row is fine.
  const missingMemberFor = ownedWorkspaces.filter(w => !memberWsIds.has(w.id))
  for (const w of missingMemberFor) {
    await db.workspaceMember.upsert({
      where:  { workspaceId_userId: { workspaceId: w.id, userId } },
      update: {},
      create: { workspaceId: w.id, userId, role: "owner" },
    }).catch(err => {
      // Unique-constraint race is fine — another request created it first.
      console.error("[workspaces/access] self-heal member upsert failed:", err?.message)
    })
    memberWsIds.add(w.id)
  }

  // Hydrate every workspace we now know about.
  const allIds = Array.from(new Set([
    ...memberships.map(m => m.workspaceId),
    ...ownedWorkspaces.map(w => w.id),
  ]))
  if (allIds.length === 0) return { workspaces: [] }

  // Plan and credits are the owning ACCOUNT's (lib/billing/account.ts).
  const wsRows = await db.workspace.findMany({
    where: { id: { in: allIds } },
    select: { id: true, name: true, slug: true, owner: { select: { plan: true, credits: true } } },
  })

  // Role priority: explicit membership role wins over "owner" fallback.
  const roleByWsId = new Map<string, string>()
  for (const w of ownedWorkspaces) roleByWsId.set(w.id, "owner")
  for (const m of memberships)     roleByWsId.set(m.workspaceId, m.role)

  // Resolve effective plan per workspace — consults Subscription.plan and
  // self-heals drift. Keeps the rest of the UI honest about what tier the
  // user is actually on.
  const effectivePlans = await Promise.all(
    wsRows.map(w => getEffectivePlan(w.id)),
  )
  const effectiveByWsId = new Map(
    wsRows.map((w, i) => [w.id, effectivePlans[i]!.plan]),
  )

  return {
    workspaces: wsRows.map(w => ({
      id:      w.id,
      name:    w.name,
      slug:    w.slug,
      plan:    effectiveByWsId.get(w.id) ?? w.owner.plan,
      credits: w.owner.credits,
      role:    roleByWsId.get(w.id) ?? "viewer",
    })),
  }
}

/** Returns the caller's role in `workspaceId`, or null when no access.
 *  Also self-heals the member row when the caller is the workspace owner
 *  but had no member entry. */
export async function getWorkspaceAccess(
  workspaceId: string,
  userId:      string,
): Promise<WorkspaceAccess | null> {
  // Fast path: explicit membership.
  const member = await db.workspaceMember.findFirst({
    where:  { workspaceId, userId },
    select: { role: true },
  })
  if (member) return { workspaceId, role: member.role, viaOwnerId: false }

  // Fallback: direct ownership (legacy rows).
  const ws = await db.workspace.findUnique({
    where:  { id: workspaceId },
    select: { ownerId: true },
  })
  if (ws?.ownerId !== userId) return null

  // Self-heal.
  await db.workspaceMember.upsert({
    where:  { workspaceId_userId: { workspaceId, userId } },
    update: {},
    create: { workspaceId, userId, role: "owner" },
  }).catch(err => {
    console.error("[workspaces/access] self-heal member upsert failed:", err?.message)
  })

  return { workspaceId, role: "owner", viaOwnerId: true }
}
