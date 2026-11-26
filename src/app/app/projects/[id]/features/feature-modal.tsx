"use client"

import React, { useState, useEffect } from "react"
import {
  X, Loader2, Check, Sparkles, DollarSign, Zap, Shield,
  Workflow, Terminal,
} from "lucide-react"

const NEW_MODULE = "__new_module__"

export interface FeatureFormData {
  id?: string
  title: string
  module: string
  actor: string
  purpose: string
  workflow: string
  rules: string
  validations?: string
  inputs?: string
  outputs?: string
  edgeCases?: string
  permissions?: string
  analyticsEvents?: string
}

interface FeatureModalProps {
  open: boolean
  onClose: () => void
  onSave: (data: FeatureFormData) => Promise<void>
  initialData?: FeatureFormData | null
  existingModules: string[]
  isSaving: boolean
  projectId: string
}

const ACCENT = "#FF7A00"
const STRATEGIES = [
  { id: "monetization", label: "Monetization", icon: DollarSign },
  { id: "lean_mvp", label: "Lean MVP", icon: Zap },
  { id: "enterprise", label: "Enterprise", icon: Shield },
] as const

const TABS = [
  { id: "overview", label: "Overview & Journey", icon: Workflow },
  { id: "rules", label: "Rules & Edge Cases", icon: Shield },
  { id: "contract", label: "Tech Contract & Telemetry", icon: Terminal },
] as const

const lbl: React.CSSProperties = {
  display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase",
  letterSpacing: "0.08em", color: "var(--muted-fg)", marginBottom: 5,
}
const inp: React.CSSProperties = {
  width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border)",
  backgroundColor: "var(--bg)", color: "var(--fg)", fontSize: 13, outline: "none", boxSizing: "border-box",
}

export function FeatureModal({
  open, onClose, onSave, initialData, existingModules, isSaving, projectId,
}: FeatureModalProps) {
  const [strategy, setStrategy] = useState<"monetization" | "lean_mvp" | "enterprise">("monetization")
  const [activeTab, setActiveTab] = useState<"overview" | "rules" | "contract">("overview")
  const [rawIdea, setRawIdea] = useState("")
  const [title, setTitle] = useState("")
  const [moduleName, setModuleName] = useState("Core")
  const [newModule, setNewModule] = useState(false)
  const [actor, setActor] = useState("User")
  const [purpose, setPurpose] = useState("")
  const [workflow, setWorkflow] = useState("")
  const [rules, setRules] = useState("")
  const [validations, setValidations] = useState("")
  const [inputs, setInputs] = useState("")
  const [outputs, setOutputs] = useState("")
  const [edgeCases, setEdgeCases] = useState("")
  const [permissions, setPermissions] = useState("")
  const [analyticsEvents, setAnalyticsEvents] = useState("")
  const [architecting, setArchitecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aiOptimized, setAiOptimized] = useState(false)

  const toList = (v: any) => Array.isArray(v) ? v.join("\n") : (v || "")

  // The parent rebuilds `existingModules` on every render (draft polling,
  // revalidation), so depend on its contents, not its identity — otherwise
  // the form resets while the user is typing.
  const modulesKey = existingModules.join("\u0000")

  useEffect(() => {
    if (open) {
      setNewModule(false)
      setError(null)
      setAiOptimized(false)
      setActiveTab("overview")
      if (initialData) {
        setRawIdea("")
        setTitle(initialData.title || "")
        setModuleName(initialData.module || "Core")
        setActor(initialData.actor || "User")
        setPurpose(initialData.purpose || "")
        setWorkflow(initialData.workflow || "")
        setRules(initialData.rules || "")
        setValidations(initialData.validations || "")
        setInputs(initialData.inputs || "")
        setOutputs(initialData.outputs || "")
        setEdgeCases(initialData.edgeCases || "")
        setPermissions(initialData.permissions || "")
        setAnalyticsEvents(initialData.analyticsEvents || "")
      } else {
        setRawIdea("")
        setTitle("")
        setModuleName(existingModules[0] || "Core")
        setActor("User")
        setPurpose("")
        setWorkflow("")
        setRules("")
        setValidations("")
        setInputs("")
        setOutputs("")
        setEdgeCases("")
        setPermissions("")
        setAnalyticsEvents("")
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialData, modulesKey])

  if (!open) return null
  const moduleOptions = moduleName && !newModule && !existingModules.includes(moduleName)
    ? [...existingModules, moduleName]
    : existingModules
  const isEdit = !!initialData?.id

  const handleDeepArchitect = async () => {
    const promptText = rawIdea.trim() || title.trim() || purpose.trim()
    if (!promptText || architecting) return
    setArchitecting(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/features`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "optimize", text: promptText, strategy }),
      })
      const json = await res.json()
      if (!res.ok || !json.data) throw new Error(json.error || "AI optimization failed")
      const d = json.data
      if (d.title) setTitle(d.title)
      if (d.module) setModuleName(d.module)
      if (d.actor) setActor(d.actor)
      if (d.purpose) setPurpose(d.purpose)
      if (d.workflow) setWorkflow(d.workflow)
      if (d.rules) setRules(toList(d.rules))
      if (d.validations) setValidations(toList(d.validations))
      if (d.inputs) setInputs(toList(d.inputs))
      if (d.outputs) setOutputs(toList(d.outputs))
      if (d.edgeCases) setEdgeCases(toList(d.edgeCases))
      if (d.permissions) setPermissions(toList(d.permissions))
      if (d.analyticsEvents) setAnalyticsEvents(toList(d.analyticsEvents))
      setAiOptimized(true)
    } catch (err: any) {
      setError(err.message || "Failed to architect feature with AI")
    } finally {
      setArchitecting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || isSaving) return
    await onSave({
      id: initialData?.id,
      title: title.trim(),
      module: moduleName.trim() || "Core",
      actor: actor.trim() || "User",
      purpose: purpose.trim(),
      workflow: workflow.trim(),
      rules: rules.trim(),
      validations: validations.trim(),
      inputs: inputs.trim(),
      outputs: outputs.trim(),
      edgeCases: edgeCases.trim(),
      permissions: permissions.trim(),
      analyticsEvents: analyticsEvents.trim(),
    })
  }

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center",
        backgroundColor: "rgba(0, 0, 0, 0.7)", backdropFilter: "blur(5px)", padding: 16,
      }}
      onClick={(e) => { if (e.target === e.currentTarget && !isSaving) onClose() }}
    >
      <div
        style={{
          width: "100%", maxWidth: 680, maxHeight: "92vh", overflowY: "auto",
          backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 16,
          boxShadow: "0 28px 80px -15px rgba(0, 0, 0, 0.6)", display: "flex", flexDirection: "column",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${ACCENT}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Sparkles size={16} style={{ color: ACCENT }} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--fg)" }}>
                {isEdit ? "Edit Feature Specification" : "AI Feature Architect Studio"}
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: 11, color: "var(--muted-fg)" }}>
                {isEdit ? "Refine technical contracts, user workflows, and constraints." : "Enter a raw idea and deeply architect full technical specifications with AI."}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={isSaving} style={{ background: "none", border: "none", color: "var(--muted-fg)", cursor: "pointer", padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ padding: "12px 14px", backgroundColor: "var(--bg)", border: "1px solid var(--border)", borderRadius: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={lbl}>{isEdit ? "Re-Optimize with Strategic AI Lens" : "Raw Feature Idea or Notes *"}</span>
              {aiOptimized && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, color: "#22c55e" }}>
                  <Check size={11} /> AI Optimized
                </span>
              )}
            </div>
            <textarea
              rows={2}
              placeholder="e.g. Add team invite flow with role permissions (Admin, Member) and per-seat Stripe billing..."
              value={rawIdea}
              onChange={(e) => setRawIdea(e.target.value)}
              style={{ ...inp, resize: "vertical", fontSize: 12.5 }}
            />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {STRATEGIES.map((s) => {
                  const Icon = s.icon
                  const active = strategy === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStrategy(s.id)}
                      style={{
                        display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 9px", borderRadius: 6,
                        border: `1px solid ${active ? ACCENT : "var(--border)"}`,
                        backgroundColor: active ? `${ACCENT}15` : "transparent",
                        color: active ? ACCENT : "var(--muted-fg)", fontSize: 11, fontWeight: active ? 700 : 500,
                        cursor: "pointer", transition: "all 0.15s ease",
                      }}
                    >
                      <Icon size={11} /> {s.label}
                    </button>
                  )
                })}
              </div>

              <button className="btn-std"
                type="button"
                disabled={architecting || (!rawIdea.trim() && !title.trim() && !purpose.trim())}
                onClick={handleDeepArchitect}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", fontSize: 11.5, fontWeight: 700,
                  cursor: architecting || (!rawIdea.trim() && !title.trim() && !purpose.trim()) ? "not-allowed" : "pointer",
                  opacity: architecting || (!rawIdea.trim() && !title.trim() && !purpose.trim()) ? 0.6 : 1 }}
              >
                {architecting ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                {architecting ? "Deep Architecting..." : "Architect with AI (Deep Optimize)"}
              </button>
            </div>
            {error && <p style={{ fontSize: 11, color: "var(--destructive, #ef4444)", marginTop: 6, margin: 0 }}>{error}</p>}
          </div>

          <div style={{ display: "flex", borderBottom: "1px solid var(--border)", gap: 4 }}>
            {TABS.map((t) => {
              const Icon = t.icon
              const active = activeTab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px",
                    border: "none", background: "none", cursor: "pointer", fontSize: 11.5,
                    fontWeight: active ? 700 : 500, color: active ? ACCENT : "var(--muted-fg)",
                    borderBottom: `2px solid ${active ? ACCENT : "transparent"}`, marginBottom: -1,
                  }}
                >
                  <Icon size={12} /> {t.label}
                </button>
              )
            })}
          </div>

          {activeTab === "overview" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={lbl}>Feature Title *</label>
                <input required type="text" placeholder="e.g. Workspace Role-Based Access Control" value={title} onChange={(e) => setTitle(e.target.value)} style={inp} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={lbl}>Module</label>
                  {/* A real select: a prefilled <input list> only offers datalist
                      options matching its current value, so every module but
                      the prefilled one was hidden. */}
                  <select
                    value={newModule ? NEW_MODULE : moduleName}
                    onChange={(e) => {
                      if (e.target.value === NEW_MODULE) { setNewModule(true); setModuleName("") }
                      else { setNewModule(false); setModuleName(e.target.value) }
                    }}
                    style={inp}
                  >
                    {moduleOptions.map((m) => (<option key={m} value={m}>{m}</option>))}
                    <option value={NEW_MODULE}>+ New module…</option>
                  </select>
                  {newModule && (
                    <input autoFocus type="text" placeholder="New module name" value={moduleName} onChange={(e) => setModuleName(e.target.value)} style={{ ...inp, marginTop: 6 }} aria-label="New module name" />
                  )}
                </div>
                <div>
                  <label style={lbl}>Primary Actor</label>
                  <input type="text" list="fm-actors" placeholder="e.g. Workspace Owner, Admin" value={actor} onChange={(e) => setActor(e.target.value)} style={inp} />
                  <datalist id="fm-actors"><option value="User" /><option value="Admin" /><option value="Workspace Owner" /><option value="Customer" /></datalist>
                </div>
              </div>
              <div>
                <label style={lbl}>Purpose & Business Monetization Value</label>
                <textarea rows={2} placeholder="Solves operational team friction and gates advanced seat provisioning on Pro/Enterprise plans..." value={purpose} onChange={(e) => setPurpose(e.target.value)} style={{ ...inp, resize: "vertical" }} />
              </div>
              <div>
                <label style={lbl}>5-Step Workflow Pipeline (User Journey)</label>
                <textarea rows={3} placeholder={"1. Owner navigates to Team Settings\n2. Enters invitee email and selects RBAC role\n3. System verifies seat license cap\n4. Dispatch secure token invite link\n5. Invitee accepts and role session activates"} value={workflow} onChange={(e) => setWorkflow(e.target.value)} style={{ ...inp, resize: "vertical" }} />
              </div>
            </div>
          )}

          {activeTab === "rules" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={lbl}>Business Rules & Acceptance Criteria (one per line)</label>
                <textarea rows={4} placeholder={"• Invites expire strictly after 7 calendar days\n• Only Workspace Owners can transfer ownership\n• Tier limits prevent invites beyond purchased seat count"} value={rules} onChange={(e) => setRules(e.target.value)} style={{ ...inp, resize: "vertical" }} />
              </div>
              <div>
                <label style={lbl}>Edge Cases & Failure Mitigations (one per line)</label>
                <textarea rows={4} placeholder={"• Invitee email already belongs to another active workspace -> prompt account switch\n• Webhook delivery timeout -> queue exponential backoff retry\n• Payment card failure during seat proration -> maintain grace period"} value={edgeCases} onChange={(e) => setEdgeCases(e.target.value)} style={{ ...inp, resize: "vertical" }} />
              </div>
            </div>
          )}

          {activeTab === "contract" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={lbl}>Inputs / Parameters (one per line)</label>
                  <textarea rows={3} placeholder={"email: string (valid email)\nrole: 'admin' | 'member'\nworkspaceId: string"} value={inputs} onChange={(e) => setInputs(e.target.value)} style={{ ...inp, resize: "vertical" }} />
                </div>
                <div>
                  <label style={lbl}>Outputs / Responses (one per line)</label>
                  <textarea rows={3} placeholder={"invitationId: string\nstatus: 'pending' | 'sent'\nexpiresAt: ISO timestamp"} value={outputs} onChange={(e) => setOutputs(e.target.value)} style={{ ...inp, resize: "vertical" }} />
                </div>
              </div>
              <div>
                <label style={lbl}>Validations (one per line)</label>
                <textarea rows={2} placeholder={"• Validate email regex RFC 5322\n• Role must match enum whitelist"} value={validations} onChange={(e) => setValidations(e.target.value)} style={{ ...inp, resize: "vertical" }} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={lbl}>RBAC Permissions (one per line)</label>
                  <textarea rows={2} placeholder={"workspace:members:invite\nbilling:seats:prorate"} value={permissions} onChange={(e) => setPermissions(e.target.value)} style={{ ...inp, resize: "vertical" }} />
                </div>
                <div>
                  <label style={lbl}>Analytics Events / Telemetry (one per line)</label>
                  <textarea rows={2} placeholder={"team_invite_sent\nseat_upgrade_prorated"} value={analyticsEvents} onChange={(e) => setAnalyticsEvents(e.target.value)} style={{ ...inp, resize: "vertical" }} />
                </div>
              </div>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 12, borderTop: "1px solid var(--border)" }}>
            <div style={{ fontSize: 11, color: "var(--muted-fg)" }}>
              {title.trim() ? `Module: ${moduleName || "Core"} • Actor: ${actor || "User"}` : "Enter feature title to save"}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" disabled={isSaving} onClick={onClose} style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid var(--border)", backgroundColor: "var(--card)", color: "var(--muted-fg)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                Cancel
              </button>
              <button className="btn-std" type="submit" disabled={isSaving || !title.trim()} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 16px", fontSize: 12.5, fontWeight: 700, cursor: isSaving || !title.trim() ? "not-allowed" : "pointer", opacity: isSaving || !title.trim() ? 0.6 : 1 }}>
                {isSaving ? (<><Loader2 size={13} className="animate-spin" /> Saving...</>) : (<><Check size={13} /> {isEdit ? "Update Specification" : "Save Specification"}</>)}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
