"use client"

import { scorePassword } from "@/lib/password-strength"

// Visual meter — 4 segment bars + label + top-2 tips (userflow audit F22).
// Renders nothing when password is empty so the UI stays calm on load.
export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null
  const { score, label, color, tips } = scorePassword(password)

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", gap: 3, marginBottom: 5 }}>
        {[0, 1, 2, 3].map(i => (
          <div
            key={i}
            style={{
              flex: 1, height: 3, borderRadius: 2,
              background: i < score ? color : "var(--muted)",
              transition: "background 0.15s",
            }}
          />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color }}>{label}</span>
        {tips.length > 0 && (
          <span style={{ fontSize: 11, color: "var(--muted-fg)", textAlign: "right" }}>
            {tips[0]}
          </span>
        )}
      </div>
    </div>
  )
}
