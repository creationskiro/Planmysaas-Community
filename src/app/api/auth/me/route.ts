import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/jwt"
import { db } from "@/lib/db"
import { nameError } from "@/lib/person-name"

// Fields exposed on GET /api/auth/me (and returned by PATCH for parity).
// Billing profile fields moved here from Workspace on 2026-04-30 so a single
// user with multiple workspaces edits their tax profile in one place.
const USER_SELECT = {
  id: true, email: true, name: true, avatarUrl: true,
  emailVerified: true, createdAt: true,
  persona: true, experience: true, primaryUseCase: true, onboardingDone: true,
  customerType: true,
  billingName: true, billingGstin: true,
  billingAddress1: true, billingAddress2: true,
  billingCity: true, billingState: true, billingStateCode: true,
  billingPincode: true, billingCountry: true,
} as const

// GET /api/auth/me — return current user profile including the onboarding
// fields so Settings → Profile can show whatever the user skipped, plus
// the billing profile (GST-compliant tax invoices).
export async function GET(_req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const user = await db.user.findUnique({
      where: { id: session.id },
      select: USER_SELECT,
    })
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 })

    // Touch lastActiveAt at most once every 5 minutes — cheap heartbeat
    // used by the inactivity-nudge cron. Also resets the 3-day dedup so
    // the next dormancy window can fire.
    db.user.updateMany({
      where: {
        id: session.id,
        OR: [
          { lastActiveAt: null },
          { lastActiveAt: { lt: new Date(Date.now() - 5 * 60_000) } },
        ],
      },
      data: { lastActiveAt: new Date(), inactive3dSentAt: null },
    }).catch(() => {})

    // Which sign-in methods the account has — booleans only, never the hash.
    const auth = await db.user.findUnique({ where: { id: session.id }, select: { passwordHash: true, googleId: true } })
    return NextResponse.json({ ...user, hasPassword: !!auth?.passwordHash, hasGoogle: !!auth?.googleId })
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}

// PATCH /api/auth/me — update profile + billing fields. Callers only need
// to send the fields they want to change. avatarUrl only accepts "" (clear)
// (photos come from the sign-in account). Billing fields are validated for length + GSTIN
// format; sending "" clears a field.
const BILLING_STRING_FIELDS = [
  "billingName", "billingGstin", "billingAddress1", "billingAddress2",
  "billingCity", "billingState", "billingStateCode", "billingPincode", "billingCountry",
] as const

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const body = await req.json().catch(() => ({}))
    const data: Record<string, string | null> = {}

    if (typeof body.name === "string") {
      const badName = nameError(body.name)
      if (badName) return NextResponse.json({ error: badName }, { status: 400 })
      data.name = body.name.trim() || null
    }
    if (typeof body.persona === "string")        data.persona        = body.persona.trim() || null
    if (typeof body.experience === "string")     data.experience     = body.experience.trim() || null
    if (typeof body.primaryUseCase === "string") data.primaryUseCase = body.primaryUseCase.trim() || null

    // Photo upload removed (owner, 2026-10-14): the picture comes from the
    // sign-in account (Google). Only clearing is still accepted; anything
    // else is refused so no uploaded image is stored.
    if (typeof body.avatarUrl === "string") {
      if (body.avatarUrl !== "") {
        return NextResponse.json({ error: "Profile photos come from your sign-in account and can't be uploaded." }, { status: 400 })
      }
      data.avatarUrl = null
    }

    // Billing string fields — uniform 200-char cap, empty string clears.
    for (const f of BILLING_STRING_FIELDS) {
      if (typeof body[f] === "string") {
        const trimmed = body[f].trim()
        if (trimmed.length > 200) {
          return NextResponse.json({ error: `${f} must be 200 characters or less` }, { status: 400 })
        }
        data[f] = trimmed || null
      }
    }

    if (typeof body.customerType === "string") {
      const v = body.customerType.trim().toLowerCase()
      if (v !== "individual" && v !== "business") {
        return NextResponse.json({ error: "customerType must be 'individual' or 'business'" }, { status: 400 })
      }
      data.customerType = v
    }

    // Basic GSTIN format check — 15 alphanumeric chars. Empty clears it.
    if (typeof data.billingGstin === "string" && data.billingGstin.length > 0) {
      if (!/^[0-9A-Z]{15}$/i.test(data.billingGstin)) {
        return NextResponse.json({ error: "GSTIN must be 15 alphanumeric characters" }, { status: 400 })
      }
      data.billingGstin = data.billingGstin.toUpperCase()
    }

    const updated = await db.user.update({
      where: { id: session.id },
      data,
      select: USER_SELECT,
    })
    return NextResponse.json(updated)
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}
