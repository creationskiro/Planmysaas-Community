"use client"

import { Award, Briefcase, Compass, Sparkles } from "lucide-react"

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

const selectStyle: React.CSSProperties = {
  ...inputStyle,
  appearance: "none",
  backgroundImage: "url(\"data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%239ca3af' d='M6 8.5L2 4.5h8z'/%3E%3C/svg%3E\")",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 12px center",
  paddingRight: 34,
  cursor: "pointer",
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

const ROLES = [
  "Solo Founder", "Co-Founder", "Product Manager", "Developer",
  "Agency Owner", "AI Builder", "Consultant", "Other",
]
const USE_CASES = [
  "Plan a new SaaS from scratch", "Improve an existing product",
  "Research competitors & market", "Generate AI prompt packs",
  "Version evolution planning", "Client product planning",
]
const EXPERIENCE = [
  "First SaaS product", "Built 1-2 products",
  "Built 3-5 products", "Serial founder / agency",
]

interface ProfilePersonaSectionProps {
  persona: string
  onPersonaChange: (val: string) => void
  primaryUseCase: string
  onPrimaryUseCaseChange: (val: string) => void
  experience: string
  onExperienceChange: (val: string) => void
}

export function ProfilePersonaSection({
  persona,
  onPersonaChange,
  primaryUseCase,
  onPrimaryUseCaseChange,
  experience,
  onExperienceChange,
}: ProfilePersonaSectionProps) {
  return (
    <div style={sectionCard}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 3 }}>
          <Sparkles size={15} style={{ color: ACCENT }} />
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
            Builder Persona &amp; AI Intelligence
          </h3>
        </div>
        <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0 }}>
          Steers SaaS architecture depth, tech stack decisions, and tone across all build studios.
        </p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div>
          <label style={labelStyle}>
            <Briefcase size={13} style={{ color: ACCENT }} /> Your Role
          </label>
          <select style={selectStyle} value={persona} onChange={e => onPersonaChange(e.target.value)}>
            <option value="">Select your role…</option>
            {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>

        <div>
          <label style={labelStyle}>
            <Compass size={13} style={{ color: ACCENT }} /> Primary Focus
          </label>
          <select style={selectStyle} value={primaryUseCase} onChange={e => onPrimaryUseCaseChange(e.target.value)}>
            <option value="">Select primary objective…</option>
            {USE_CASES.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>

        <div>
          <label style={labelStyle}>
            <Award size={13} style={{ color: ACCENT }} /> Experience Level
          </label>
          <select style={selectStyle} value={experience} onChange={e => onExperienceChange(e.target.value)}>
            <option value="">Select technical background…</option>
            {EXPERIENCE.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
      </div>
    </div>
  )
}
