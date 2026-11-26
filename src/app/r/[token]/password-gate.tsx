/**
 * Password gate for /r/[token]
 * ───────────────────────────────────────────────────────────────────────────
 * Server component with a server-action form. Verifying the password sets
 * a signed cookie scoped to the token; subsequent loads bypass this gate.
 *
 * Generic copy on failure (don't confirm whether the token exists or not).
 * Per-IP throttle on the action via the security helper.
 */

import { redirect } from "next/navigation"
import { cookies, headers } from "next/headers"
import bcrypt from "bcryptjs"
import { Lock } from "lucide-react"
import { db } from "@/lib/db"
import { rateLimit, getClientIP } from "@/lib/security"
import { cookieName, signTokenAccess } from "./route-helpers"

export function PasswordGate({ token }: { token: string }) {
  async function verify(formData: FormData) {
    "use server"
    const password = String(formData.get("password") ?? "").slice(0, 200)
    if (!password) return

    // Per-IP brute-force throttle (the action runs on the server).
    const h = await headers()
    const ip = getClientIP({ headers: h } as unknown as Request)
    const rl = await rateLimit(`share:verify:${ip}:${token.slice(0, 8)}`, { limit: 8, windowMs: 60_000 })
    if (!rl.allowed) {
      // Just return — UI will show generic error on next render.
      return
    }

    const idea = await db.idea.findUnique({
      where:  { shareToken: token },
      select: { sharePasswordHash: true, shareEnabled: true },
    })
    if (!idea || !idea.shareEnabled || !idea.sharePasswordHash) return

    const ok = await bcrypt.compare(password, idea.sharePasswordHash)
    if (!ok) return

    const cookieStore = await cookies()
    cookieStore.set(cookieName(token), signTokenAccess(token), {
      httpOnly: true,
      sameSite: "lax",
      path:     `/r/${token}`,
      maxAge:   60 * 60 * 24, // 24 h
      secure:   process.env.NODE_ENV === "production",
    })

    redirect(`/r/${token}`)
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 380,
          padding: "32px 30px",
          borderRadius: 16,
          background: "var(--card)",
          border: "1px solid var(--border)",
          boxShadow: "0 16px 48px -12px rgba(0,0,0,0.20)",
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: "rgba(255,122,0,0.10)",
            color: "#FF7A00",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 16,
          }}
        >
          <Lock size={20} />
        </div>
        <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--fg)", marginBottom: 6, letterSpacing: "-0.01em" }}>
          Password required
        </h1>
        <p style={{ fontSize: 13, color: "var(--muted-fg)", lineHeight: 1.55, marginBottom: 18 }}>
          The author of this report has restricted access. Enter the password they shared with you.
        </p>
        <form action={verify}>
          <input
            type="password"
            name="password"
            autoFocus
            required
            placeholder="Password"
            maxLength={200}
            style={{
              width: "100%",
              padding: "10px 13px",
              borderRadius: 8,
              border: "1px solid var(--border)",
              background: "var(--bg)",
              color: "var(--fg)",
              fontSize: 14,
              outline: "none",
              marginBottom: 12,
            }}
          />
          <button
            type="submit"
            style={{
              width: "100%",
              padding: "10px 14px",
              borderRadius: 8,
              background: "linear-gradient(135deg, #FF7A00, #E86E00)",
              color: "#fff",
              border: "none",
              fontSize: 13.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Open report
          </button>
        </form>
      </div>
    </div>
  )
}
