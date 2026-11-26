import { db } from "@/lib/db"

interface CachedStatus {
  blocked: boolean
  expiresAt: number
}

// In-memory cache to avoid database lookups on every request
// 30-second TTL gives fast performance and responsive moderation
const ipCache = new Map<string, CachedStatus>()
const CACHE_TTL_MS = 30_000

export async function isIpBlocked(rawIp: string | null | undefined): Promise<boolean> {
  if (!rawIp) return false
  const ip = rawIp.trim()
  if (!ip || ip === "unknown" || ip === "127.0.0.1" || ip === "::1") return false

  const now = Date.now()
  const cached = ipCache.get(ip)
  if (cached && cached.expiresAt > now) {
    return cached.blocked
  }

  try {
    const entry = await db.blockedIP.findFirst({
      where: {
        ip,
        isActive: true,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ],
      },
      select: { id: true },
    })

    const blocked = !!entry
    ipCache.set(ip, { blocked, expiresAt: now + CACHE_TTL_MS })
    return blocked
  } catch (err) {
    console.error("[isIpBlocked] DB check failed:", (err as Error)?.message)
    // Fail-open on DB connection error to avoid taking down legitimate users
    return false
  }
}

export async function blockIp({
  ip,
  reason,
  blockedBy,
  userId,
  expiresAt,
}: {
  ip: string
  reason?: string
  blockedBy?: string
  userId?: string
  expiresAt?: Date | null
}) {
  const cleanIp = ip.trim()
  if (!cleanIp) throw new Error("IP address is required")

  const res = await db.blockedIP.upsert({
    where: { ip: cleanIp },
    create: {
      ip: cleanIp,
      reason: reason?.trim() || null,
      blockedBy: blockedBy?.trim() || null,
      userId: userId || null,
      expiresAt: expiresAt || null,
      isActive: true,
    },
    update: {
      reason: reason?.trim() || null,
      blockedBy: blockedBy?.trim() || null,
      userId: userId || undefined,
      expiresAt: expiresAt || null,
      isActive: true,
      updatedAt: new Date(),
    },
  })

  // Clear in-memory cache
  ipCache.set(cleanIp, { blocked: true, expiresAt: Date.now() + CACHE_TTL_MS })
  return res
}

export async function unblockIp(ip: string) {
  const cleanIp = ip.trim()
  if (!cleanIp) return

  await db.blockedIP.updateMany({
    where: { ip: cleanIp },
    data: { isActive: false },
  })

  ipCache.delete(cleanIp)
}

export async function getUserLatestIp(userId: string): Promise<string | null> {
  try {
    // Check audit logs first — audit signals track real request IP
    const latestAudit = await db.auditLog.findFirst({
      where: {
        userId,
        ipAddress: { not: null },
      },
      orderBy: { createdAt: "desc" },
      select: { ipAddress: true },
    })

    if (latestAudit?.ipAddress && latestAudit.ipAddress !== "unknown") {
      return latestAudit.ipAddress
    }

    return null
  } catch {
    return null
  }
}

export async function getBlockedIpsForUser(userId: string) {
  try {
    return await db.blockedIP.findMany({
      where: { userId, isActive: true },
      orderBy: { blockedAt: "desc" },
    })
  } catch {
    return []
  }
}
