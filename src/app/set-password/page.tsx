"use client"

import { Suspense, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Eye, EyeOff, Loader2, Check, AlertCircle, BookOpen } from "lucide-react"
import { PasswordStrengthMeter } from "@/components/ui/password-strength-meter"
import { SUPPORT_EMAIL } from "@/lib/edition"

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "9px 12px", backgroundColor: "var(--muted)",
  border: "1px solid var(--border)", borderRadius: 7, fontSize: 13,
  color: "var(--fg)", outline: "none", boxSizing: "border-box",
}

function SetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [token]  = useState<string | null>(() => searchParams.get("token"))
  const [userId] = useState<string | null>(() => searchParams.get("userId"))

  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState("")

  const validLink = !!(token && userId)

  useEffect(() => {
    if (!validLink) {
      setError(`Invalid or expired activation link. Check your email or contact ${SUPPORT_EMAIL}.`)
      return
    }
    // Strip token + userId from address bar so screenshots / history don't
    // leak a still-valid one-shot activation token. Same pattern as
    // /reset-password (userflow audit P1-7).
    if (typeof window !== "undefined" && window.history?.replaceState) {
      try { window.history.replaceState(null, "", "/set-password") }
      catch { /* silent — non-critical */ }
    }
  }, [validLink])

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { setError("Password must be at least 8 characters"); return }
    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      setError("Password must include at least one letter and one number"); return
    }
    if (password !== confirm) { setError("Passwords don't match"); return }
    setLoading(true); setError("")

    try {
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, userId, password }),
      })
      const data = await res.json()
      setLoading(false)

      if (!res.ok) { setError(data.error ?? "Something went wrong"); return }
      setDone(true)
      // Auto-login was set in the response cookie. Send buyer straight to
      // the dashboard with My Books pre-opened.
      setTimeout(() => router.push("/app/dashboard?tab=my-books"), 1800)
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
          <h2 style={{ fontSize: 20, fontWeight: 700, color: "var(--fg)", marginBottom: 8 }}>Account activated!</h2>
          <p style={{ fontSize: 13, color: "var(--muted-fg)" }}>Taking you to your library…</p>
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

      <div style={{ width: "100%", maxWidth: 420, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14, padding: 32 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "rgba(255,122,0,0.08)", border: "1px solid rgba(255,122,0,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <BookOpen style={{ width: 16, height: 16, color: "#FF7A00" }} />
          </div>
          <div>
            <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--fg)", margin: 0 }}>Activate your dashboard</h1>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0 }}>Set a password to access your book anytime.</p>
          </div>
        </div>

        <div style={{ padding: "10px 12px", backgroundColor: "rgba(255,122,0,0.06)", border: "1px solid rgba(255,122,0,0.18)", borderRadius: 8, marginBottom: 16 }}>
          <p style={{ margin: 0, fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.55 }}>
            Your purchase came with a free PlanMySaaS account. Set a password and your book PDF will be available in <strong style={{ color: "var(--fg)" }}>My Books</strong> whenever you need it.
          </p>
        </div>

        {error && (
          <div style={{ padding: "12px 14px", backgroundColor: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 8, marginBottom: 16 }}>
            <p style={{ margin: 0, fontSize: 13, color: "#f87171", display: "flex", alignItems: "flex-start", gap: 6 }}>
              <AlertCircle style={{ width: 14, height: 14, flexShrink: 0, marginTop: 1 }} />
              {error}
            </p>
            {!validLink && (
              <Link href="/login" style={{ display: "block", marginTop: 10, fontSize: 12, color: "#FF7A00", textDecoration: "none" }}>
                Already have an account? Sign in →
              </Link>
            )}
          </div>
        )}

        {validLink && (
          <form onSubmit={handleActivate} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Choose a password</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Min. 8 characters · letters + numbers"
                  required
                  style={{ ...inputStyle, paddingRight: 38 }}
                />
                <button type="button" onClick={() => setShowPw(s => !s)} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 0 }}>
                  {showPw ? <EyeOff style={{ width: 14, height: 14 }} /> : <Eye style={{ width: 14, height: 14 }} />}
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
                placeholder="Re-enter password"
                required
                style={{ ...inputStyle, borderColor: confirm && confirm !== password ? "#ef4444" : "var(--border)" }}
              />
              {confirm && confirm !== password && (
                <p style={{ fontSize: 11, color: "#f87171", margin: "4px 0 0" }}>Passwords don&apos;t match</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{ width: "100%", padding: "10px", background: "#FF7A00", border: "none", borderRadius: 7, fontSize: 13, fontWeight: 600, color: "#fff", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            >
              {loading ? <><Loader2 style={{ width: 14, height: 14 }} className="animate-spin" />Activating…</> : "Activate & open my library"}
            </button>

            <p style={{ margin: "4px 0 0", fontSize: 11, color: "var(--muted-fg)", textAlign: "center" }}>
              Already activated? <Link href="/login" style={{ color: "#FF7A00", textDecoration: "none" }}>Sign in</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  )
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", backgroundColor: "var(--bg)" }} />}>
      <SetPasswordForm />
    </Suspense>
  )
}
