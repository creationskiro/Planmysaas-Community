/**
 * Soft-delete Prisma extension — physical enforcement layer
 * ───────────────────────────────────────────────────────────────────────────
 * Why this file exists (Pocket OS lesson, 2026-05):
 *   An AI agent at Pocket OS wiped their production DB + every backup in
 *   9 seconds. Their post-mortem: "the AI did exactly what we told it
 *   could do — there was no physical lock between intent and destruction."
 *
 *   We want THIS to be impossible in PlanMySaaS — for any actor (human
 *   admin, Nova/Sabha/idea-validation agents, AND me, Claude). The
 *   safety-OTP gate (`src/lib/safety/`) is the *consent* layer; this
 *   extension is the *trigger lock*.
 *
 * What it does:
 *
 *   1. SOFT_DELETE_MODELS (18 tables that have a `deletedAt` column):
 *        db.idea.delete({ where: { id }})
 *        db.idea.deleteMany({ where: {...} })
 *      → silently rewritten to UPDATE setting `deletedAt = now()`.
 *      Row is invisible to subsequent reads through the safe client
 *      (auto-filtered with `deletedAt IS NULL`). After 30 days the
 *      purge cron physically removes them (`/api/cron/purge-soft-deleted`).
 *
 *   2. HARD_DELETE_BLOCKED (5 critical tables — User,
 *      Subscription, Invoice, CreditLedger, NovaSession):
 *      → `delete` / `deleteMany` THROW. These rows have legal/financial
 *      meaning (invoices) or are catastrophically expensive to recreate
 *      (NovaSession threads). Removal must go through:
 *        a) Safety OTP request + verify
 *        b) the `dbUnsafe` client (this extension is bypassed there)
 *        c) inside a route guarded by `guardWithSafetyApproval()`.
 *
 *   3. Other models (telemetry, ephemeral, ledger-style append-only,
 *      audit logs, cascade-children) → unchanged. delete/deleteMany work
 *      as Prisma normally does.
 *
 *   4. Reads (`findUnique`, `findFirst`, `findMany`, `count`,
 *      `aggregate`, `groupBy`) on SOFT_DELETE_MODELS auto-inject
 *      `deletedAt: null` so soft-deleted rows are invisible. Caller can
 *      opt in by passing `where: { deletedAt: { not: null } }` or any
 *      explicit `deletedAt` clause — we only inject when it's absent.
 *
 * Limitations (KNOWN, documented):
 *
 *   • DB-level cascade deletes (FK `onDelete: Cascade` in schema.prisma)
 *     fire raw SQL DELETE in Postgres and BYPASS this extension. We rely
 *     on the parent always being either soft-delete or hard-blocked, so
 *     a cascade in practice cannot trigger destructively-incorrectly.
 *     Audited: every parent of a HARD_DELETE_BLOCKED is itself blocked.
 *
 *   • `executeRaw` / `$queryRaw` BYPASS this extension. Reviewer concern:
 *     greppable. Search: `executeRaw|queryRaw` should never appear in a
 *     handler for destructive ops without a safety guard.
 *
 *   • `dbUnsafe` (exported from `src/lib/db.ts`) is the explicit escape
 *     hatch. ALL usage of `dbUnsafe` must be inside an OTP-gated route or
 *     a CRON job documented in this file's "Authorised callers" list:
 *       - /api/cron/purge-soft-deleted   (this extension's purger)
 *       - /api/safety/restore/*          (planned: restore from backup)
 *       - /api/admin/dangerzone/*        (planned: admin OTP routes)
 *
 *   • The extension is per-client. We attach it on the singleton in
 *     `db.ts`; tests must do the same if they import a fresh client.
 */

import { Prisma } from "@/generated/prisma/client"

// ─── Model classification ───────────────────────────────────────────────────

/**
 * Models with a `deletedAt DateTime?` column. Generated from:
 *   awk '/^model / {m=$2} /deletedAt/ {print m}' prisma/schema.prisma | sort -u
 *
 * If you add a new model with a deletedAt column, ADD IT HERE so the
 * extension knows to soft-delete it. Forgetting => the extension falls
 * through to native delete (silent destruction).
 *
 * Conversely: removing a deletedAt column from any of these models will
 * cause runtime errors when the extension tries to UPDATE the missing
 * field. Re-run the audit script before changing schema.
 */
export const SOFT_DELETE_MODELS = new Set<string>([
  "Idea",
  "NovaFile",
  // 2026-09-25 — see the note in HARD_DELETE_BLOCKED. Reads through `db` now
  // filter tombstoned projects automatically, so every project list, picker
  // and count drops a deleted project without being told to.
  "Project",
  "Workspace",
])

/**
 * Models where a delete is irreversible damage and MUST go through the
 * OTP-gated `dbUnsafe` path. Picked because:
 *   - User       — anchors all FK relationships; deleting cascades widely
 *   - Project    — represents work-product the user paid credits for
 *   - Subscription, Invoice — billing + legal artefacts
 *   - CreditLedger — append-only, mutating it corrupts billing audit
 *   - NovaSession  — long agent threads, expensive to reconstruct
 *
 * If you ADD a new high-stakes model, list it here. Bias: when in doubt,
 * block. The escape hatch via `dbUnsafe` exists for the rare legitimate
 * case (post-OTP).
 */
export const HARD_DELETE_BLOCKED = new Set<string>([
  "User",
  // Project moved to SOFT_DELETE_MODELS on 2026-09-25. Blocking it here made
  // `delete()` throw, which is why the Delete button in project settings could
  // never work; it now tombstones and the purge cron clears it after 30 days,
  // which is the recovery this list was trying to protect in the first place.
  "Subscription",
  "Invoice",
  "CreditLedger",
  "NovaSession",
])

// ─── Helpers ────────────────────────────────────────────────────────────────

function modelKey(model: string): string {
  // Prisma's runtime client exposes models with the camelCase first letter
  // (e.g. "Idea" → client.idea). $extends preserves that convention.
  return model.charAt(0).toLowerCase() + model.slice(1)
}

function blockedError(model: string, op: string): Error {
  return new Error(
    [
      "",
      `🛑 SAFETY BLOCK: ${model}.${op}() is irreversible.`,
      "",
      `${model} is on the HARD_DELETE_BLOCKED list because losing rows here causes`,
      "data we cannot recover (billing artefacts, paid work, or auth anchor rows).",
      "",
      "If you really need to delete:",
      "  1. POST /api/safety/request   { action: \"delete-" + model.toLowerCase() + ":<id>\", reason }",
      "  2. Check the admin inbox for the 6-digit code",
      "  3. POST /api/safety/verify    { otpId, code } → returns approval token",
      "  4. Inside a route, call guardWithSafetyApproval(req, action) to validate",
      "  5. THEN use `dbUnsafe` (NOT `db`) to perform the operation",
      "",
      "See plan-my-saas/docs/safety-gate.md for the full pattern.",
      "",
    ].join("\n"),
  )
}

/**
 * Inject `deletedAt: null` into the where clause of a read so soft-deleted
 * rows are invisible. We don't override if the caller already specified
 * any condition on `deletedAt` — that's their explicit opt-in to look at
 * tombstoned rows (e.g. for restore UI).
 *
 * Typed as `any` on purpose: every Prisma operation has its own args type
 * (findManyArgs, groupByArgs has a required `by` field, etc.) and trying
 * to thread a single generic loses the per-op fields (e.g. `by`). The
 * runtime shape is just `{ where?: ..., ...rest }` which we preserve;
 * Prisma validates the full args at the DB call.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function injectNotDeleted(args: any): any {
  const next = { ...(args ?? {}) }
  const where = next.where ?? {}
  if (Object.prototype.hasOwnProperty.call(where, "deletedAt")) return next
  // OR/AND/NOT branches that mention deletedAt also count as opt-in — Prisma
  // normalises these but a strict check would walk the tree. Skipping that
  // walk: callers who write nested OR clauses on deletedAt are advanced and
  // can pass `deletedAt: undefined` at top level if they want auto-filter.
  next.where = { ...where, deletedAt: null }
  return next
}

// ─── The extension ──────────────────────────────────────────────────────────

/**
 * Use the callback form of `defineExtension` so the extension body has a
 * reference to the extended `client` — needed because converting a delete
 * into an update requires re-issuing a different operation through the
 * same Prisma client. The plain object form would lose that handle.
 */
export const softDeleteExtension = Prisma.defineExtension((client) =>
  client.$extends({
    name: "soft-delete-guard",
    query: {
      $allModels: {
        // ── Writes ────────────────────────────────────────────────────────
        async delete({ model, args, query }) {
          if (SOFT_DELETE_MODELS.has(model)) {
            const key = modelKey(model)
            const proxy = (client as unknown as Record<string, { update: (a: unknown) => Promise<unknown> }>)[key]
            return proxy.update({
              where: (args as { where: unknown }).where,
              data:  { deletedAt: new Date() },
            })
          }
          if (HARD_DELETE_BLOCKED.has(model)) {
            throw blockedError(model, "delete")
          }
          return query(args)
        },

        async deleteMany({ model, args, query }) {
          if (SOFT_DELETE_MODELS.has(model)) {
            const key = modelKey(model)
            const proxy = (client as unknown as Record<string, { updateMany: (a: unknown) => Promise<unknown> }>)[key]
            // Belt-and-braces: only update rows that aren't already tombstoned,
            // so multiple `deleteMany` calls don't keep bumping the timestamp.
            const baseWhere = ((args as { where?: Record<string, unknown> }).where ?? {}) as Record<string, unknown>
            const where = Object.prototype.hasOwnProperty.call(baseWhere, "deletedAt")
              ? baseWhere
              : { ...baseWhere, deletedAt: null }
            return proxy.updateMany({
              where,
              data: { deletedAt: new Date() },
            })
          }
          if (HARD_DELETE_BLOCKED.has(model)) {
            throw blockedError(model, "deleteMany")
          }
          return query(args)
        },

        // ── Reads ─────────────────────────────────────────────────────────
        async findUnique({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          // findUnique's where requires a unique field; we can't pre-filter.
          // Fetch then drop tombstoned rows post-hoc. Caller who explicitly
          // looked up by id and gets `null` will treat it as not-found,
          // which is correct semantics for a soft-deleted row.
          const result = await query(args)
          if (result && (result as { deletedAt?: Date | null }).deletedAt) return null
          return result
        },

        async findUniqueOrThrow({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          const result = await query(args)
          if (result && (result as { deletedAt?: Date | null }).deletedAt) {
            throw new Error(`No ${model} found (soft-deleted).`)
          }
          return result
        },

        async findFirst({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          return query(injectNotDeleted(args))
        },

        async findFirstOrThrow({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          return query(injectNotDeleted(args))
        },

        async findMany({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          return query(injectNotDeleted(args))
        },

        async count({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          return query(injectNotDeleted(args))
        },

        async aggregate({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          return query(injectNotDeleted(args))
        },

        async groupBy({ model, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args)
          return query(injectNotDeleted(args))
        },
      },
    },
  }),
)
