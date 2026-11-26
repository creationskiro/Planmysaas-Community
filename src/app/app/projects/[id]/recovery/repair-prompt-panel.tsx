"use client"

import { useState } from "react"
import { Copy, Check, ShieldAlert, Wrench } from "lucide-react"

const A = "#FF7A00"
const C = { card: "var(--card)", border: "var(--border)", text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)" }

interface Snapshot {
  projectName: string
  hasIdea: boolean; hasArch: boolean; hasFeat: boolean; hasTech: boolean
  hasPhase: boolean; hasFb: boolean; hasAnalysis: boolean; hasPrompts: boolean
  featureCount: number; phaseCount: number; archVersion: string | null; completedCount: number
  nodeCount: number; modelCount: number; serviceCount: number; endpointCount: number
  routeCount: number; pageCount: number; promptCount: number
}

function buildRepairPrompt(s: Snapshot): string {
  const locked: string[] = []
  const missing: string[] = []

  if (s.hasIdea)     locked.push("Project Idea (problem statement, audience, business model)")
  if (s.hasArch)     locked.push(`Architecture ${s.archVersion ?? ""} (${s.nodeCount} nodes)`)
  if (s.hasFeat)     locked.push(`Feature Specs (${s.featureCount} specifications)`)
  if (s.hasTech)     locked.push(`Technical Design (${s.modelCount} models, ${s.serviceCount} services, ${s.endpointCount} endpoints)`)
  if (s.hasPhase)    locked.push(`Phase Plan (${s.phaseCount} phases)`)
  if (s.hasFb)       locked.push(`Frontend Blueprint (${s.routeCount} routes, ${s.pageCount} pages)`)
  if (s.hasAnalysis) locked.push("Business Analysis (SWOT, PMF, GTM)")
  if (s.hasPrompts)  locked.push(`AI Prompt Pack (${s.promptCount} prompts)`)

  if (!s.hasArch)  missing.push("Architecture")
  if (!s.hasFeat)  missing.push("Feature Specs")
  if (!s.hasTech)  missing.push("Technical Design")
  if (!s.hasPhase) missing.push("Phase Plan")
  if (!s.hasFb)    missing.push("Frontend Blueprint")

  return `# AI Recovery & Continuity Prompt
# Project: ${s.projectName}
# Generated: ${new Date().toISOString().split("T")[0]}

## CONTEXT
You are continuing development on "${s.projectName}". ${locked.length} artifacts are locked.

## LOCKED ARTIFACTS (DO NOT MODIFY)
${locked.length > 0 ? locked.map(l => `  - ${l}`).join("\n") : "  - None yet — run Generate All first."}

## RULES
1. Do NOT alter module names, data models, API contracts, or route paths
2. Do NOT remove features from the Feature Specifications
3. Do NOT change phase sequence or timelines
4. Do NOT restructure authentication or permissions
5. Do NOT change the technology stack
6. You MAY add subfeatures, fix bugs, improve UX, implement unbuilt features
7. You MAY improve performance, error handling, and testing
8. Reference locked architecture for ALL design decisions
${missing.length > 0 ? `\n## GENERATE NEXT\n${missing.map(m => `  - ${m}`).join("\n")}` : ""}

## INSTRUCTION
Resume development from current state. Ask before modifying any locked artifact.`
}

export function RepairPromptPanel({ snapshot }: { snapshot: Snapshot }) {
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const prompt = buildRepairPrompt(snapshot)

  const copy = () => { navigator.clipboard.writeText(prompt); setCopied(true); setTimeout(() => setCopied(false), 2000) }

  const doneCount = [snapshot.hasArch, snapshot.hasFeat, snapshot.hasTech, snapshot.hasPhase, snapshot.hasFb, snapshot.hasAnalysis].filter(Boolean).length

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <ShieldAlert style={{ width: 14, height: 14, color: "#f59e0b" }} />
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.09em" }}>AI Recovery Prompt</p>
      </div>

      {doneCount === 0 ? (
        <div style={{ padding: 20, backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, textAlign: "center" }}>
          <Wrench style={{ width: 24, height: 24, color: C.muted, margin: "0 auto 10px" }} />
          <p style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>Generate the pipeline first</p>
          <p style={{ fontSize: 12, color: C.muted, lineHeight: 1.5 }}>Repair prompt auto-generates once you have Architecture or Features.</p>
        </div>
      ) : (
        <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
          {/* Header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldAlert size={13} style={{ color: "#f59e0b" }} />
              <span style={{ fontSize: 11, fontWeight: 600, color: C.text }}>repair_prompt.txt</span>
              <span style={{ fontSize: 9, color: C.muted }}>— {snapshot.projectName} — {doneCount} locked</span>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button onClick={() => setExpanded(!expanded)} style={{ padding: "4px 10px", borderRadius: 6, border: `1px solid ${C.border}`, backgroundColor: "transparent", color: C.muted, fontSize: 10, fontWeight: 600, cursor: "pointer" }}>
                {expanded ? "Collapse" : "Preview"}
              </button>
              <button onClick={copy} style={{ display: "flex", alignItems: "center", gap: 5, padding: "4px 12px", borderRadius: 6, backgroundColor: copied ? "#16a34a" : A, border: "none", color: "#fff", fontSize: 10, fontWeight: 600, cursor: "pointer" }}>
                {copied ? <Check size={10} /> : <Copy size={10} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          {/* Expandable prompt */}
          {expanded && (
            <pre style={{ padding: "14px 18px", margin: 0, fontSize: 11, lineHeight: 1.7, color: C.sub, fontFamily: "'SF Mono', 'Fira Code', Menlo, monospace", whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: 350, overflowY: "auto", backgroundColor: "var(--bg)" }}>
              {prompt}
            </pre>
          )}

          {/* Usage hint */}
          <div style={{ padding: "8px 16px", borderTop: expanded ? `1px solid ${C.border}` : "none" }}>
            <p style={{ fontSize: 10, color: C.muted, lineHeight: 1.5 }}>
              Paste into Claude, Cursor, or any AI tool when it goes off-track. Protects your {doneCount} locked artifacts.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
