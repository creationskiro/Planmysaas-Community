"use client"

import { Mail, ShieldCheck, User } from "lucide-react"

const ACCENT = "#FF7A00"

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 14px",
  backgroundColor: "var(--bg)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 13,
  color: "var(--fg)",
  outline: "none",
  boxSizing: "border-box",
  fontFamily: "inherit",
  transition: "border-color 0.15s ease",
}

const sectionCard: React.CSSProperties = {
  backgroundColor: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 14,
  padding: "22px 24px",
  boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
}

const labelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 7,
  fontSize: 11.5,
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: "var(--muted-fg)",
  marginBottom: 7,
}

interface ProfileIdentitySectionProps {
  user: any
  name: string
  onNameChange: (val: string) => void
  onMutate: () => void
}

export function ProfileIdentitySection({
  user,
  name,
  onNameChange,
  onMutate,
}: ProfileIdentitySectionProps) {
  // No photo upload (owner, 2026-10-14: "useless hai"): the picture is the
  // one that comes with the sign-in email (Google). Older uploaded photos
  // are stored as data: URLs and are not shown here any more.
  const photo = typeof user?.avatarUrl === "string" && user.avatarUrl.startsWith("https://") ? user.avatarUrl : null
  void onMutate

  const initials = (name || user?.email || "U").slice(0, 2).toUpperCase()

  return (
    <div style={sectionCard}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 20 }}>
        <div style={{ position: "relative", flexShrink: 0 }}>
          {photo ? (
            <img
              src={photo}
              alt="Profile"
              style={{ width: 68, height: 68, borderRadius: "50%", objectFit: "cover", border: "2px solid var(--border)" }}
            />
          ) : (
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: "50%",
                background: `linear-gradient(135deg, ${ACCENT}, #FF9A35)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span style={{ fontSize: 22, fontWeight: 700, color: "#fff" }}>{initials}</span>
            </div>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
              {name || "Unnamed User"}
            </h3>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 7px", borderRadius: 99, fontSize: 10, fontWeight: 600, backgroundColor: "rgba(34,197,94,0.12)", color: "#4ade80" }}>
              <ShieldCheck size={11} /> Verified
            </span>
          </div>
          <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: "0 0 6px" }}>{user?.email || "Loading account…"}</p>
          <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0 }}>
            Your photo comes from the account you sign in with.
          </p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div>
          <label style={labelStyle}>
            <User size={13} style={{ color: ACCENT }} /> Display Name
          </label>
          <input
            style={inputStyle}
            value={name}
            onChange={e => onNameChange(e.target.value)}
            placeholder="Your full name"
          />
        </div>

        <div>
          <label style={labelStyle}>
            <Mail size={13} style={{ color: "var(--muted-fg)" }} /> Account Email
          </label>
          <input
            style={{ ...inputStyle, opacity: 0.65, cursor: "not-allowed" }}
            value={user?.email || ""}
            readOnly
            title="Contact support to update login email"
          />
        </div>
      </div>
    </div>
  )
}
