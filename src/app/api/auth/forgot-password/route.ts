import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { sendPasswordLink } from "@/lib/password-link"
import { rateLimit, getClientIP, isValidEmail } from "@/lib/security"

// POST /api/auth/forgot-password
export async function POST(req: NextRequest) {
  const ip = getClientIP(req)

  // Rate limit: 3 requests per IP per 15 minutes
  const rl = await rateLimit(`forgot:${ip}`, { limit: 3, windowMs: 15 * 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests. Please wait 15 minutes." }, { status: 429 })
  }

  try {
    const { email } = await req.json()
    if (!email) return NextResponse.json({ error: "Email required" }, { status: 400 })
    if (!isValidEmail(email)) return NextResponse.json({ ok: true }) // Silent fail for invalid email

    const user = await db.user.findUnique({ where: { email: email.toLowerCase().trim() } })

    // SECURITY: always return the same 200 response regardless of whether
    // the email exists, so the API response cannot be used to enumerate
    // which addresses are registered.
    //
    // Before 2026-06-02 the no-user path ALSO dispatched a "we don't
    // have an account with this email — want to create one?" email to
    // the entered address. That defended response-time enumeration but
    // opened a spam-abuse vector: an attacker with a list of 10k
    // arbitrary addresses could trigger 10k "create an account on Plan
    // My SaaS" emails to people who never asked. Real recipients get
    // confused / annoyed and start marking the sender as spam, which
    // degrades the domain reputation for legitimate transactional mail.
    //
    // Fix: silently skip the send when the user is not registered. The
    // response is still identical (200 ok) so enumeration is impossible,
    // and the abuse-as-spam vector closes. Real users who typed the
    // wrong email will quickly notice no reset link arrived and retry.
    if (!user) {
      return NextResponse.json({ ok: true })
    }

    // Token (24h, single-use) + mail live in lib/password-link.ts, shared
    // with the sign-in form. An account created with Google has no password
    // yet, so it gets the "set a password" mail instead of "reset".
    await sendPasswordLink(user)

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error("[auth/forgot-password]", err?.message, err?.code)
    return NextResponse.json({ error: "Server error. Please try again." }, { status: 500 })
  }
}
