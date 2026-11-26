import { signupsOpen } from "@/lib/edition"
import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"

import { createSessionCookie, setSessionCookieOnResponse } from "@/lib/jwt"
import { auditLog, getClientIP, safeRedirectPath } from "@/lib/security"
import { sendWelcomeEmail } from "@/lib/email/send"
import { noticeLoginAndMaybeNotify } from "@/lib/security/device"
import { deriveDefaultWorkspaceName } from "@/lib/workspaces/default-name"
import { safeName } from "@/lib/person-name"

interface GoogleTokenResponse {
  access_token: string
  id_token: string
  token_type: string
  expires_in: number
}

interface GoogleUserInfo {
  sub: string          // Google user ID
  email: string
  email_verified: boolean
  name: string
  picture: string
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get("code")
  const error = searchParams.get("error")

  // Trailing slash stripped: APP_URL "https://x/" made the redirect_uri "https://x//api/…",
  // which Google rejects as redirect_uri_mismatch (Test, 2026-10-15).
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")
  const redirectUri = `${appUrl}/api/auth/google/callback`

  if (error || !code) {
    return NextResponse.redirect(`${appUrl}/login?error=google_denied`)
  }

  // Validate OAuth state parameter (CSRF protection)
  const storedState = req.cookies.get("oauth_state")?.value
  const returnedState = searchParams.get("state")
  if (!storedState || !returnedState || storedState !== returnedState) {
    console.error("[google/callback] state mismatch — possible CSRF attack")
    return NextResponse.redirect(`${appUrl}/login?error=invalid_callback`)
  }

  try {
    // 1. Exchange code for tokens
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id:     process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri:  redirectUri,
        grant_type:    "authorization_code",
      }),
    })

    if (!tokenRes.ok) {
      console.error("[google/callback] token exchange failed:", await tokenRes.text())
      return NextResponse.redirect(`${appUrl}/login?error=google_token`)
    }

    const tokens: GoogleTokenResponse = await tokenRes.json()

    // 2. Fetch Google user profile
    const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })

    if (!profileRes.ok) {
      return NextResponse.redirect(`${appUrl}/login?error=google_profile`)
    }

    const profile: GoogleUserInfo = await profileRes.json()
    const { sub: googleId, email, name, picture, email_verified } = profile

    if (!email) {
      return NextResponse.redirect(`${appUrl}/login?error=google_no_email`)
    }
    // Only an address Google has verified may create or link an account. This
    // was read but never checked: a Google account carrying someone else's
    // unverified address would have been linked to that person's existing
    // account below — an account takeover.
    if (email_verified !== true) {
      return NextResponse.redirect(`${appUrl}/login?error=google_email_unverified`)
    }

    // 3. Upsert user — find by googleId or email
    let user = await db.user.findFirst({
      where: { OR: [{ googleId }, { email: email.toLowerCase() }] },
    })

    let isNewUser = false

    if (user) {
      // Access gates — Google sign-in previously skipped BOTH of these, so a
      // suspended account could still get a session simply by using the
      // "Continue with Google" button instead of the password form, and an
      // admin-forced password reset could be walked straight past. The
      // password route has always enforced them; this one never did.
      //
      // Checked before the googleId link-up below so a blocked account
      // cannot quietly attach a new credential on the way out.
      if (user.isSuspended) {
        return NextResponse.redirect(`${appUrl}/login?error=account_suspended`)
      }
      if (user.mustResetPassword) {
        return NextResponse.redirect(`${appUrl}/login?error=password_reset_required`)
      }

      // Link googleId if existing email-only account
      //
      // If that email account was never verified, its password was chosen by
      // whoever typed this address into signup — not necessarily its owner.
      // Google has just proved who owns the address, so that unproven
      // password is dropped rather than promoted to a verified login (the
      // "pre-registration takeover"). The owner can set their own from the
      // sign-in form or "Forgot password".
      if (!user.googleId) {
        const unproven = !user.emailVerified
        user = await db.user.update({
          where: { id: user.id },
          data: {
            googleId,
            avatarUrl: user.avatarUrl ?? picture,
            name: user.name ?? (safeName(name) || null),
            emailVerified: true,
            ...(unproven ? { passwordHash: null, verifyToken: null, verifyTokenExp: null, tokenVersion: { increment: 1 } } : {}),
          },
        })
        await auditLog("account.google_linked", { userId: user.id, meta: { droppedUnverifiedPassword: unproven } }).catch(() => {})
      }

      // The profile photo is the sign-in account's (owner, 2026-10-14; photo
      // upload removed). Keep it current: replace a missing photo, an old
      // uploaded data: URL, or an outdated Google one with Google's latest.
      const current = user.avatarUrl
      if (picture && current !== picture && (!current || current.startsWith("data:") || /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//i.test(current))) {
        user = await db.user.update({ where: { id: user.id }, data: { avatarUrl: picture } })
      }
    } else {
      // Community Edition: no new accounts once the operator closes signups.
      if (!signupsOpen()) {
        return NextResponse.redirect(`${appUrl}/login?error=signups_closed`)
      }
      // Create new user from Google
      isNewUser = true
      user = await db.user.create({
        data: {
          email: email.toLowerCase(),
          name: safeName(name) || null,
          avatarUrl: picture ?? null,
          googleId,
          emailVerified: true,
          // 2026-06-03 — onboarding wizard retired. Google signups already
          // surrender name + email + verified status, so there's nothing
          // left for the wizard to capture. Workspace name is derived
          // below, displayName falls through as Google's `name`, and the
          // dashboard surfaces the 100-credit welcome via WelcomeModal
          // (server-side dedup via User.welcomeShownAt).
          onboardingDone: true,
          // No passwordHash — Google-only account
        },
      })

      // Create default workspace seeded with 100 free credits.
      //
      // Used to be silently swallowed via `.catch(e => null)` — that left
      // some users (seen on 2026-05-03) as orphan rows
      // with no workspace. Downstream the admin panel mis-rendered them as
      // STARTER plan because of a default fallback. Now: retry once on
      // transient errors, AND surface a hard failure to the user instead
      // of letting them sign in into a half-broken account. Slug uniqueness
      // is the only practical retry case — bumps the suffix and tries again.
      let ws: { id: string } | null = null
      for (let attempt = 0; attempt < 3 && !ws; attempt++) {
        const slugSuffix = attempt === 0
          ? Date.now().toString(36)
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
        const slug = `${(name ?? email).toLowerCase().replace(/[^a-z0-9]/g, "-").slice(0, 20)}-${slugSuffix}`
        try {
          ws = await db.workspace.create({
            data: {
              // Smart default — derives from Google-supplied name. Email is
              // also passed so the rare Google account with an empty name
              // still gets a personalised default (e.g. "Alex's Workspace"
              // from "alex@acme.com") instead of "My Workspace".
              name: deriveDefaultWorkspaceName({ name, email }),
              slug,
              ownerId: user.id,
            },
            select: { id: true },
          })
        } catch (e) {
          console.error(
            `[google/callback] workspace create attempt ${attempt + 1} failed:`,
            (e as Error)?.message,
          )
          // On final attempt, bail loudly. Better to redirect them to an
          // error page than create an orphan row that confuses billing.
          if (attempt === 2) {
            return NextResponse.redirect(
              new URL(
                "/login?err=workspace_create_failed&hint=Try+signing+in+again+in+a+moment",
                req.url,
              ),
            )
          }
        }
      }
      // Send the rich welcome email — Google signups bypass email
      // verification (Google already verified the address) so we fire it
      // directly here. Fire-and-forget — never block the OAuth callback.
      sendWelcomeEmail(user.email, safeName(user.name, "there"))
        .catch(e => console.error("[google/callback] welcome mail failed:", e?.message))
    }

    // 4. Mint session cookie and redirect
    const ip = getClientIP(req)
    await auditLog(isNewUser ? "signup.google" : "login.google", { userId: user.id, meta: { ip } })

    // Device recognition — fires the "new device" security email on any
    // login from an unseen (ip + ua) combo (except the very first device
    // post-signup, which would be noise). Fire-and-forget.
    noticeLoginAndMaybeNotify({
      userId:    user.id,
      email:     user.email,
      name:      user.name,
      ip,
      userAgent: req.headers.get("user-agent") ?? undefined,
      method:    "google",
    }).catch(() => {})

    const token = await createSessionCookie(user)

    // Check for stored redirect_url (from idea page → Google signup flow).
    // Re-validate here: the cookie is httpOnly so a browser can't tamper with
    // it, but `/api/auth/google` is where it's minted and we don't trust old
    // cookies minted before the sanitizer was added.
    const storedRedirect = safeRedirectPath(req.cookies.get("oauth_redirect")?.value)

    // 2026-06-03: onboarding wizard retired. Every Google login lands on
    // the stored redirect (if any) or the dashboard. New users get a
    // first-visit WelcomeModal on the dashboard which surfaces the
    // "100 free credits added" callout — same UX without the 2-step form.
    // Legacy users with onboardingDone=false ALSO skip the wizard now;
    // their displayName / workspace name remain whatever signup set, and
    // they can rename in Settings → Profile / Workspace if they want.
    const destination = storedRedirect
      ? `${appUrl}${storedRedirect}`
      : `${appUrl}/app/dashboard`

    const res = NextResponse.redirect(destination)
    setSessionCookieOnResponse(res, token)
    // Clear state and redirect cookies
    res.cookies.delete("oauth_state")
    res.cookies.delete("oauth_redirect")
    return res

  } catch (err: any) {
    console.error("[google/callback] error:", err?.message)
    return NextResponse.redirect(`${appUrl}/login?error=google_server`)
  }
}
