"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Mail, Loader2, CheckCircle, ArrowLeft } from "lucide-react"

export default function ForgotPasswordPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) { setError("Email is required"); return }
    setLoading(true); setError("")

    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim() }),
    })

    setLoading(false)
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error || "Something went wrong. Please try again.")
      return
    }
    setSuccess(true)
  }

  if (success) {
    return (
      <div style={{ minHeight: "100vh", backgroundColor: "var(--bg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "Inter, system-ui, sans-serif" }}>
        <div style={{ maxWidth: 400, textAlign: "center" }}>
          <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: "var(--success-muted)", border: "1px solid var(--success)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
            <CheckCircle style={{ width: 24, height: 24, color: "var(--success)" }} />
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: "var(--fg)", marginBottom: 8 }}>Check your inbox</h2>
          <p style={{ fontSize: 13, color: "var(--muted-fg)", lineHeight: 1.7 }}>
            If <strong style={{ color: "var(--fg)" }}>{email}</strong> is registered, you'll receive a password reset link shortly.
          </p>
          <Link href="/login" style={{ display: "inline-block", marginTop: 24, fontSize: 13, color: "#FF7A00", textDecoration: "none" }}>
            ← Back to login
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--bg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "Inter, system-ui, sans-serif" }}>
      <Link href="/" style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none", marginBottom: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}><div style={{ width: 32, height: 32, borderRadius: "50%", backgroundColor: "#1A1A1A", border: "1px solid rgba(255,122,0,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="16" height="16" viewBox="0 0 18 18" fill="none"><rect x="3" y="3" width="7" height="10" rx="1" fill="#FF7A00"/><rect x="3" y="3" width="9" height="5" rx="1" fill="#FF7A00"/><circle cx="10" cy="5.5" r="2.5" fill="#FF9A35"/></svg></div><span style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", fontFamily: "Inter Tight, sans-serif" }}>Plan My SaaS</span></div>
      </Link>

      <div style={{ width: "100%", maxWidth: 400, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14, padding: "clamp(20px, 5vw, 32px)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "rgba(255,122,0,0.1)", border: "1px solid rgba(255,122,0,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Mail style={{ width: 16, height: 16, color: "#FF7A00" }} />
          </div>
          <div>
            <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--fg)", margin: 0 }}>Forgot password?</h1>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0 }}>We'll send a reset link to your email.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Email address</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              placeholder="you@company.com"
              autoComplete="email"
              autoFocus
              style={{ width: "100%", padding: "12px 14px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 7, fontSize: 16, color: "var(--fg)", outline: "none", boxSizing: "border-box", minHeight: 44 }}
            />
          </div>

          {error && (
            <p style={{ fontSize: 13, color: "#f87171", padding: "10px 12px", backgroundColor: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 6, margin: 0 }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{ width: "100%", padding: "12px", background: "linear-gradient(135deg,#FF7A00,#FF9A35)", border: "none", borderRadius: 7, fontSize: 14, fontWeight: 600, color: "#fff", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 48 }}
          >
            {loading ? <><Loader2 style={{ width: 16, height: 16 }} className="animate-spin" /> Sending…</> : "Send Reset Link"}
          </button>
        </form>
      </div>

      <p style={{ marginTop: 20, fontSize: 13, color: "var(--muted-fg)", display: "flex", alignItems: "center", gap: 5 }}>
        <ArrowLeft style={{ width: 13, height: 13 }} />
        <Link href="/login" style={{ color: "#FF7A00", textDecoration: "none" }}>Back to login</Link>
      </p>
    </div>
  )
}
