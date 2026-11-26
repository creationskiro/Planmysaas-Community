/**
 * Which version of a blueprint artifact is "current" — one rule, everywhere.
 *
 * Every artifact is versioned and old versions are never retired, so "the
 * architecture" means nothing until a reader says which version. Readers used
 * three different answers:
 *
 *   - `where: { status: "active" }, take: 1` with no orderBy — Postgres returns
 *     whichever active row it finds first, usually the OLDEST, because nothing
 *     ever demotes a superseded version.
 *   - `orderBy: { createdAt: "desc" }, take: 1` with no status filter — the
 *     newest row even when it is a failed run, an in-flight draft, or a draft
 *     the critic's auto-refine wrote with a weaker generator.
 *   - live statuses, newest first — correct, but used by only two readers.
 *
 * So one stage planned against architecture v2 while the next read v3 and the
 * export showed a draft. The phase plan of the "Stode" blueprint names modules
 * that exist in no architecture the founder can see; this is how.
 *
 * The rule: the newest version whose status is live AND that actually has
 * content. It is the same rule the dependency gate uses
 * (snapshotProjectStages), so a stage can never be "complete" by one rule and
 * read as something else by another.
 *
 * Use as a Prisma relation filter:
 *   architectureVersions: { ...CURRENT.architecture, include: { nodes: true } }
 * or as a findFirst argument:
 *   db.architectureVersion.findFirst({ where: { projectId, ...CURRENT.architecture.where }, orderBy: CURRENT.architecture.orderBy })
 */

/** Statuses a writer sets once a version is finished. "draft", "generating",
 *  "failed" and "superseded" are never current. */
export const LIVE_STATUSES: string[] = ["active", "complete", "completed"]

const newest = { createdAt: "desc" as const }
const live = () => ({ in: [...LIVE_STATUSES] })

export const CURRENT = {
  architecture: { where: { status: live(), nodes: { some: {} } },      orderBy: newest, take: 1 },
  features:     { where: { status: live(), specs: { some: {} } },      orderBy: newest, take: 1 },
  techDesign:   { where: { status: live(), dataModels: { some: {} } }, orderBy: newest, take: 1 },
  phases:       { where: { status: live(), phases: { some: {} } },     orderBy: newest, take: 1 },
  frontend:     { where: { status: live(), routes: { some: {} } },     orderBy: newest, take: 1 },
}
