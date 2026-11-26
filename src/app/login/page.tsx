"use client"

import { Suspense, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Eye, EyeOff, Loader2, LogOut } from "lucide-react"
import { AuthShellSkeleton } from "@/components/auth/auth-shell-skeleton"
import { clearPrivateStorage } from "@/lib/private-storage"
import { SUPPORT_EMAIL } from "@/lib/edition"

/* Google SVG icon */
function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" fill="none">
      <path d="M44.5 20H24v8.5h11.8C34.7 33.9 29.8 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6-6C34.6 5.1 29.6 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21c10.5 0 20-7.8 20-21 0-1.4-.1-2.7-.5-4z" fill="#FFC107"/>
      <path d="M6.3 14.7l7 5.1C15.2 17 19.3 14 24 14c3.1 0 5.9 1.1 8.1 2.9l6-6C34.6 5.1 29.6 3 24 3 16.3 3 9.7 7.9 6.3 14.7z" fill="#FF3D00"/>
      <path d="M24 45c5.5 0 10.5-1.9 14.3-5.1l-6.6-5.6C29.8 36 27 37 24 37c-5.7 0-10.6-3.8-12.3-9l-7 5.4C8.4 41.3 15.6 45 24 45z" fill="#4CAF50"/>
      <path d="M44.5 20H24v8.5h11.8c-.9 2.9-2.8 5.3-5.3 6.9l6.6 5.6C41.7 37.5 45 31.3 45 24c0-1.4-.1-2.7-.5-4z" fill="#1976D2"/>
    </svg>
  )
}

// Inline safe-path check — avoids pulling the server-only security module
// (Prisma import) into a client bundle. Must stay in sync with
// `safeRedirectPath` in src/lib/security.ts.
function safeRedirectPath(raw: string | null): string | null {
  if (!raw) return null
  const v = raw.trim()
  if (v.length === 0 || v.length > 500) return null
  if (!v.startsWith("/")) return null
  if (v.startsWith("//") || v.startsWith("/\\")) return null
  if (/[\r\n\t]/.test(v)) return null
  const lower = v.toLowerCase()
  if (lower.includes("javascript:") || lower.includes("data:") || lower.includes("vbscript:")) return null
  return v
}

// Hoisted to module scope so the <ErrorBanner> below can share the type.
// `reset_required` = an admin ran "Force Password Reset" on the account.
// It gets its own kind because the recovery action is specific and the user
// can self-serve it: they need the reset link, not the support inbox.
type ErrKind = "auth" | "rate_limit" | "suspended" | "reset_required" | "network" | "server" | "info"
type ErrState = { kind: ErrKind; message: string; supportEmail?: string }

// Contextual error banner — switches tone + recovery hint based on the
// error kind. Replaces a flat red banner that pre-audit was used for
// every failure mode (network outage looked the same as wrong password).
function ErrorBanner({ err }: { err: ErrState }) {
  const isAmber = err.kind === "rate_limit" || err.kind === "info" || err.kind === "reset_required"
  const palette = isAmber
    ? { fg: "#f59e0b", bg: "rgba(245,158,11,0.08)", bd: "rgba(245,158,11,0.25)" }
    : { fg: "#f87171", bg: "rgba(239,68,68,0.08)", bd: "rgba(239,68,68,0.2)" }
  const hint =
    err.kind === "network"    ? "Check your internet connection and retry." :
    err.kind === "server"     ? "Our servers are having a moment — try again in a few seconds." :
    err.kind === "rate_limit" ? "Too many attempts. Wait a minute before trying again." :
    err.kind === "suspended"  ? null :  // hint replaced by mailto link below
    null
  return (
    <div style={{
      fontSize: 13, color: palette.fg,
      padding: "10px 12px", backgroundColor: palette.bg, border: `1px solid ${palette.bd}`,
      borderRadius: 6, margin: 0,
    }}>
      <div style={{ fontWeight: 500 }}>{err.message}</div>
      {hint && (
        <div style={{ marginTop: 4, fontSize: 12, opacity: 0.85 }}>{hint}</div>
      )}
      {err.kind === "suspended" && err.supportEmail && (
        <div style={{ marginTop: 6, fontSize: 12 }}>
          Need help? Email{" "}
          <a href={`mailto:${err.supportEmail}`} style={{ color: palette.fg, fontWeight: 600 }}>
            {err.supportEmail}
          </a>
        </div>
      )}
      {err.kind === "reset_required" && (
        <div style={{ marginTop: 6, fontSize: 12 }}>
          <a href="/forgot-password" style={{ color: palette.fg, fontWeight: 600 }}>
            Send me a reset link →
          </a>
        </div>
      )}
    </div>
  )
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = safeRedirectPath(searchParams.get("redirect_url")) ?? "/app/dashboard"
  const oauthError = searchParams.get("error")
  const notice = searchParams.get("notice")

  const [email, setEmail]       = useState("")
  const [password, setPassword] = useState("")
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading]   = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  // Errors carry a `kind` so the UI can switch tone (red vs amber) and
  // show contextual help (support email for suspended accounts, retry hint
  // for network errors, countdown for rate limits). Pre-audit the form
  // just rendered `data.error` as a flat red banner regardless of cause.
  // Type definition lives at module scope so <ErrorBanner> can share it.
  const [error, setError]       = useState<ErrState | null>(
    notice === "account_deleted"    ? { kind: "info", message: "Your account has been deleted. You have been successfully signed out." } :
    oauthError === "signups_closed" ? { kind: "info", message: "Sign-ups are closed on this install. Ask its administrator for an account." } :
    oauthError === "google_denied"  ? { kind: "info", message: "Google sign-in was cancelled. Try again or use email." } :
    oauthError === "google_token"   ? { kind: "auth", message: "Google authentication failed. Please try again." } :
    oauthError === "google_server"  ? { kind: "server", message: "Server error during Google sign-in. Try again in a moment." } :
    oauthError === "google_email_unverified" ? { kind: "auth", message: "Google hasn't verified the email on that account, so we can't sign you in with it. Verify it with Google, or sign in with email." } :
    oauthError === "google_no_email" ? { kind: "auth", message: "Google didn't share an email address for that account. Sign in with email instead." } :
    // The Google callback enforces the same access gates as the password
    // form and redirects here with a reason. Without these two cases the
    // user would be bounced back to a blank login page with no explanation.
    oauthError === "account_suspended" ?
      { kind: "suspended", message: "This account has been suspended. Contact support for assistance.", supportEmail: SUPPORT_EMAIL } :
    oauthError === "password_reset_required" ?
      { kind: "reset_required", message: "A password reset is required on this account before you can sign in." } :
    null
  )

  // Check if user is already logged in
  const [existingUser, setExistingUser] = useState<{ name?: string; email?: string } | null>(null)
  const [activeWorkspaceSummary, setActiveWorkspaceSummary] = useState<{ name: string; plan: string } | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    // Fetch user + active workspace in parallel so the "already signed in"
    // banner can show which workspace + plan the user is about to re-enter
    // (userflow audit P1-4). Users with 3+ workspaces can't otherwise tell
    // which one "Go to Dashboard" will land on.
    Promise.all([
      fetch("/api/auth/me").then(r => r.ok ? r.json() : null),
      fetch("/api/workspaces/active").then(r => r.ok ? r.json() : { id: null }),
      fetch("/api/workspaces").then(r => r.ok ? r.json() : []),
    ])
      .then(([user, active, list]) => {
        if (user?.email) setExistingUser(user)
        if (active?.id && Array.isArray(list)) {
          const ws = list.find((w: { id: string }) => w.id === active.id)
          if (ws) setActiveWorkspaceSummary({ name: ws.name, plan: ws.plan ?? "free" })
        }
      })
      .catch(() => {})
      .finally(() => setCheckingSession(false))
  }, [])

  const handleLogout = async () => {
    setLoggingOut(true)
    // Private things kept in this browser (Nova chats, Growth settings) go too.
    clearPrivateStorage()
    await fetch("/api/auth/logout", { method: "POST" })
    setExistingUser(null)
    setLoggingOut(false)
    router.refresh()
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError(null)

    let res: Response
    try {
      res = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
    } catch {
      // Network failure (offline, DNS, CORS, fetch abort) → no HTTP status
      // to branch on. Tell the user the most actionable thing.
      setError({ kind: "network", message: "Couldn't reach our servers. Check your connection and try again." })
      setLoading(false); return
    }

    const data = await res.json().catch(() => ({} as { error?: string; code?: string }))
    if (!res.ok) {
      // Special case: unverified email — bounce to verify-email instead
      // of showing an in-form error. Pre-existing UX, preserved.
      if (data.code === "EMAIL_NOT_VERIFIED") {
        router.push(`/verify-email?email=${encodeURIComponent(email)}`)
        return
      }
      // Pick a kind from HTTP status + server-set code so the UI can
      // pick tone (red vs amber) and offer a contextual recovery action.
      const kind: ErrKind =
        data.code === "ACCOUNT_SUSPENDED"        ? "suspended" :
        data.code === "PASSWORD_RESET_REQUIRED"  ? "reset_required" :
        data.code === "PASSWORD_NOT_SET"         ? "info" :
        res.status === 429 ? "rate_limit" :
        res.status >= 500 ? "server" :
        res.status === 401 || res.status === 403 ? "auth" :
        "auth"
      setError({
        kind,
        message: data.error ?? "Invalid credentials",
        ...(kind === "suspended" ? { supportEmail: SUPPORT_EMAIL } : {}),
      })
      setLoading(false); return
    }
    router.push(redirectTo)
    router.refresh()
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--bg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "Inter, system-ui, sans-serif" }}>
      <Link href="/" style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none", marginBottom: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", backgroundColor: "#1A1A1A", border: "1px solid rgba(255,122,0,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="16" height="16" viewBox="0 0 18 18" fill="none"><rect x="3" y="3" width="7" height="10" rx="1" fill="#FF7A00"/><rect x="3" y="3" width="9" height="5" rx="1" fill="#FF7A00"/><circle cx="10" cy="5.5" r="2.5" fill="#FF9A35"/></svg>
          </div>
          <span style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", fontFamily: "Inter Tight, sans-serif" }}>Plan My SaaS</span>
        </div>
      </Link>

      {/* Already logged in banner */}
      {existingUser && (
        <div style={{
          width: "100%", maxWidth: 400, marginBottom: 14,
          backgroundColor: "rgba(255,122,0,0.06)", border: "1px solid rgba(255,122,0,0.2)",
          borderRadius: 10, padding: "12px 14px",
        }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", marginBottom: 3 }}>
            You&apos;re already signed in
          </div>
          <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginBottom: 10 }}>
            Signed in as <strong style={{ color: "var(--fg)" }}>{existingUser.email}</strong>
            {activeWorkspaceSummary && (
              <>
                {" "}·{" "}
                <span style={{ color: "var(--fg)" }}>{activeWorkspaceSummary.name}</span>
                <span style={{
                  marginLeft: 6,
                  padding: "1px 6px",
                  borderRadius: 999,
                  fontSize: 9.5,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: 0.3,
                  backgroundColor: activeWorkspaceSummary.plan === "free"
                    ? "var(--muted)"
                    : "rgba(255,122,0,0.12)",
                  color: activeWorkspaceSummary.plan === "free"
                    ? "var(--muted-fg)"
                    : "#FF7A00",
                  border: activeWorkspaceSummary.plan === "free"
                    ? "1px solid var(--border)"
                    : "1px solid rgba(255,122,0,0.3)",
                }}>
                  {activeWorkspaceSummary.plan}
                </span>
              </>
            )}
          </div>
          {/* Two-button row stacks below 380px — pre-audit they overflowed
              horizontally on iPhone SE. */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <Link href="/app/dashboard" style={{
              padding: "7px 12px", borderRadius: 6, fontSize: 12.5, fontWeight: 600,
              backgroundColor: "#FF7A00", color: "#fff", textDecoration: "none",
              display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
              flex: "1 1 160px",
            }}>
              Go to Dashboard →
            </Link>
            <button onClick={handleLogout} disabled={loggingOut} style={{
              padding: "7px 12px", borderRadius: 6, fontSize: 12.5, fontWeight: 600,
              backgroundColor: "transparent", color: "var(--muted-fg)",
              border: "1px solid var(--border)", cursor: "pointer",
              display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
              flex: "1 1 140px",
            }}>
              {loggingOut ? <Loader2 style={{ width: 13, height: 13 }} /> : <LogOut style={{ width: 13, height: 13 }} />}
              Sign Out & Switch
            </button>
          </div>
        </div>
      )}

      <div style={{ width: "100%", maxWidth: 380, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: "clamp(18px, 4vw, 26px)", boxSizing: "border-box" }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "var(--fg)", marginBottom: 4 }}>Welcome back</h2>
        <p style={{ fontSize: 12.5, color: "var(--muted-fg)", marginBottom: 18 }}>Sign in to your account to continue.</p>

        {/* Google Button — preserve redirect_url so clicking it from, e.g.,
            /login?redirect_url=/app/projects/new keeps the user on their
            intended destination after OAuth (userflow audit P3). Signup
            page was already doing this; login was the missing half. */}
        {/* Google Button — 2026-06-02 promoted to primary visual CTA.
            See /signup/page.tsx for the full rationale; this is the
            mirror-image change so login + signup share the same Google-
            first hierarchy. */}
        <a
          href={searchParams.get("redirect_url")
            ? `/api/auth/google?redirect_url=${encodeURIComponent(safeRedirectPath(searchParams.get("redirect_url")) ?? "/app/dashboard")}`
            : "/api/auth/google"}
          style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 9,
            width: "100%", padding: "12px 14px", borderRadius: 7,
            border: "1.5px solid rgba(255,122,0,0.45)",
            backgroundColor: "var(--bg)",
            boxShadow: "0 2px 8px rgba(255,122,0,0.12)",
            fontSize: 13, fontWeight: 600, color: "var(--fg)",
            textDecoration: "none", cursor: "pointer",
            transition: "background 0.15s, border-color 0.15s, box-shadow 0.15s, transform 0.12s",
            boxSizing: "border-box",
          }}
          onMouseEnter={e => {
            e.currentTarget.style.backgroundColor = "rgba(255,122,0,0.06)"
            e.currentTarget.style.borderColor = "#FF7A00"
            e.currentTarget.style.boxShadow = "0 4px 14px rgba(255,122,0,0.20)"
            e.currentTarget.style.transform = "translateY(-1px)"
          }}
          onMouseLeave={e => {
            e.currentTarget.style.backgroundColor = "var(--bg)"
            e.currentTarget.style.borderColor = "rgba(255,122,0,0.45)"
            e.currentTarget.style.boxShadow = "0 2px 8px rgba(255,122,0,0.12)"
            e.currentTarget.style.transform = "translateY(0)"
          }}
        >
          <GoogleIcon />
          Continue with Google
        </a>

        {/* Divider */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0" }}>
          <div style={{ flex: 1, height: 1, backgroundColor: "var(--border)" }} />
          <span style={{ fontSize: 11, color: "var(--muted-fg)", whiteSpace: "nowrap" }}>or sign in with email</span>
          <div style={{ flex: 1, height: 1, backgroundColor: "var(--border)" }} />
        </div>

        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 5 }}>Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="Enter your email" autoComplete="email"
              style={{ width: "100%", padding: "9px 12px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 7, fontSize: 14, color: "var(--fg)", outline: "none", boxSizing: "border-box" }} />
          </div>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
              <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)" }}>Password</label>
              <Link href="/forgot-password" style={{ fontSize: 12, color: "#FF7A00", textDecoration: "none" }}>Forgot?</Link>
            </div>
            <div style={{ position: "relative" }}>
              {/* autoComplete="current-password" — critical for browser
                  password manager autofill on returning visits. Was
                  "new-password" prior to mobile audit (login L6). */}
              <input type={showPass ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required placeholder="Enter your password" autoComplete="current-password"
                style={{ width: "100%", padding: "9px 38px 9px 12px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 7, fontSize: 14, color: "var(--fg)", outline: "none", boxSizing: "border-box" }} />
              <button
                type="button"
                onClick={() => setShowPass(s => !s)}
                aria-label={showPass ? "Hide password" : "Show password"}
                aria-pressed={showPass}
                style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", display: "flex", alignItems: "center", justifyContent: "center", width: 30, height: 30, borderRadius: 5, padding: 0 }}
              >
                {showPass ? <EyeOff style={{ width: 14, height: 14 }} /> : <Eye style={{ width: 14, height: 14 }} />}
              </button>
            </div>
          </div>
          {error && <ErrorBanner err={error} />}
          {/* Email submit — outline pill so the Google button above reads
              as the primary CTA. Matches the signup change. */}
          <button type="submit" disabled={loading} style={{
            width: "100%", padding: "9px",
            background: "transparent",
            border: "1px solid rgba(255,122,0,0.45)",
            borderRadius: 7,
            fontSize: 13, fontWeight: 600,
            color: "#FF7A00",
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.7 : 1,
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            marginTop: 2,
            transition: "background 0.15s, border-color 0.15s",
          }}
            onMouseEnter={e => {
              if (loading) return
              e.currentTarget.style.backgroundColor = "rgba(255,122,0,0.08)"
              e.currentTarget.style.borderColor = "rgba(255,122,0,0.7)"
            }}
            onMouseLeave={e => {
              e.currentTarget.style.backgroundColor = "transparent"
              e.currentTarget.style.borderColor = "rgba(255,122,0,0.45)"
            }}
          >
            {loading ? <><Loader2 style={{ width: 14, height: 14 }} /> Signing in…</> : "Sign In"}
          </button>
        </form>
      </div>

      {/* Signup CTA block — carries the "100 free credits" offer parity
          with the signup page, converts hesitant first-timers who land
          here by mistake. */}
      <div style={{ marginTop: 20, width: "100%", maxWidth: 400, textAlign: "center" }}>
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 7,
          padding: "6px 11px", borderRadius: 8, marginBottom: 10,
          backgroundColor: "rgba(255,122,0,0.08)",
          border: "1px solid rgba(255,122,0,0.22)",
          fontFamily: "Inter Tight, sans-serif",
        }}>
          <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
            <path d="M6 0.5L1.5 6h3L4 10.5L9.5 5h-3L7 0.5H6Z" fill="#FF7A00"/>
          </svg>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "#FF7A00", letterSpacing: "-0.005em" }}>
            Self-hosted
          </span>
          <span style={{ width: 3, height: 3, borderRadius: "50%", backgroundColor: "var(--muted-fg)", opacity: 0.4 }} />
          <span style={{ fontSize: 11, color: "var(--muted-fg)", fontWeight: 500 }}>
            runs on your own AI keys
          </span>
        </div>
        <p style={{ fontSize: 13, color: "var(--muted-fg)", margin: 0 }}>
          Don&apos;t have an account?{" "}
          <Link href="/signup" style={{ color: "#FF7A00", textDecoration: "none", fontWeight: 600 }}>Create one</Link>
        </p>
      </div>
    </div>
  )
}

const srOnly: React.CSSProperties = {
  position: "absolute", width: 1, height: 1, padding: 0, margin: -1,
  overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap", border: 0,
}

export default function LoginPage() {
  return (
    <>
      {/* JSON-LD as a native script tag — `next/script` triggers the
          React 19 "scripts inside React components are never executed
          when rendering on the client" warning, but JSON-LD is metadata
          (not executable JS), so it doesn't need next/script's loading
          strategy. SSR-rendered, picked up by Google fine. */}
      <h1 style={srOnly}>Log in to PlanMySaaS</h1>
      <Suspense fallback={<AuthShellSkeleton variant="form" />}>
        <LoginForm />
      </Suspense>
    </>
  )
}
