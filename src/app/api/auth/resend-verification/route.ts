import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { db } from "@/lib/db"
import { sendMail } from "@/lib/email/mailer"
import { verifyEmailTemplate } from "@/emails/verify-email"
import { getSessionPayload } from "@/lib/jwt"
import { rateLimit, getClientIP } from "@/lib/security"
import { publicUrl } from "@/lib/http/public-origin"
import { safeName } from "@/lib/person-name"

export async function POST(req: NextRequest) {
  const redirectOk = (url: string | URL) => NextResponse.redirect(publicUrl(req, String(url)), 303)

  try {
    // Get email from session, form body, or JSON
    let email: string | null = null
    const payload = await getSessionPayload()
    if (payload) email = payload.email

    const ct = req.headers.get("content-type") ?? ""

    if (!email) {
      if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
        email = (await req.formData()).get("email")?.toString() ?? null
      } else {
        email = (await req.json().catch(() => ({}))).email ?? null
      }
    }

    if (!email) return new NextResponse("Email required", { status: 400 })

    const normalized = email.toLowerCase().trim()

    // Rate limit — per-IP (catch flooding) AND per-email (catch targeted
    // inbox-bombs). Both fail closed so an attacker can't DoS the mail
    // queue by looping this endpoint. Limits are intentionally tight:
    // resending twice a minute is always enough for a real user.
    // Browser (form) requests get a silent redirect; API (JSON) requests
    // get a proper 429 so programmatic callers see the rate-limit signal.
    const ip = getClientIP(req)
    const isJson = ct.includes("application/json")
    const rateLimited = () =>
      isJson
        ? NextResponse.json({ error: "Too many requests" }, { status: 429 })
        : redirectOk("/verify-email?resent=1")
    const ipLimit = await rateLimit(`resend-verify:ip:${ip}`, { limit: 5, windowMs: 15 * 60_000, strict: true })
    if (!ipLimit.allowed) return rateLimited()
    const emailLimit = await rateLimit(`resend-verify:email:${normalized}`, { limit: 3, windowMs: 60 * 60_000, strict: true })
    if (!emailLimit.allowed) return rateLimited()

    const user = await db.user.findUnique({ where: { email: normalized } })

    // Enumeration defence — the response is identical whether the email
    // exists, is already verified, or is brand new. Only the side-effect
    // (sending the mail) differs. Previously `?error=1` vs `?resent=1`
    // leaked which bucket the email fell into.
    if (!user || user.emailVerified) {
      return redirectOk("/verify-email?resent=1")
    }

    // Rotate the token + stamp a fresh 24h expiry. Clears any leaked old
    // tokens from the same account.
    const verifyToken = crypto.randomBytes(32).toString("hex")
    const verifyTokenExp = new Date(Date.now() + 24 * 60 * 60_000)
    await db.user.update({
      where: { id: user.id },
      data:  { verifyToken, verifyTokenExp },
    })

    const appUrl = process.env.APP_URL ?? "http://localhost:3000"
    const verifyUrl = `${appUrl}/api/auth/verify-email?token=${verifyToken}&userId=${user.id}`
    await sendMail({
      to: email,
      subject: "Confirm your email address for Plan My SaaS",
      category: "verification",
      userId: user.id,
      html: verifyEmailTemplate(safeName(user.name), verifyUrl),
    }).catch(e => console.error("[resend-verification] mail failed:", e?.message))

    return redirectOk("/verify-email?resent=1")
  } catch (err) {
    console.error("[resend-verification]", err)
    // Same constant response even on server error — don't give attackers
    // a signal. Error is logged for observability.
    return redirectOk("/verify-email?resent=1")
  }
}
