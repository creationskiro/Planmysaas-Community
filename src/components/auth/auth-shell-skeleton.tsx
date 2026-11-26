/**
 * Auth shell skeleton — shared loading state for /login, /signup,
 * /forgot-password, /reset-password, /verify-email, /onboarding.
 *
 * Why skeleton over spinner: a centered card silhouette matches what
 * the real page looks like, so the user perceives instant load instead
 * of a 200-400ms blank flash → spinner → form. The pulse animation is
 * subtle (1.6s cycle, 0.4 opacity floor) so it reads as "almost ready"
 * not "broken / hung".
 *
 * Used as the Suspense fallback in each auth page. Pre-mobile-audit
 * each page used `<div style={{ minHeight: 100vh }} />` — visually a
 * blank flash that broke continuity.
 *
 * `variant`:
 *   - "form"        — login / signup / forgot / reset (default)
 *   - "verify"      — verify-email (icon + text-heavy, narrower)
 *   - "wizard"      — onboarding (stepper + card)
 */

const PULSE = "auth-skel-pulse 1.6s ease-in-out infinite"

export function AuthShellSkeleton({ variant = "form" }: { variant?: "form" | "verify" | "wizard" }) {
  return (
    <div style={{
      minHeight: "100vh", backgroundColor: "var(--bg)",
      display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center",
      padding: "clamp(20px, 5vw, 32px)",
      fontFamily: "Inter, system-ui, sans-serif",
    }}>
      <style>{`
        @keyframes auth-skel-pulse {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0.4; }
        }
      `}</style>

      {/* Logo placeholder */}
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        marginBottom: variant === "verify" ? 32 : 40,
      }}>
        <div style={{
          width: 32, height: 32, borderRadius: "50%",
          background: "var(--muted)", animation: PULSE,
        }} />
        <div style={{
          width: 110, height: 14, borderRadius: 4,
          background: "var(--muted)", animation: PULSE,
        }} />
      </div>

      {variant === "verify" ? <VerifySkeleton /> : variant === "wizard" ? <WizardSkeleton /> : <FormSkeleton />}
    </div>
  )
}

function FormSkeleton() {
  return (
    <div style={{
      width: "100%", maxWidth: 400,
      backgroundColor: "var(--card)", border: "1px solid var(--border)",
      borderRadius: 14, padding: "clamp(20px, 5vw, 32px)",
      boxSizing: "border-box",
    }}>
      {/* Title + subtitle */}
      <Skel w="60%" h={20} mb={8} />
      <Skel w="80%" h={13} mb={24} />

      {/* OAuth button */}
      <Skel w="100%" h={48} radius={8} mb={20} />

      {/* Divider */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "20px 0" }}>
        <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
        <Skel w={120} h={11} mb={0} />
        <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
      </div>

      {/* Form fields */}
      <Skel w="30%" h={12} mb={6} />
      <Skel w="100%" h={44} radius={7} mb={14} />
      <Skel w="30%" h={12} mb={6} />
      <Skel w="100%" h={44} radius={7} mb={20} />

      {/* Submit button */}
      <Skel w="100%" h={48} radius={7} mb={0} />
    </div>
  )
}

function VerifySkeleton() {
  return (
    <div style={{ width: "100%", maxWidth: 420, textAlign: "center" }}>
      {/* Icon circle */}
      <div style={{
        width: 60, height: 60, borderRadius: "50%",
        background: "var(--muted)", animation: PULSE,
        margin: "0 auto 24px",
      }} />
      <SkelInline w="70%" h={22} mb={10} center />
      <SkelInline w="90%" h={14} mb={8} center />
      <SkelInline w="60%" h={36} radius={8} mb={24} center />
      <SkelInline w="80%" h={13} mb={32} center />
      <Skel w="100%" h={48} radius={8} mb={10} />
      <Skel w="100%" h={48} radius={8} mb={0} />
    </div>
  )
}

function WizardSkeleton() {
  return (
    <div style={{ width: "100%", maxWidth: 468, position: "relative", zIndex: 1 }}>
      {/* Stepper row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 0, marginBottom: 8 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", flex: i < 4 ? "1 1 auto" : "0 0 auto" }}>
            <div style={{
              width: 28, height: 28, borderRadius: "50%",
              background: "var(--muted)", animation: PULSE, flexShrink: 0,
            }} />
            {i < 4 && <div style={{ flex: 1, minWidth: 8, maxWidth: 40, height: 2, background: "var(--border)" }} />}
          </div>
        ))}
      </div>
      <SkelInline w={150} h={11} mb={28} center />

      {/* Card body */}
      <div style={{
        background: "var(--card)", border: "1px solid var(--border)",
        borderRadius: 20, overflow: "hidden",
        boxShadow: "0 8px 40px rgba(0,0,0,0.08)",
      }}>
        <div style={{ padding: "24px 18px 22px" }}>
          <Skel w="70%" h={18} mb={8} />
          <Skel w="90%" h={13} mb={22} />
          <Skel w="30%" h={12} mb={8} />
          <Skel w="100%" h={44} radius={10} mb={20} />
          <Skel w="30%" h={12} mb={8} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[0, 1, 2, 3].map(i => <Skel key={i} w="100%" h={42} radius={10} mb={0} />)}
          </div>
        </div>
        <div style={{ padding: "16px 22px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", gap: 10 }}>
          <Skel w={60} h={36} radius={6} mb={0} />
          <Skel w={120} h={48} radius={10} mb={0} />
        </div>
      </div>
    </div>
  )
}

// ── Tiny primitives — keep the file self-contained ─────────────────────────

function Skel({ w, h, radius = 4, mb }: { w: string | number; h: number; radius?: number; mb: number }) {
  return (
    <div style={{
      width: w, height: h, borderRadius: radius,
      background: "var(--muted)", animation: PULSE,
      marginBottom: mb,
    }} />
  )
}

function SkelInline({ w, h, radius = 4, mb, center }: { w: string | number; h: number; radius?: number; mb: number; center?: boolean }) {
  return (
    <div style={{
      width: w, height: h, borderRadius: radius,
      background: "var(--muted)", animation: PULSE,
      marginBottom: mb,
      marginLeft: center ? "auto" : undefined,
      marginRight: center ? "auto" : undefined,
    }} />
  )
}
