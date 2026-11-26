"use client"

import { useState } from "react"
import { AlertTriangle, Trash2, X, Loader2, ShieldAlert } from "lucide-react"
import { DangerButton, SecondaryButton } from "@/components/shared/buttons"
import { toast } from "@/lib/toast"

export interface DeleteAccountModalProps {
  userEmail: string
  hasPassword?: boolean
  onClose: () => void
}

export function DeleteAccountModal({
  userEmail,
  hasPassword = true,
  onClose,
}: DeleteAccountModalProps) {
  const [password, setPassword] = useState("")
  const [confirmEmail, setConfirmEmail] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canSubmit = hasPassword
    ? password.length > 0 && confirmEmail.trim().toLowerCase() === userEmail.toLowerCase()
    : confirmEmail.trim().toLowerCase() === userEmail.toLowerCase()

  async function handleDelete() {
    if (!canSubmit) return
    setError(null)
    setDeleting(true)

    try {
      const res = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, confirmEmail }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        setError(data.error || "Failed to delete account")
        setDeleting(false)
        return
      }

      toast({ kind: "success", title: "Account scheduled for deletion", duration: 4000 })
      // Redirect to login after session cleared
      window.location.href = "/login?notice=account_deleted"
    } catch {
      setError("Network error while deleting account. Please try again.")
      setDeleting(false)
    }
  }

  return (
    <div
      onClick={() => { if (!deleting) onClose() }}
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        backgroundColor: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 460,
          backgroundColor: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 14, padding: "24px 22px",
          boxShadow: "0 20px 48px rgba(0,0,0,0.35)",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 9,
              backgroundColor: "rgba(239,68,68,0.12)",
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <ShieldAlert style={{ width: 18, height: 18, color: "var(--destructive, #ef4444)" }} />
            </div>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
                Delete Account
              </h3>
              <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0" }}>
                Immediate logout · 30-day database retention grace
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={deleting}
            style={{ background: "none", border: "none", color: "var(--muted-fg)", cursor: "pointer", padding: 4 }}
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        {/* Warning card */}
        <div style={{
          padding: "12px 14px", borderRadius: 8,
          backgroundColor: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.2)",
          marginBottom: 16, fontSize: 12, color: "var(--fg)", lineHeight: 1.55,
        }}>
          <p style={{ margin: "0 0 6px", fontWeight: 600, color: "var(--destructive, #ef4444)" }}>
            What happens when you delete:
          </p>
          <ul style={{ margin: 0, paddingLeft: 16, color: "var(--muted-fg)" }}>
            <li>Your account is immediately deactivated and you are signed out across all devices.</li>
            <li>All workspaces where you are the owner are hidden immediately.</li>
            <li>Active paid subscriptions are cancelled immediately to prevent future renewal.</li>
            <li>Your account data remains in soft-delete state for 30 days before permanent DB purge.</li>
          </ul>
        </div>

        {/* Verification Form */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
          {hasPassword && (
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", display: "block", marginBottom: 5 }}>
                Current Password *
              </label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter your current password"
                style={inputStyle}
              />
            </div>
          )}

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", display: "block", marginBottom: 5 }}>
              Type your email <strong style={{ color: "var(--fg)" }}>{userEmail}</strong> to confirm *
            </label>
            <input
              type="text"
              value={confirmEmail}
              onChange={e => setConfirmEmail(e.target.value)}
              placeholder={userEmail}
              style={inputStyle}
            />
          </div>

          {error && (
            <div style={{
              padding: "8px 12px", borderRadius: 6,
              backgroundColor: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)",
              color: "var(--destructive, #ef4444)", fontSize: 12, display: "flex", alignItems: "center", gap: 6,
            }}>
              <AlertTriangle style={{ width: 14, height: 14, flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer Actions — strictly outline style */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <SecondaryButton onClick={onClose} disabled={deleting} size="sm">
            Cancel
          </SecondaryButton>
          <DangerButton
            onClick={handleDelete}
            disabled={!canSubmit || deleting}
            loading={deleting}
            loadingText="Deleting Account…"
            size="sm"
          >
            <Trash2 style={{ width: 13, height: 13 }} />
            Delete Account Permanently
          </DangerButton>
        </div>
      </div>
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "8px 12px", borderRadius: 6,
  border: "1px solid var(--border)", backgroundColor: "var(--bg)",
  color: "var(--fg)", fontSize: 12.5, outline: "none", boxSizing: "border-box",
}
