"use client"

import { useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Eye, EyeOff, Loader2 } from "lucide-react"
import { Suspense } from "react"
import { AuthShellSkeleton } from "@/components/auth/auth-shell-skeleton"
import { suggestEmail } from "@/lib/email-suggest"
import { track, trackConversion } from "@/lib/track"
import { PasswordStrengthMeter } from "@/components/ui/password-strength-meter"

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

// Inline safe-path check — keeps the page self-contained (no server-only
// Prisma import leaking into the client bundle). Must stay in sync with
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

// Hoisted to module scope — shared with the contextual <ErrorBanner> below.
type ErrKind = "validation" | "exists" | "rate_limit" | "network" | "server"
type ErrState = { kind: ErrKind; message: string; existsEmail?: string }

// Contextual signup error banner. The "exists" case is the highest-impact —
// pre-audit a returning user trying to sign up saw a flat "Account exists"
// banner with no path forward; now we offer a one-click sign-in CTA that
// preserves the redirect_url through to /login.
function ErrorBanner({ err, loginHref }: { err: ErrState; loginHref: string }) {
  const isAmber = err.kind === "rate_limit" || err.kind === "exists"
  const palette = isAmber
    ? { fg: "#f59e0b", bg: "rgba(245,158,11,0.08)", bd: "rgba(245,158,11,0.25)" }
    : { fg: "#f87171", bg: "rgba(239,68,68,0.08)", bd: "rgba(239,68,68,0.2)" }
  const hint =
    err.kind === "network"    ? "Check your internet connection and retry." :
    err.kind === "server"     ? "Our servers are having a moment — try again in a few seconds." :
    err.kind === "rate_limit" ? "Too many attempts. Wait a minute before trying again." :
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
      {err.kind === "exists" && (
        <div style={{ marginTop: 6, fontSize: 12 }}>
          Already have an account?{" "}
          <Link href={loginHref} style={{ color: palette.fg, fontWeight: 600 }}>
            Sign in instead
          </Link>
        </div>
      )}
    </div>
  )
}

function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectUrl = safeRedirectPath(searchParams.get("redirect_url"))

  const [name, setName]         = useState("")
  const [email, setEmail]       = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm]   = useState("")
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState<ErrState | null>(null)

  // Typo suggestion computed locally — cheap Levenshtein, no network.
  const emailSuggestion = useMemo(() => suggestEmail(email), [email])

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    // Client-side email check — surfaced as `validation` kind so the
    // banner stays neutral red without "wait" hints (server didn't fail).
    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError({ kind: "validation", message: "Please enter a valid email address." }); return
    }
    const domain = trimmedEmail.split("@")[1]
    if (!domain || domain.length < 3 || !domain.includes(".")) {
      setError({ kind: "validation", message: "Please enter a valid email domain." }); return
    }
    if (password.length < 8) { setError({ kind: "validation", message: "Password must be at least 8 characters" }); return }
    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      setError({ kind: "validation", message: "Password must include at least one letter and one number" }); return
    }
    // Confirm-password — catches a single typo before account lockout becomes
    // the user's only recovery path (userflow audit P0-4).
    if (password !== confirm) { setError({ kind: "validation", message: "Passwords don't match" }); return }
    setLoading(true); setError(null)
    track("signup.submitted", { method: "email", has_name: !!name.trim() })

    let res: Response
    try {
      res = await fetch("/api/auth/signup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name }),
      })
    } catch {
      setError({ kind: "network", message: "Couldn't reach our servers. Check your connection and try again." })
      setLoading(false)
      track("signup.failed", { reason: "network" })
      return
    }

    const data = await res.json().catch(() => ({} as { error?: string }))
    if (!res.ok) {
      // Branch on HTTP status so we can surface the right recovery path.
      // 409 is the highest-impact case — the user has an account; we should
      // offer "Sign in instead" instead of leaving them stuck on signup.
      const kind: ErrKind =
        res.status === 409 ? "exists" :
        res.status === 429 ? "rate_limit" :
        res.status >= 500 ? "server" :
        "validation"
      setError({
        kind,
        message: data.error ?? "Signup failed",
        ...(kind === "exists" ? { existsEmail: trimmedEmail } : {}),
      })
      setLoading(false)
      track("signup.failed", { reason: data.error ?? "unknown" })
      return
    }
    setLoading(false)
    track("signup.success", { method: "email" })
    // Canonical GA4 conversion event (docs/seo-setup-runbook.md Step 6).
    // Name must match the runbook so the "Mark as conversion" toggle in
    // GA4 → Admin → Events lands on the right row.
    trackConversion("sign_up", { method: "email" })
    // Preserve redirect_url through email verification
    const verifyUrl = `/verify-email?email=${encodeURIComponent(email)}${redirectUrl ? `&redirect_url=${encodeURIComponent(redirectUrl)}` : ""}`
    router.push(verifyUrl)
  }

  // Build Google OAuth URL with redirect
  const googleUrl = redirectUrl
    ? `/api/auth/google?redirect_url=${encodeURIComponent(redirectUrl)}`
    : "/api/auth/google"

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

      <div style={{ width: "100%", maxWidth: 400, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14, padding: "clamp(20px, 5vw, 32px)", boxSizing: "border-box" }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: "var(--fg)", marginBottom: 6 }}>Create your account</h2>
        <p style={{ fontSize: 13, color: "var(--muted-fg)", marginBottom: 14 }}>Start building your SaaS blueprint today.</p>

        {/* 100 free credits badge — headline offer, no credit card */}
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 7,
          padding: "6px 11px", borderRadius: 8, marginBottom: 22,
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

        {/* Google Button — 2026-06-02 promoted to primary visual CTA.
            Brand-orange border + subtle shadow signals "this is the
            recommended path"; Google's official logo + neutral background
            still respect Google brand guidelines (a fully orange Google
            button feels off-brand to users). The email form below is now
            visually de-emphasized (outline submit button) so the
            hierarchy reads: Google primary → email fallback. */}
        <a
          href={googleUrl}
          style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
            width: "100%", padding: "14px 16px", borderRadius: 8,
            border: "1.5px solid rgba(255,122,0,0.45)",
            backgroundColor: "var(--bg)",
            boxShadow: "0 2px 8px rgba(255,122,0,0.12)",
            fontSize: 14, fontWeight: 600, color: "var(--fg)",
            textDecoration: "none", cursor: "pointer",
            transition: "background 0.15s, border-color 0.15s, box-shadow 0.15s, transform 0.12s",
            boxSizing: "border-box", minHeight: 52,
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
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "20px 0" }}>
          <div style={{ flex: 1, height: 1, backgroundColor: "var(--border)" }} />
          <span style={{ fontSize: 11, color: "var(--muted-fg)", whiteSpace: "nowrap" }}>or sign up with email</span>
          <div style={{ flex: 1, height: 1, backgroundColor: "var(--border)" }} />
        </div>

        <form onSubmit={handleSignup} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Full Name</label>
            <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="John Smith" autoComplete="name" maxLength={80}
              style={{ width: "100%", padding: "12px 14px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 7, fontSize: 16, color: "var(--fg)", outline: "none", boxSizing: "border-box", minHeight: 44 }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@company.com" autoComplete="email"
              style={{ width: "100%", padding: "12px 14px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 7, fontSize: 16, color: "var(--fg)", outline: "none", boxSizing: "border-box", minHeight: 44 }} />
            {/* Typo suggester (userflow audit P1-8) — catches gmail.con,
                yaho.com, etc. before the verification email silently bounces. */}
            {emailSuggestion && emailSuggestion !== email && (
              <p style={{ fontSize: 11.5, color: "var(--muted-fg)", margin: "5px 0 0" }}>
                Did you mean{" "}
                <button
                  type="button"
                  onClick={() => setEmail(emailSuggestion)}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    color: "#FF7A00",
                    cursor: "pointer",
                    fontSize: "inherit",
                    fontWeight: 600,
                    textDecoration: "underline",
                  }}
                >
                  {emailSuggestion}
                </button>
                ?
              </p>
            )}
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Password</label>
            <div style={{ position: "relative" }}>
              <input type={showPass ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required placeholder="Min. 8 characters" autoComplete="new-password"
                style={{ width: "100%", padding: "12px 44px 12px 14px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 7, fontSize: 16, color: "var(--fg)", outline: "none", boxSizing: "border-box", minHeight: 44 }} />
              <button
                type="button"
                onClick={() => setShowPass(s => !s)}
                aria-label={showPass ? "Hide password" : "Show password"}
                aria-pressed={showPass}
                style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", display: "flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 6, padding: 0 }}
              >
                {showPass ? <EyeOff style={{ width: 16, height: 16 }} /> : <Eye style={{ width: 16, height: 16 }} />}
              </button>
            </div>
            <PasswordStrengthMeter password={password} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Confirm password</label>
            <input
              type={showPass ? "text" : "password"}
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              required
              placeholder="Re-enter password"
              autoComplete="new-password"
              style={{
                width: "100%", padding: "12px 14px",
                backgroundColor: "var(--muted)",
                border: `1px solid ${confirm && confirm !== password ? "#f87171" : "var(--border)"}`,
                borderRadius: 7, fontSize: 16, color: "var(--fg)",
                outline: "none", boxSizing: "border-box", minHeight: 44,
              }}
            />
            {confirm && confirm !== password && (
              <p style={{ fontSize: 12, color: "#f87171", margin: "4px 0 0" }}>Passwords don&apos;t match</p>
            )}
          </div>

          {error && <ErrorBanner err={error} loginHref={redirectUrl ? `/login?redirect_url=${encodeURIComponent(redirectUrl)}` : "/login"} />}

          {/* Email submit — 2026-06-02 downgraded from gradient solid to
              brand outline so the visual hierarchy reads Google → email,
              not Google → Email (where the orange-fill button caught the
              eye and beat the Google CTA). Outline matches NovaButton
              outline / Generate All pill convention. */}
          <button type="submit" disabled={loading} style={{
            width: "100%", padding: "12px",
            background: "transparent",
            border: "1px solid rgba(255,122,0,0.45)",
            borderRadius: 7,
            fontSize: 14, fontWeight: 600,
            color: "#FF7A00",
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.7 : 1,
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            minHeight: 48,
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
            {loading ? <><Loader2 style={{ width: 16, height: 16 }} /> Creating account…</> : "Create Account"}
          </button>
        </form>
      </div>

      <p style={{ marginTop: 20, fontSize: 13, color: "var(--muted-fg)" }}>
        Already have an account?{" "}
        <Link href={redirectUrl ? `/login?redirect_url=${encodeURIComponent(redirectUrl)}` : "/login"} style={{ color: "#FF7A00", textDecoration: "none" }}>Sign in</Link>
      </p>
    </div>
  )
}

const srOnly: React.CSSProperties = {
  position: "absolute", width: 1, height: 1, padding: 0, margin: -1,
  overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap", border: 0,
}

export default function SignupPage() {
  return (
    <>
      {/* JSON-LD as native script tag — see comment in src/app/login/page.tsx
          for the full reasoning. tl;dr: next/script triggers React 19's
          "scripts not executed on client" warning, but JSON-LD is metadata
          (not executable JS) so it doesn't need next/script's loader. */}
      <h1 style={srOnly}>Sign up for PlanMySaaS</h1>
      <Suspense fallback={<AuthShellSkeleton variant="form" />}>
        <SignupForm />
      </Suspense>
    </>
  )
}
