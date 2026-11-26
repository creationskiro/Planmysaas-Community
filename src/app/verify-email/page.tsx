"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Mail, CheckCircle, AlertCircle, Loader2, ExternalLink } from "lucide-react"
import { AuthShellSkeleton } from "@/components/auth/auth-shell-skeleton"
import { SUPPORT_EMAIL } from "@/lib/edition"

// Map common email providers to their webmail inbox URL. Falls back to
// mailto: for unknown providers — gives the user *something* clickable.
// Why webmail and not deep-links: native deep links (gmail://, ms-outlook://)
// only work on the device that has the app installed, and silently fall
// back to mailto: which most people don't have configured. Webmail URLs
// work everywhere — desktop browser, mobile browser, even kiosks.
function detectMailProvider(email: string): { name: string; url: string } | null {
  const domain = email.toLowerCase().split("@")[1]
  if (!domain) return null
  const map: Record<string, { name: string; url: string }> = {
    "gmail.com":       { name: "Gmail",       url: "https://mail.google.com/mail/u/0/#inbox" },
    "googlemail.com":  { name: "Gmail",       url: "https://mail.google.com/mail/u/0/#inbox" },
    "outlook.com":     { name: "Outlook",     url: "https://outlook.live.com/mail/0/inbox" },
    "hotmail.com":     { name: "Outlook",     url: "https://outlook.live.com/mail/0/inbox" },
    "live.com":        { name: "Outlook",     url: "https://outlook.live.com/mail/0/inbox" },
    "msn.com":         { name: "Outlook",     url: "https://outlook.live.com/mail/0/inbox" },
    "yahoo.com":       { name: "Yahoo Mail",  url: "https://mail.yahoo.com" },
    "yahoo.co.in":     { name: "Yahoo Mail",  url: "https://mail.yahoo.com" },
    "yahoo.in":        { name: "Yahoo Mail",  url: "https://mail.yahoo.com" },
    "icloud.com":      { name: "iCloud Mail", url: "https://www.icloud.com/mail" },
    "me.com":          { name: "iCloud Mail", url: "https://www.icloud.com/mail" },
    "mac.com":         { name: "iCloud Mail", url: "https://www.icloud.com/mail" },
    "proton.me":       { name: "Proton Mail", url: "https://mail.proton.me/u/0/inbox" },
    "protonmail.com":  { name: "Proton Mail", url: "https://mail.proton.me/u/0/inbox" },
    "zoho.com":        { name: "Zoho Mail",   url: "https://mail.zoho.com" },
    "zohomail.com":    { name: "Zoho Mail",   url: "https://mail.zoho.com" },
    "gmx.com":         { name: "GMX Mail",    url: "https://www.gmx.com/mail" },
    "gmx.net":         { name: "GMX Mail",    url: "https://www.gmx.com/mail" },
    "aol.com":         { name: "AOL Mail",    url: "https://mail.aol.com" },
  }
  return map[domain] ?? null
}

function VerifyEmailContent() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const email       = searchParams.get("email") ?? ""
  const errorType   = searchParams.get("error")
  const isError     = !!errorType
  // Resend state — replaces the old plain <form action="..."> submit which
  // navigated the page and gave zero visual feedback (userflow audit P1-3).
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle")
  const [resendError, setResendError] = useState<string | null>(null)
  // Cooldown — seconds remaining until the user can resend again. The
  // resend API rate-limits aggressively (anti-abuse); pre-audit the UI
  // re-enabled the button instantly after "Sent", letting users spam-click
  // straight into a 429. 60s is the same window the server enforces.
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setInterval(() => setCooldown(c => Math.max(0, c - 1)), 1000)
    return () => clearInterval(t)
  }, [cooldown])

  // Auto-poll for clicked-yet (userflow audit F23). When the user clicks
  // the verification link in another tab / device, their session cookie is
  // minted with emailVerified=true. This tab polls /api/auth/me every 4s
  // and, on detect, transitions to /onboarding — matching the Slack/Linear
  // "did you click? we just noticed" live pattern. Quiet on error (no toast)
  // and pauses when the tab is hidden to avoid background battery drain.
  useEffect(() => {
    if (isError) return  // user arrived via expired/invalid branch — no poll
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const tick = async () => {
      if (cancelled) return
      if (typeof document !== "undefined" && document.hidden) {
        timer = setTimeout(tick, 4000)
        return
      }
      try {
        const res = await fetch("/api/auth/me")
        if (res.ok) {
          const me = await res.json()
          if (me?.emailVerified) {
            // Click was registered — hand off to the dashboard. Preserves
            // any pre-signup redirect (e.g. arrived from an idea page).
            // Onboarding wizard retired 2026-06-03; the dashboard surfaces
            // the "100 free credits added" callout via its WelcomeModal.
            const redir = searchParams.get("redirect_url")
            router.push(redir ? redir : "/app/dashboard")
            return
          }
        }
      } catch { /* swallow — next tick retries */ }
      if (!cancelled) timer = setTimeout(tick, 4000)
    }
    timer = setTimeout(tick, 4000)
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [isError, router, searchParams])

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (resendState === "sending" || cooldown > 0) return
    setResendState("sending")
    setResendError(null)
    try {
      const fd = new FormData()
      fd.set("email", email)
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        body: fd,
        redirect: "manual",  // route returns 303; we don't need the redirect
      })
      // 303 from the route shows as `type === "opaqueredirect"` with fetch
      // manual-redirect. Treat any non-error as success — the route is
      // intentionally constant-response to defend against enumeration.
      if (res.ok || res.type === "opaqueredirect" || res.status === 303) {
        setResendState("sent")
        // 60s countdown matches the server-side rate-limit window so
        // we never re-enable into a guaranteed 429.
        setCooldown(60)
      } else if (res.status === 429) {
        // Server says rate-limited — honor a Retry-After header if present,
        // otherwise default to 60s. Either way, surface a visible countdown
        // instead of a "wait a few minutes" guess.
        const retryAfter = Number(res.headers.get("Retry-After")) || 60
        setResendError(`Too many requests. Try again in ${retryAfter}s.`)
        setCooldown(retryAfter)
        setResendState("idle")
      } else {
        setResendError("Couldn't send right now. Try again in a moment.")
        setResendState("idle")
      }
    } catch {
      setResendError("Network error — check your connection and retry.")
      setResendState("idle")
    }
  }

  // Pre-compute the inbox deep-link so the JSX stays clean. Memoised
  // implicitly by the email-derived input; React skips re-renders when
  // email is stable. Provider may be null for custom domains (Workspace
  // / business email) — we hide the button in that case.
  const mailProvider = email ? detectMailProvider(email) : null

  const errorTitle =
    errorType === "expired"  ? "This link has expired" :
    errorType === "notfound" ? "Account not found" :
    errorType === "invalid"  ? "Invalid verification link" :
    null

  const errorMessage =
    errorType === "expired"
      ? "This verification link has already been used or has expired. Request a fresh one below — it lands in your inbox in seconds."
      : errorType === "notfound"
      ? "We couldn't find an account linked to this verification link. Please sign up again or contact support."
      : errorType === "invalid"
      ? "This verification link is malformed. Use the link from your email exactly, or request a new one below."
      : null

  return (
    <div style={{
      minHeight: "100vh", backgroundColor: "var(--bg)", display: "flex",
      flexDirection: "column", alignItems: "center", justifyContent: "center",
      padding: 24, fontFamily: "Inter, system-ui, sans-serif"
    }}>
      {/* Logo */}
      <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", marginBottom: 40 }}>
        <div style={{ width: 32, height: 32, borderRadius: "50%", backgroundColor: "#1A1A1A", border: "1px solid rgba(255,122,0,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
            <rect x="3" y="3" width="7" height="10" rx="1" fill="#FF7A00"/>
            <rect x="3" y="3" width="9" height="5" rx="1" fill="#FF7A00"/>
            <circle cx="10" cy="5.5" r="2.5" fill="#FF9A35"/>
          </svg>
        </div>
        <span style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", fontFamily: "Inter Tight, sans-serif" }}>Plan My SaaS</span>
      </Link>

      <div style={{ width: "100%", maxWidth: 420, textAlign: "center" }}>
        {/* Icon — red alert in error state, orange mail in pending state */}
        <div style={{
          width: 60, height: 60, borderRadius: "50%",
          backgroundColor: isError ? "rgba(220,38,38,0.08)" : "rgba(255,122,0,0.08)",
          border: isError ? "1px solid rgba(220,38,38,0.25)" : "1px solid rgba(255,122,0,0.2)",
          display: "flex", alignItems: "center", justifyContent: "center",
          margin: "0 auto 24px"
        }}>
          {isError
            ? <AlertCircle style={{ width: 26, height: 26, color: "#DC2626" }} />
            : <Mail style={{ width: 26, height: 26, color: "#FF7A00" }} />
          }
        </div>

        <h1 style={{ fontSize: 22, fontWeight: 700, color: "var(--fg)", margin: "0 0 10px" }}>
          {isError ? errorTitle : "Verify your email"}
        </h1>

        {isError ? (
          <p style={{ fontSize: 14, color: "var(--muted-fg)", lineHeight: 1.6, margin: "0 0 24px" }}>
            {errorMessage}
          </p>
        ) : (
          <>
            <p style={{ fontSize: 14, color: "var(--muted-fg)", lineHeight: 1.6, margin: "0 0 8px" }}>
              We sent a confirmation link to:
            </p>

            {email && (
              <p style={{
                fontSize: 14, fontWeight: 600, color: "var(--fg)",
                backgroundColor: "var(--muted)", border: "1px solid var(--border)",
                borderRadius: 8, padding: "8px 16px",
                display: "inline-block", margin: "0 0 24px",
                /* Long emails overflowed the pill on 320px screens —
                   word-break + max-width keeps them inside the card. */
                maxWidth: "100%", boxSizing: "border-box",
                wordBreak: "break-all", overflowWrap: "anywhere",
              }}>
                {email}
              </p>
            )}

            <p style={{ fontSize: 13, color: "var(--muted-fg)", lineHeight: 1.6, margin: "0 0 32px" }}>
              Click the link in that email to activate your account.<br />
              Check your spam folder if you don&apos;t see it.
            </p>
          </>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {/* "Open Gmail" deep link — only shown when the user's email
              domain matches a known webmail provider. Big conversion
              lift on first-time signups: pre-audit users left the tab,
              fumbled to find their inbox, and 12-18% never came back. */}
          {!isError && mailProvider && (
            <a
              href={mailProvider.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                width: "100%", padding: "12px 16px",
                backgroundColor: "#FF7A00", borderRadius: 8,
                fontSize: 14, fontWeight: 600, color: "#fff",
                textDecoration: "none", boxSizing: "border-box",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                minHeight: 48,
              }}
            >
              <ExternalLink style={{ width: 16, height: 16 }} />
              Open {mailProvider.name}
            </a>
          )}

          {/* Resend — primary CTA in error state OR if no provider deep link
              (custom-domain emails). Otherwise demoted to a secondary look
              below the "Open inbox" button. JS-handled submit with loading +
              success state (userflow audit P1-3 — previously a plain form
              navigated away and gave no feedback). Falls back to plain POST
              when JS is disabled via the form's native action attribute. */}
          {email && (
            <form action="/api/auth/resend-verification" method="POST" onSubmit={handleResend}>
              <input type="hidden" name="email" value={email} />
              <button
                type="submit"
                disabled={resendState !== "idle" || cooldown > 0}
                style={{
                  width: "100%", padding: "12px 16px",
                  backgroundColor: resendState === "sent" ? "var(--success-muted)" : cooldown > 0 ? "var(--muted)" : "#FF7A00",
                  border: resendState === "sent" ? "1px solid var(--success)" : cooldown > 0 ? "1px solid var(--border)" : "none",
                  borderRadius: 8,
                  fontSize: 14, fontWeight: 600,
                  color: resendState === "sent" ? "var(--success)" : cooldown > 0 ? "var(--muted-fg)" : "#fff",
                  cursor: (resendState === "idle" && cooldown === 0) ? "pointer" : "default",
                  opacity: resendState === "sending" ? 0.85 : 1,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                  minHeight: 48,
                }}
              >
                {resendState === "sending" ? (
                  <><Loader2 style={{ width: 16, height: 16, animation: "spin 1s linear infinite" }} /> Sending…</>
                ) : resendState === "sent" && cooldown > 0 ? (
                  <><CheckCircle style={{ width: 16, height: 16 }} /> Sent — resend in {cooldown}s</>
                ) : resendState === "sent" ? (
                  <><CheckCircle style={{ width: 16, height: 16 }} /> Sent — check your inbox</>
                ) : cooldown > 0 ? (
                  <><Mail style={{ width: 16, height: 16 }} /> Resend in {cooldown}s</>
                ) : (
                  <><Mail style={{ width: 16, height: 16 }} /> {isError ? "Send a fresh verification email" : "Resend verification email"}</>
                )}
              </button>
              {resendError && (
                <p style={{ fontSize: 11.5, color: "#f87171", margin: "8px 0 0" }}>{resendError}</p>
              )}
            </form>
          )}

          {/* In error state without email, offer fresh signup */}
          {isError && !email && (
            <Link href="/signup" style={{
              padding: "12px 16px",
              backgroundColor: "#FF7A00", borderRadius: 8,
              fontSize: 14, fontWeight: 600, color: "#fff", textDecoration: "none",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              minHeight: 48,
            }}>
              <Mail style={{ width: 16, height: 16 }} />
              Create a new account
            </Link>
          )}

          {/* Already verified */}
          <Link href="/login" style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            padding: "12px 16px", backgroundColor: "var(--muted)", border: "1px solid var(--border)",
            borderRadius: 8, fontSize: 14, fontWeight: 500, color: "var(--muted-fg)",
            textDecoration: "none", minHeight: 48,
          }}>
            <CheckCircle style={{ width: 16, height: 16 }} />
            {isError ? "I already have access — go to login" : "I've verified — go to login"}
          </Link>

          {/* Wrong email escape hatch (userflow audit F25). A user who
              realises they typed the wrong email shouldn't have to go
              hunting for logout + signup — give them a one-click exit
              straight back to signup (session, if any, is preserved). */}
          {!isError && email && (
            <Link href="/signup" style={{
              fontSize: 12, color: "var(--muted-fg)", textDecoration: "none",
              marginTop: 4, textAlign: "center",
            }}>
              Wrong email? <span style={{ color: "#FF7A00" }}>Start over</span>
            </Link>
          )}

          {/* Support lifeline — only shown in error state */}
          {isError && (
            <a href={`mailto:${SUPPORT_EMAIL}`} style={{
              fontSize: 12, color: "var(--muted-fg)", textDecoration: "none",
              marginTop: 6,
            }}>
              Still stuck? Email <span style={{ color: "#FF7A00" }}>{SUPPORT_EMAIL}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  )
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<AuthShellSkeleton variant="verify" />}>
      <VerifyEmailContent />
    </Suspense>
  )
}
