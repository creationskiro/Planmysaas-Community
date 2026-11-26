"use client"

const C = {
  accent: "#FF7A00",
  text: "var(--fg, #e0e0e0)",
  muted: "var(--muted-fg, #888)",
  bg: "var(--bg, #1a1a1a)",
}

interface Props {
  /** What's loading — shown as subtitle */
  label?: string
}

export function PageLoader({ label }: Props) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        height: "100%",
        backgroundColor: C.bg,
      }}
    >
      {/* Animated rings */}
      <div style={{ position: "relative", width: 48, height: 48 }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: `2.5px solid rgba(255, 122, 0, 0.1)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: `2.5px solid transparent`,
            borderTopColor: C.accent,
            animation: "page-spin 0.8s linear infinite",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 6,
            borderRadius: "50%",
            border: `2px solid transparent`,
            borderTopColor: "rgba(255, 122, 0, 0.4)",
            animation: "page-spin 1.2s linear infinite reverse",
          }}
        />
      </div>

      {label && (
        <p style={{ fontSize: 13, color: C.muted, fontWeight: 500 }}>{label}</p>
      )}

      <style>{`
        @keyframes page-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  )
}
