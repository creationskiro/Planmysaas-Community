import { PrismaClient } from "@/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { Pool } from "pg"
import { softDeleteExtension } from "./safety/soft-delete-extension"

/**
 * Two clients are exported:
 *
 *   `db`        — DEFAULT. Has the soft-delete extension attached.
 *                 delete/deleteMany on the 18 SOFT_DELETE_MODELS is
 *                 silently rewritten to UPDATE (deletedAt = now()), and
 *                 reads auto-filter `deletedAt: null`. delete/deleteMany
 *                 on the 6 HARD_DELETE_BLOCKED models THROWS.
 *
 *   `dbUnsafe`  — RAW Prisma client, NO extension. Bypasses every
 *                 safety check. ONLY allowed callers:
 *                   • /api/cron/purge-soft-deleted
 *                   • routes that have already passed
 *                     `guardWithSafetyApproval()` (OTP-verified)
 *                 Greppable name on purpose — every usage should be
 *                 reviewable with `grep -r "dbUnsafe" src/`.
 *
 * Use `db` for everything. Reach for `dbUnsafe` only when the safety
 * gate has already authorised the operation.
 */

declare global {
  // eslint-disable-next-line no-var
  var prismaUnsafe: PrismaClient | undefined
  // eslint-disable-next-line no-var
  var prismaSafe: ReturnType<typeof attachExtension> | undefined
}

/**
 * Append connect_timeout to the Neon URL if not already present.
 * Neon free-tier suspends after 5 min of inactivity and cold-starts
 * can take up to 20 s — the default 5 s / 10 s timeouts cause
 * "Can't reach database server" errors.
 */
function buildUrl() {
  const raw = process.env.DATABASE_URL ?? ""
  if (!raw) return raw
  const sep = raw.includes("?") ? "&" : "?"
  if (raw.includes("connect_timeout")) return raw
  return `${raw}${sep}connect_timeout=30`
}

function createPrismaClient() {
  const pool = new Pool({ connectionString: buildUrl() })
  const adapter = new PrismaPg(pool)
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    // 2026-05-25 — bumped from Prisma defaults (maxWait 2s, timeout 5s) after
    // orchestrator-v2 retry runs hit "Unable to start a transaction in the
    // given time" + "expired transaction" repeatedly. The ledger's
    // charge/refund $transaction does a workspace lookup + cap checks +
    // ledger insert + workspace update — under Neon's serverless cold-start
    // latency + concurrent load from a layer of 8 parallel sections, 5s
    // wasn't enough. 30s / 60s gives breathing room without hiding real
    // bugs (genuine deadlocks still surface).
    transactionOptions: {
      maxWait: 30_000,  // up to 30s waiting for a connection slot
      timeout: 60_000,  // up to 60s for the transaction body to commit
    },
  })
}

function attachExtension(client: PrismaClient) {
  return client.$extends(softDeleteExtension)
}

// Prevent multiple Prisma instances during Next.js hot reloads in development.
// Each hot reload would otherwise create a new PrismaClient, exhausting the
// Neon connection pool and causing "Can't reach database" errors.
const _unsafe = globalThis.prismaUnsafe ?? createPrismaClient()
const _safe   = globalThis.prismaSafe   ?? attachExtension(_unsafe)

export const dbUnsafe = _unsafe
export const db       = _safe

if (process.env.NODE_ENV !== "production") {
  globalThis.prismaUnsafe = _unsafe
  globalThis.prismaSafe   = _safe
}
