// ══════════════════════════════════════════════════════════════════════════════
// security.ts — All rate limiting & lockout data stored in Neon DB
//               (survives Coolify container restarts)
// ══════════════════════════════════════════════════════════════════════════════

import { db } from "@/lib/db"

// ── Database-backed rate limiter ──────────────────────────────────────────────

export async function rateLimit(
  key: string,
  options: { limit: number; windowMs: number; strict?: boolean } = { limit: 30, windowMs: 60_000 }
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const now = new Date()
  const windowExpiry = new Date(now.getTime() + options.windowMs)

  try {
    const entry = await db.rateLimitEntry.findUnique({ where: { key } })

    // No entry or window expired → create fresh
    if (!entry || !entry.windowExpiresAt || now > entry.windowExpiresAt) {
      await db.rateLimitEntry.upsert({
        where: { key },
        create: { key, count: 1, windowExpiresAt: windowExpiry },
        update: { count: 1, windowExpiresAt: windowExpiry },
      })
      return { allowed: true, remaining: options.limit - 1, resetAt: windowExpiry.getTime() }
    }

    // Increment
    const updated = await db.rateLimitEntry.update({
      where: { key },
      data: { count: { increment: 1 } },
    })

    if (updated.count > options.limit) {
      return { allowed: false, remaining: 0, resetAt: entry.windowExpiresAt.getTime() }
    }

    return {
      allowed: true,
      remaining: options.limit - updated.count,
      resetAt: entry.windowExpiresAt.getTime(),
    }
  } catch (e) {
    // DB outage policy:
    //   - default (non-auth reads / general limiting) → fail OPEN so the
    //     app stays usable during a brief DB hiccup. Log it.
    //   - `strict: true` (auth/login/OTP paths) → fail CLOSED. Allowing
    //     unlimited auth attempts on a DB outage would let an attacker
    //     time their brute force against our outages. The caller opts in.
    console.error("[rateLimit] DB error:", (e as any)?.message, "strict=", !!options.strict)
    const resetAt = Date.now() + options.windowMs
    return options.strict
      ? { allowed: false, remaining: 0, resetAt }
      : { allowed: true,  remaining: options.limit, resetAt }
  }
}

// ── Database-backed account lockout ──────────────────────────────────────────

const LOCKOUT_THRESHOLD = 5
const LOCKOUT_DURATION  = 15 * 60_000   // 15 minutes
const ATTEMPT_WINDOW    = 30 * 60_000   // 30 minutes

export async function checkLockout(key: string): Promise<{ locked: boolean; remainingMs: number; attempts: number }> {
  const now = new Date()

  try {
    const entry = await db.rateLimitEntry.findUnique({ where: { key } })
    if (!entry) return { locked: false, remainingMs: 0, attempts: 0 }

    // If locked and lock hasn't expired
    if (entry.lockedUntil && now < entry.lockedUntil) {
      return { locked: true, remainingMs: entry.lockedUntil.getTime() - now.getTime(), attempts: entry.attempts }
    }

    // If locked but expired → clean up
    if (entry.lockedUntil && now >= entry.lockedUntil) {
      await db.rateLimitEntry.deleteMany({ where: { key } }).catch(() => {})
      return { locked: false, remainingMs: 0, attempts: 0 }
    }

    // If attempt window expired → clean up
    if (entry.lastAttemptAt && now.getTime() - entry.lastAttemptAt.getTime() > ATTEMPT_WINDOW) {
      await db.rateLimitEntry.deleteMany({ where: { key } }).catch(() => {})
      return { locked: false, remainingMs: 0, attempts: 0 }
    }

    return { locked: false, remainingMs: 0, attempts: entry.attempts }
  } catch (e) {
    console.error("[checkLockout] DB error:", (e as any)?.message)
    return { locked: false, remainingMs: 0, attempts: 0 }
  }
}

export async function recordFailedAttempt(key: string): Promise<{ locked: boolean; attemptsLeft: number }> {
  const now = new Date()

  try {
    const entry = await db.rateLimitEntry.upsert({
      where: { key },
      create: { key, attempts: 1, lastAttemptAt: now },
      update: { attempts: { increment: 1 }, lastAttemptAt: now },
    })

    if (entry.attempts >= LOCKOUT_THRESHOLD) {
      await db.rateLimitEntry.update({
        where: { key },
        data: { lockedUntil: new Date(now.getTime() + LOCKOUT_DURATION) },
      })
      return { locked: true, attemptsLeft: 0 }
    }

    return { locked: false, attemptsLeft: LOCKOUT_THRESHOLD - entry.attempts }
  } catch (e) {
    console.error("[recordFailedAttempt] DB error:", (e as any)?.message)
    return { locked: false, attemptsLeft: LOCKOUT_THRESHOLD }
  }
}

export async function clearLockout(key: string) {
  try { await db.rateLimitEntry.deleteMany({ where: { key } }) }
  catch { /* ignore if not found */ }
}

// ── IP extraction ─────────────────────────────────────────────────────────────
// Unified with proxy.ts getIP() — reads x-real-ip first (Coolify/Traefik reverse proxy-set,
// cannot be spoofed), falls back to LAST entry in X-Forwarded-For (proxy-
// appended). Previously read XFF[0] which is user-controllable — an attacker
// could spoof `X-Forwarded-For: 127.0.0.1` to bypass per-IP rate limits.
export function getClientIP(req: { headers: { get: (k: string) => string | null } }): string {
  const realIp = req.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp

  const xff = req.headers.get("x-forwarded-for")
  if (xff) {
    const parts = xff.split(",").map(s => s.trim()).filter(Boolean)
    if (parts.length > 0) return parts[parts.length - 1]
  }

  return req.headers.get("cf-connecting-ip")?.trim() ?? "unknown"
}

// ── Email validation ──────────────────────────────────────────────────────────
// Length is checked before the pattern: on a long input (e.g. "a@" + "a." × 500k)
// the pattern backtracks quadratically and blocks the server for minutes.
export function isValidEmail(email: unknown): email is string {
  return typeof email === "string" && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

// Disposable / throwaway email domains that will fail verification
const BLOCKED_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "tempmail.com", "throwaway.email",
  "10minutemail.com", "yopmail.com", "sharklasers.com", "guerrillamailblock.com",
  "grr.la", "trashmail.com", "fakeinbox.com", "maildrop.cc", "dispostable.com",
  "mailnesia.com", "tempr.email", "discard.email", "tempail.com",
  "temp-mail.org", "getnada.com", "emailondeck.com", "burnermail.io",
  "mohmal.com", "harakirimail.com", "33mail.com", "jetable.com",
])

// Known invalid TLDs
const INVALID_TLDS = new Set([
  "test", "invalid", "example", "localhost", "local",
])

/**
 * Deep email validation — returns null if valid, or a user-friendly error message
 */
export function validateEmailDeep(email: string): string | null {
  if (!email || typeof email !== "string") return "Email address is required."
  const trimmed = email.trim().toLowerCase()
  if (trimmed.length > 254) return "Email address is too long."
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return "Please enter a valid email address."

  const parts = trimmed.split("@")
  if (parts.length !== 2) return "Please enter a valid email address."

  const [local, domain] = parts
  if (!local || local.length > 64) return "The email username is too long."
  if (!domain || domain.length < 3) return "Please enter a valid email domain."

  // Block known disposable email providers
  if (BLOCKED_DOMAINS.has(domain)) {
    return "Disposable email addresses are not allowed. Please use a real email."
  }

  // Check TLD
  const tld = domain.split(".").pop()
  if (!tld || tld.length < 2) return "Please enter a valid email domain."
  if (INVALID_TLDS.has(tld)) return "Please enter a real email address (not a test address)."

  // Block obviously fake domains (no dots, single-char TLD)
  if (!domain.includes(".")) return "Please enter a valid email domain."

  return null // valid
}

// ── Input validators ──────────────────────────────────────────────────────────
export function sanitizeString(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return ""
  return val.trim().slice(0, maxLen)
}

export function assertString(val: unknown, field: string, maxLen = 500): string {
  const s = sanitizeString(val, maxLen)
  if (!s) throw new Error(`${field} is required`)
  return s
}

// ── Audit log helper ──────────────────────────────────────────────────────────

/**
 * Fire-and-forget audit log writer. Non-fatal: a failure to log never blocks
 * the calling mutation. For SOC2 / compliance we capture not just the
 * action + actor + target but the network signal (IP + UA) and the
 * before/after diff where the caller provides it. Pre-Day-3 rows have NULL
 * for the new columns — the viewer treats those as "unknown".
 *
 * Keep the signature additive: every new field is optional so existing
 * callers continue to work.
 */
export async function auditLog(
  action: string,
  opts: {
    /** End user who acted. */
    userId?:      string
    /** Staff member (AdminUser) who acted — never put a staff id in userId. */
    adminUserId?: string
    entityType?: string
    entityId?:   string
    meta?:       Record<string, unknown>
    ipAddress?:  string | null
    userAgent?:  string | null
    before?:     Record<string, unknown> | null
    after?:      Record<string, unknown> | null
  } = {}
) {
  try {
    await db.auditLog.create({
      data: {
        action,
        userId:     opts.userId     ?? null,
        adminUserId: opts.adminUserId ?? null,
        entityType: opts.entityType ?? null,
        entityId:   opts.entityId   ?? null,
        meta:       opts.meta   ? (opts.meta   as any) : undefined,
        ipAddress:  opts.ipAddress ?? null,
        userAgent:  opts.userAgent ?? null,
        before:     opts.before ? (opts.before as any) : undefined,
        after:      opts.after  ? (opts.after  as any) : undefined,
      },
    })
  } catch { /* non-fatal */ }
}

/**
 * Pull IP + User-Agent from a NextRequest in a header-proxy-aware way.
 * Export so admin routes can populate auditLog({...}) without repeating
 * this header-parsing dance.
 */
export function auditSignalFromRequest(req: Request): { ipAddress: string | null; userAgent: string | null } {
  // Use getClientIP() pattern: x-real-ip → last XFF entry (platform-appended).
  // Previously read XFF[0] which is user-controllable — an attacker could
  // spoof `X-Forwarded-For: 127.0.0.1` and every audit trail entry would
  // record the fake IP, breaking forensic investigation.
  const ipAddress = getClientIP(req as any) ?? null
  const userAgent = req.headers.get("user-agent") ?? null
  return { ipAddress: ipAddress === "unknown" ? null : ipAddress, userAgent }
}

// ── Admin security (stricter limits) ──────────────────────────────────────────
// Tightened: 3 requests per 30 min window (was 5/15min). Lockout after 3
// failures for 60 min (was 30min). With 6-digit OTP + 3 attempts per hour,
// brute-force would take ~38 years (1M / 3 / 8760).
const ADMIN_RATE_LIMIT  = 3
const ADMIN_RATE_WINDOW = 30 * 60_000  // 30 min
const ADMIN_LOCK_LIMIT  = 3
const ADMIN_LOCK_DUR    = 60 * 60_000  // 60 min

export async function adminRateLimit(ip: string): Promise<{ allowed: boolean; retryAfterMs: number }> {
  // strict=true → fail CLOSED on DB outage. Admin login is an auth path;
  // allowing unlimited attempts during a Neon hiccup is a brute-force window.
  const result = await rateLimit(`admin:rate:${ip}`, { limit: ADMIN_RATE_LIMIT, windowMs: ADMIN_RATE_WINDOW, strict: true })
  return { allowed: result.allowed, retryAfterMs: result.allowed ? 0 : result.resetAt - Date.now() }
}

export async function adminCheckLockout(ip: string): Promise<{ locked: boolean; remainingMs: number }> {
  const result = await checkLockout(`admin:lock:${ip}`)
  return { locked: result.locked, remainingMs: result.remainingMs }
}

export async function adminRecordFailure(ip: string): Promise<{ locked: boolean; attemptsLeft: number }> {
  const key = `admin:lock:${ip}`
  const now = new Date()

  try {
    const entry = await db.rateLimitEntry.upsert({
      where: { key },
      create: { key, attempts: 1, lastAttemptAt: now },
      update: { attempts: { increment: 1 }, lastAttemptAt: now },
    })

    if (entry.attempts >= ADMIN_LOCK_LIMIT) {
      await db.rateLimitEntry.update({
        where: { key },
        data: { lockedUntil: new Date(now.getTime() + ADMIN_LOCK_DUR) },
      })
      return { locked: true, attemptsLeft: 0 }
    }

    return { locked: false, attemptsLeft: ADMIN_LOCK_LIMIT - entry.attempts }
  } catch (e) {
    console.error("[adminRecordFailure] DB error:", (e as any)?.message)
    return { locked: false, attemptsLeft: ADMIN_LOCK_LIMIT }
  }
}

export async function adminClearLockout(ip: string) {
  try { await db.rateLimitEntry.deleteMany({ where: { key: `admin:lock:${ip}` } }) }
  catch { /* ignore */ }
}

/** Returns true if IP is allowed to access admin routes.
 *  Set ADMIN_IP_ALLOWLIST=1.2.3.4,5.6.7.8 in env to restrict.
 *  If env var is empty/unset, all IPs are allowed. */
export function isAdminIPAllowed(ip: string): boolean {
  const list = process.env.ADMIN_IP_ALLOWLIST?.trim()
  if (!list) return true // no allowlist configured → open
  return list.split(",").map(s => s.trim()).includes(ip)
}

// ── Safe redirect validation ──────────────────────────────────────────────────
// Every `redirect_url` value coming from searchParams, cookies, or form bodies
// MUST pass through this before being used in router.push / NextResponse.redirect.
// Rejects absolute URLs, protocol-relative (`//evil.com`), javascript:/data:
// schemes, backslash tricks, and CR/LF injection. Returns null when unsafe so
// callers can fall back to a known-good default.
export function safeRedirectPath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null
  const v = raw.trim()
  if (v.length === 0 || v.length > 500) return null
  if (!v.startsWith("/")) return null           // must be relative to our origin
  if (v.startsWith("//") || v.startsWith("/\\")) return null // protocol-relative
  if (/[\r\n\t]/.test(v)) return null           // header-injection via CRLF
  const lower = v.toLowerCase()
  if (lower.includes("javascript:") || lower.includes("data:") || lower.includes("vbscript:")) return null
  return v
}

// ── Plan limits ───────────────────────────────────────────────────────────────
export const PLAN_LIMITS: Record<string, { projects: number; researchRuns: number }> = {
  starter: { projects: 5,        researchRuns: 25 },
  pro:     { projects: 15,       researchRuns: 50 },
  studio:  { projects: Infinity, researchRuns: Infinity },
}
