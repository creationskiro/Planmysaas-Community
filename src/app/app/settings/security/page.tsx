"use client"

import { useState, useEffect } from "react"
import { Shield, Key, Check, LogOut, Eye, EyeOff, AlertCircle, Trash2 } from "lucide-react"
import { NovaButton } from "@/components/ui/nova-button"
import { DangerButton, PrimaryButton } from "@/components/shared/buttons"
import { passwordPolicyError } from "@/lib/password-policy"
import { DeleteAccountModal } from "@/components/settings/delete-account-modal"
import { clearPrivateStorage } from "@/lib/private-storage"

const card: React.CSSProperties = {
  backgroundColor: "var(--card)", border: "1px solid var(--border)",
  borderRadius: 12, padding: 22, boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
}
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "9px 12px", backgroundColor: "var(--bg)",
  border: "1px solid var(--border)", borderRadius: 7, fontSize: 13,
  color: "var(--fg)", outline: "none", boxSizing: "border-box",
}

export default function SecurityPage() {
  const [current, setCurrent] = useState("")
  const [newPass, setNewPass] = useState("")
  const [confirm, setConfirm] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [pwError, setPwError] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)

  const [userEmail, setUserEmail] = useState("")
  const [hasPassword, setHasPassword] = useState(true)
  const [hasGoogle, setHasGoogle] = useState(false)
  const [linkState, setLinkState] = useState<"idle" | "sending" | "sent" | "error">("idle")
  const [showDeleteModal, setShowDeleteModal] = useState(false)

  useEffect(() => {
    fetch("/api/auth/me")
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data?.email) setUserEmail(data.email)
        if (data?.hasPassword === false) setHasPassword(false)
        if (data?.hasGoogle) setHasGoogle(true)
      })
      .catch(() => {})
  }, [])

  const changePassword = async () => {
    setPwError(null)
    if (!current) { setPwError("Current password is required"); return }
    if (!newPass) { setPwError("New password is required"); return }
    const policy = passwordPolicyError(newPass)
    if (policy) { setPwError(policy); return }
    if (newPass !== confirm) { setPwError("Passwords don't match"); return }

    setSaving(true)
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: current, newPassword: newPass }),
    })
    setSaving(false)

    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      setPwError(d.error ?? "Failed to update password")
      return
    }
    setSaved(true)
    setCurrent(""); setNewPass(""); setConfirm("")
    setTimeout(() => setSaved(false), 3000)
  }

  // Google-only accounts add a password through the emailed reset link: the
  // link proves control of the mailbox, which a signed-in session alone does not.
  const emailPasswordLink = async () => {
    setLinkState("sending")
    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: userEmail }),
    }).catch(() => null)
    setLinkState(res?.ok ? "sent" : "error")
  }

  const signOutAll = async () => {
    setSigningOut(true)
    // Private things kept in this browser (Nova chats, Growth settings) go too.
    clearPrivateStorage()
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {})
    window.location.href = "/login"
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", height: "100%", backgroundColor: "var(--bg)" }}>
      {/* Centered layout matching API Keys (maxWidth: 1000, margin: 0 auto) */}
      <div style={{ padding: "32px 32px 80px", maxWidth: 1000, margin: "0 auto", display: "flex", flexDirection: "column", gap: 24 }}>
        {/* Header */}
        <div style={{ marginBottom: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <Shield style={{ width: 22, height: 22, color: "#FF7A00" }} />
            <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.02em", color: "var(--fg)", margin: 0, fontFamily: "'Inter Tight', sans-serif" }}>
              Security &amp; Account
            </h1>
          </div>
          <p style={{ fontSize: 13.5, color: "var(--muted-fg)", lineHeight: 1.6, margin: 0, maxWidth: 720, fontFamily: "'Inter Tight', sans-serif" }}>
            Manage password credentials, multi-device sessions, and account lifecycle.
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>

          {/* Change Password */}
          <div style={card}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18 }}>
              <Key style={{ width: 16, height: 16, color: "#FF7A00" }} />
              <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>{hasPassword ? "Change password" : "Add a password"}</h2>
            </div>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "-8px 0 16px" }}>
              Sign-in methods: {[hasGoogle ? "Google" : null, hasPassword ? "Email + password" : null].filter(Boolean).join(" and ") || "—"}
            </p>

            {!hasPassword ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
                <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.6, margin: 0, maxWidth: 560 }}>
                  You sign in with Google. To also sign in with your email and a password, we'll email a secure link to{" "}
                  <strong>{userEmail || "your address"}</strong>. Opening it from your inbox is what confirms the change is yours.
                </p>
                <PrimaryButton onClick={emailPasswordLink} loading={linkState === "sending"} loadingText="Sending…" disabled={!userEmail || linkState === "sent"}>
                  <Key style={{ width: 13, height: 13 }} /> {linkState === "sent" ? "Link sent" : "Email me a link"}
                </PrimaryButton>
                {linkState === "sent" && <p style={{ fontSize: 12, color: "var(--success)", margin: 0 }}>Check your inbox. The link expires in 24 hours.</p>}
                {linkState === "error" && <p style={{ fontSize: 12, color: "var(--destructive)", margin: 0 }}>Couldn't send the link. Try again in a few minutes.</p>}
              </div>
            ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", display: "block", marginBottom: 6 }}>Current password</label>
                <input
                  type={showPw ? "text" : "password"}
                  value={current}
                  onChange={e => setCurrent(e.target.value)}
                  placeholder="Your current password"
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", display: "block", marginBottom: 6 }}>New password</label>
                <div style={{ position: "relative" }}>
                  <input
                    type={showPw ? "text" : "password"}
                    value={newPass}
                    onChange={e => setNewPass(e.target.value)}
                    placeholder="8+ characters, a letter and a number"
                    style={{ ...inputStyle, paddingRight: 38 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(s => !s)}
                    style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 0 }}
                  >
                    {showPw ? <EyeOff style={{ width: 14, height: 14 }} /> : <Eye style={{ width: 14, height: 14 }} />}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", display: "block", marginBottom: 6 }}>Confirm new password</label>
                <input
                  type={showPw ? "text" : "password"}
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  placeholder="Re-enter new password"
                  onKeyDown={e => e.key === "Enter" && changePassword()}
                  style={{ ...inputStyle, borderColor: confirm && confirm !== newPass ? "var(--destructive)" : "var(--border)" }}
                />
              </div>

              {pwError && (
                <p style={{ fontSize: 12, color: "var(--destructive)", display: "flex", alignItems: "center", gap: 5, margin: 0 }}>
                  <AlertCircle style={{ width: 13, height: 13 }} />{pwError}
                </p>
              )}

              <div style={{ alignSelf: "flex-start", marginTop: 4 }}>
                <NovaButton
                  onClick={changePassword}
                  disabled={saving || saved}
                  loading={saving}
                  loadingLabel="Updating…"
                  variant="outline"
                  size="md"
                  icon={saved ? Check : Shield}
                >
                  {saved ? "Password Updated!" : "Update Password"}
                </NovaButton>
              </div>
            </div>
            )}
          </div>

          {/* Active Sessions */}
          <div style={card}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <LogOut style={{ width: 16, height: 16, color: "var(--muted-fg)" }} />
              <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>Active Sessions</h2>
            </div>
            <p style={{ fontSize: 12.5, color: "var(--muted-fg)", marginBottom: 16, lineHeight: 1.5 }}>
              Sign out from all active devices and browser sessions. Any saved cookies will be invalidated immediately.
            </p>
            <DangerButton
              onClick={signOutAll}
              disabled={signingOut}
              loading={signingOut}
              loadingText="Signing out…"
              size="sm"
            >
              <LogOut style={{ width: 12, height: 12 }} />
              Sign Out All Devices
            </DangerButton>
          </div>

          {/* Danger Zone: Delete Account */}
          <div style={{ ...card, borderColor: "rgba(239,68,68,0.3)", backgroundColor: "rgba(239,68,68,0.02)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <Trash2 style={{ width: 16, height: 16, color: "var(--destructive, #ef4444)" }} />
              <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--destructive, #ef4444)", margin: 0 }}>
                Danger Zone: Delete Account
              </h2>
            </div>
            <p style={{ fontSize: 12.5, color: "var(--muted-fg)", marginBottom: 16, lineHeight: 1.5 }}>
              Permanently delete your personal account, all owned workspaces, generated AI prompts, and associated subscription records. This action cannot be reversed.
            </p>
            <DangerButton
              onClick={() => setShowDeleteModal(true)}
              size="sm"
            >
              <Trash2 style={{ width: 13, height: 13 }} />
              Delete Account Permanently
            </DangerButton>
          </div>

        </div>
      </div>

      {showDeleteModal && (
        <DeleteAccountModal
          userEmail={userEmail}
          hasPassword={hasPassword}
          onClose={() => setShowDeleteModal(false)}
        />
      )}
    </div>
  )
}
