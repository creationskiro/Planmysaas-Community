"use client"

import { useState } from "react"
import { Building2, Save, Check, Upload, X, Copy, CheckCheck } from "lucide-react"
import { PrimaryButton, SecondaryButton, GhostButton } from "@/components/shared/buttons"
import { toast } from "@/lib/toast"
import { WORKSPACE_TYPES } from "@/lib/workspaces/types"
import type { WorkspaceWithMembership } from "./types"

const ACCENT = "#FF7A00"

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "9px 12px", backgroundColor: "var(--bg)",
  border: "1px solid var(--border)", borderRadius: 7, fontSize: 13,
  color: "var(--fg)", outline: "none", boxSizing: "border-box", fontFamily: "inherit",
}

const cardStyle: React.CSSProperties = {
  backgroundColor: "var(--card)", border: "1px solid var(--border)",
  borderRadius: 12, padding: "20px clamp(16px, 4vw, 22px)",
}

const labelStyle: React.CSSProperties = {
  fontSize: 12, fontWeight: 600, color: "var(--muted-fg)", display: "block", marginBottom: 6,
}

const IDENTITY_CSS = `
  .wsi-id-row { display: flex; align-items: center; gap: 8px; }
  .wsi-logo-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .wsi-savebar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  @media (max-width: 560px) {
    .wsi-id-row { flex-direction: column; align-items: stretch; }
    .wsi-savebar { flex-direction: column-reverse; align-items: stretch; }
  }
`

interface WorkspaceIdentitySectionProps {
  workspace: WorkspaceWithMembership
  onSaved: () => void
}

export function WorkspaceIdentitySection({ workspace, onSaved }: WorkspaceIdentitySectionProps) {
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  const [name, setName] = useState(workspace.name)
  const [mode, setMode] = useState(workspace.mode ?? "solo")
  const [companyName, setCompanyName] = useState(workspace.companyName ?? "")
  const [logoUrl, setLogoUrl] = useState<string | null>(workspace.logoUrl ?? null)

  const handleCopyId = () => {
    navigator.clipboard.writeText(workspace.id)
    setCopiedId(true)
    setTimeout(() => setCopiedId(false), 2000)
    toast({ kind: "success", title: "Workspace ID copied" })
  }

  const onLogoFile = (file: File | null) => {
    if (!file) { setLogoUrl(null); return }
    if (file.size > 2 * 1024 * 1024) {
      toast({ kind: "error", title: "Logo too large — keep it under 2 MB" })
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") setLogoUrl(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const save = async () => {
    if (!name.trim()) {
      toast({ kind: "error", title: "Workspace name is required" })
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/workspaces/${workspace.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          mode,
          companyName: companyName.trim(),
          logoUrl: logoUrl ?? "",
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || "Failed to save workspace settings")
      }
      setSaved(true)
      onSaved()
      setTimeout(() => setSaved(false), 2500)
      toast({ kind: "success", title: "Workspace settings updated!" })
    } catch (err: any) {
      toast({ kind: "error", title: err?.message || "Failed to save workspace settings" })
    } finally {
      setSaving(false)
    }
  }

  const dirty =
    name !== workspace.name ||
    mode !== (workspace.mode ?? "solo") ||
    companyName !== (workspace.companyName ?? "") ||
    logoUrl !== (workspace.logoUrl ?? null)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <style>{IDENTITY_CSS}</style>

      {/* General */}
      <div style={cardStyle}>
        <p style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: "0 0 4px" }}>General</p>
        <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "0 0 16px", lineHeight: 1.5 }}>The name and team type everyone in this workspace sees.</p>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label htmlFor="ws-name" style={labelStyle}>Workspace name</label>
            <input id="ws-name" style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. My SaaS Studio" maxLength={80} />
          </div>

          <div>
            <label htmlFor="ws-mode" style={labelStyle}>Team type</label>
            <select id="ws-mode" style={inputStyle} value={mode} onChange={e => setMode(e.target.value)}>
              {WORKSPACE_TYPES.map(o => (
                <option key={o.mode} value={o.mode}>{o.label}</option>
              ))}
            </select>
            <p style={{ fontSize: 11.5, color: "var(--muted-fg)", margin: "6px 0 0" }}>
              {WORKSPACE_TYPES.find(o => o.mode === mode)?.hint}
            </p>
          </div>

          <div>
            <label htmlFor="ws-id" style={labelStyle}>Workspace ID</label>
            <div className="wsi-id-row">
              <input id="ws-id" style={{ ...inputStyle, fontFamily: "monospace", color: "var(--muted-fg)", backgroundColor: "var(--card)" }} readOnly value={workspace.id} />
              <SecondaryButton onClick={handleCopyId}>
                {copiedId ? <CheckCheck style={{ width: 13, height: 13, color: "#16a34a" }} /> : <Copy style={{ width: 13, height: 13 }} />}
                {copiedId ? "Copied" : "Copy ID"}
              </SecondaryButton>
            </div>
            <p style={{ fontSize: 11, color: "var(--muted-fg)", margin: "6px 0 0" }}>Support may ask for this. It never changes.</p>
          </div>
        </div>
      </div>

      {/* Branding */}
      <div style={cardStyle}>
        <p style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: "0 0 4px" }}>Branding</p>
        <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "0 0 16px", lineHeight: 1.5 }}>Shown on exports, blueprints and invoices.</p>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label htmlFor="ws-company" style={labelStyle}>Legal / company name (optional)</label>
            <input id="ws-company" style={inputStyle} value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="e.g. Acme Technologies Inc." maxLength={120} />
          </div>

          <div>
            <span style={labelStyle}>Logo (PNG, JPG, SVG or WebP, up to 2 MB)</span>
            <div className="wsi-logo-row">
              <div style={{
                width: 52, height: 52, borderRadius: 10, flexShrink: 0, overflow: "hidden",
                backgroundColor: logoUrl ? "var(--bg)" : "var(--card)",
                border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                {logoUrl
                  ? <img src={logoUrl} alt="Workspace logo" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                  : <Building2 style={{ width: 22, height: 22, color: "var(--muted-fg)" }} />}
              </div>
              <label className="btn-std" style={{ cursor: "pointer" }}>
                <Upload style={{ width: 13, height: 13 }} /> {logoUrl ? "Replace logo" : "Upload logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={e => onLogoFile(e.target.files?.[0] ?? null)}
                  style={{ display: "none" }}
                />
              </label>
              {logoUrl && (
                <GhostButton onClick={() => setLogoUrl(null)}>
                  <X style={{ width: 13, height: 13 }} /> Remove
                </GhostButton>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* One save for both cards — it always saved both, but sat in the first. */}
      <div className="wsi-savebar">
        <span style={{ fontSize: 12, color: "var(--muted-fg)" }}>
          {saved ? "All changes saved." : dirty ? "You have unsaved changes." : "No changes yet."}
        </span>
        <PrimaryButton onClick={save} disabled={!dirty || !name.trim()} loading={saving} loadingText="Saving…" size="md">
          {saved ? <Check style={{ width: 14, height: 14 }} /> : <Save style={{ width: 14, height: 14 }} />}
          {saved ? "Saved" : "Save changes"}
        </PrimaryButton>
      </div>
    </div>
  )
}
