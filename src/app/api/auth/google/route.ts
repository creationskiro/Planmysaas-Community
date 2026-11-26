import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { safeRedirectPath } from "@/lib/security"

export async function GET(req: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID
  if (!clientId) {
    return NextResponse.json({ error: "Google OAuth not configured" }, { status: 500 })
  }

  // Trailing slash stripped: APP_URL "https://x/" made the redirect_uri "https://x//api/…",
  // which Google rejects as redirect_uri_mismatch (Test, 2026-10-15).
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")
  const redirectUri = `${appUrl}/api/auth/google/callback`

  // Generate state parameter to prevent CSRF / auth code hijacking
  const state = crypto.randomBytes(24).toString("hex")

  // Capture redirect_url for post-auth redirect (e.g., from idea page → new project).
  // Sanitize here so a poisoned cookie can never reach the callback's
  // `${appUrl}${storedRedirect}` concatenation — that would otherwise allow
  // `//evil.com` to turn into a cross-origin bounce.
  const redirectUrl = safeRedirectPath(req.nextUrl.searchParams.get("redirect_url"))

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    prompt: "select_account",
    state,
  })

  const res = NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  )

  // Store state in short-lived cookie (5 min)
  res.cookies.set("oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 5 * 60,
  })

  // Store redirect_url if provided (5 min, same as state)
  if (redirectUrl) {
    res.cookies.set("oauth_redirect", redirectUrl, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 5 * 60,
    })
  }

  return res
}
