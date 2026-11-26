"use client"

import { Suspense, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Eye, EyeOff, Loader2, Check, AlertCircle, Lock } from "lucide-react"
import { PasswordStrengthMeter } from "@/components/ui/password-strength-meter"
import { AuthShellSkeleton } from "@/components/auth/auth-shell-skeleton"

const inputStyle: React.CSSProperties = {
  // 16px font + 44px min-height: prevents iOS zoom-on-focus and meets
  // Apple HIG touch-target minimum. Was 13px / 36px tall pre-mobile-audit.
  width: "100%", padding: "12px 14px", backgroundColor: "var(--muted)",
  border: "1px solid var(--border)", borderRadius: 7, fontSize: 16,
  color: "var(--fg)", outline: "none", boxSizing: "border-box", minHeight: 44,
}

function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()

  // Hold the token/userId in component state so the page-level URL can be
  // scrubbed on mount. Reading from searchParams alone would work, but the
  // query string stays visible in the address bar / screenshots / history
  // sync until replacement. (userflow audit P1-7)
  const [token, setToken] = useState<string | null>(() => searchParams.get("token"))
  const [userId, setUserId] = useState<string | null>(() => searchParams.get("userId"))

  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState("")

  const validLink = !!(token && userId)

  useEffect(() => {
    if (!validLink) {
      setError("Invalid or expired reset link. Please request a new one.")
      return
    }
    // Remove the token + userId from the URL bar once we've captured them
    // into state. `history.replaceState` keeps the same history entry so
    // back-nav still lands on whatever the user was doing before, and the
    // stripped URL is what future screenshots / clipboard copies show.
    if (typeof window !== "undefined" && window.history?.replaceState) {
      try {
        window.history.replaceState(null, "", "/reset-password")
      } catch { /* silent — non-critical */ }
    }
  }, [validLink])

  // Keep setters lint-happy (state is read-only for the user after mount).
  void setToken; void setUserId

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { setError("Password must be at least 8 characters"); return }
    if (password !== confirm) { setError("Passwords don't match"); return }
    setLoading(true); setError("")

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, userId, password }),
      })
      const data = await res.json()
      setLoading(false)

      if (!res.ok) { setError(data.error ?? "Something went wrong"); return }
      setDone(true)
      setTimeout(() => router.push("/login"), 2500)
    } catch {
      setLoading(false)
      setError("Network error. Please try again.")
    }
  }

  if (done) {
    return (
      <div style={{ minHeight: "100vh", backgroundColor: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "Inter, system-ui, sans-serif" }}>
        <div style={{ maxWidth: 400, textAlign: "center" }}>
          <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: "var(--success-muted)", border: "1px solid var(--success)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
            <Check style={{ width: 24, height: 24, color: "var(--success)" }} />
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: "var(--fg)", marginBottom: 8 }}>Password updated!</h2>
          <p style={{ fontSize: 13, color: "var(--muted-fg)" }}>Redirecting you to login…</p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--bg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "Inter, system-ui, sans-serif" }}>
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

      <div style={{ width: "100%", maxWidth: 400, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14, padding: "clamp(20px, 5vw, 32px)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "rgba(255,122,0,0.08)", border: "1px solid rgba(255,122,0,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Lock style={{ width: 16, height: 16, color: "#FF7A00" }} />
          </div>
          <div>
            <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--fg)", margin: 0 }}>Set new password</h1>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0 }}>Must be at least 8 characters.</p>
          </div>
        </div>

        {error && (
          <div style={{ padding: "12px 14px", backgroundColor: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 8, marginBottom: 16 }}>
            <p style={{ margin: 0, fontSize: 13, color: "#f87171", display: "flex", alignItems: "flex-start", gap: 6 }}>
              <AlertCircle style={{ width: 14, height: 14, flexShrink: 0, marginTop: 1 }} />
              {error}
            </p>
            {!validLink && (
              <Link href="/forgot-password" style={{ display: "block", marginTop: 10, fontSize: 12, color: "#FF7A00", textDecoration: "none" }}>
                Request a new reset link →
              </Link>
            )}
          </div>
        )}

        {validLink && (
          <form onSubmit={handleReset} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>New password</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  required
                  autoComplete="new-password"
                  style={{ ...inputStyle, paddingRight: 44 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(s => !s)}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  aria-pressed={showPw}
                  style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 0, display: "flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 6 }}
                >
                  {showPw ? <EyeOff style={{ width: 16, height: 16 }} /> : <Eye style={{ width: 16, height: 16 }} />}
                </button>
              </div>
              <PasswordStrengthMeter password={password} />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Confirm password</label>
              <input
                type={showPw ? "text" : "password"}
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="Re-enter new password"
                required
                autoComplete="new-password"
                style={{ ...inputStyle, borderColor: confirm && confirm !== password ? "#ef4444" : "var(--border)" }}
              />
              {confirm && confirm !== password && (
                <p style={{ fontSize: 12, color: "#f87171", margin: "4px 0 0" }}>Passwords don&apos;t match</p>
              )}
            </div>

            {error && validLink && (
              <p style={{ margin: 0, fontSize: 13, color: "#f87171", display: "flex", alignItems: "center", gap: 5 }}>
                <AlertCircle style={{ width: 14, height: 14 }} />{error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{ width: "100%", padding: "12px", background: "#FF7A00", border: "none", borderRadius: 7, fontSize: 14, fontWeight: 600, color: "#fff", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 48 }}
            >
              {loading ? <><Loader2 style={{ width: 16, height: 16 }} className="animate-spin" />Updating…</> : "Update Password"}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthShellSkeleton variant="form" />}>
      <ResetPasswordForm />
    </Suspense>
  )
}
