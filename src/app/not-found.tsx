import Link from "next/link"

const A = "#FF7A00"

export default function RootNotFound() {
  return (
    <main style={{ minHeight: "100vh", backgroundColor: "#0A0A0A", fontFamily: "'Inter Tight', sans-serif", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "40px 24px", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: "30%", left: "50%", transform: "translate(-50%, -50%)", width: 500, height: 500, background: "radial-gradient(circle, rgba(255,122,0,0.04), transparent 70%)", pointerEvents: "none" }} />

      <div style={{ position: "relative", zIndex: 1 }}>
        <span style={{ fontSize: "clamp(80px, 18vw, 160px)", fontWeight: 800, background: `linear-gradient(135deg, ${A}30, ${A}08)`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text", lineHeight: 1, letterSpacing: "-0.06em", display: "block", marginBottom: 16 }}>404</span>

        <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: "#1A1A1A", border: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 24px" }}>
          <svg width="22" height="22" viewBox="0 0 32 32" fill="none">
            <rect x="7" y="7" width="8" height="14" rx="2" fill={A} />
            <rect x="7" y="7" width="13" height="8" rx="2" fill={A} />
            <rect x="17" y="12" width="8" height="13" rx="2" fill="rgba(255,255,255,0.3)" />
          </svg>
        </div>

        <h1 style={{ fontSize: "clamp(22px, 4vw, 34px)", fontWeight: 800, color: "#fff", letterSpacing: "-0.03em", marginBottom: 12 }}>Page not found</h1>
        <p style={{ fontSize: 15, color: "rgba(255,255,255,0.4)", maxWidth: 400, margin: "0 auto 32px", lineHeight: 1.7 }}>This page doesn't exist or has been moved. Let's get you back on track.</p>

        <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
          <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "13px 28px", borderRadius: 99, background: A, color: "#fff", fontSize: 14, fontWeight: 700, textDecoration: "none" }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M11 7H3M5.5 3.5L2 7L5.5 10.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Go Home
          </Link>
          <Link href="/tools" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "13px 24px", borderRadius: 99, color: "rgba(255,255,255,0.5)", fontSize: 14, fontWeight: 600, textDecoration: "none", border: "1px solid rgba(255,255,255,0.12)" }}>
            Free Tools
          </Link>
        </div>
      </div>
    </main>
  )
}
