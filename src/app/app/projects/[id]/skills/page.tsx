"use client"

/**
 * Skills page (spec §11, P2.1).
 *
 * Lists every skill visible to this project's workspace (system seeds +
 * workspace-owned). Each card has a "Run" button that opens a modal for
 * any required args, resolves the skill via the API, then hands off the
 * materialised prompt to the AiCommandPanel via a `nova:run-prompt` event.
 *
 * The panel listens for that event, opens itself, and sends the prompt
 * through the v2 chat loop — same path as a user typing the long form.
 */

import { useEffect, useMemo, useState } from "react"
import { useParams } from "next/navigation"
import useSWR from "swr"
import { PageHeader } from "@/components/layout/page-header"
import {
  Sparkles, Play, Loader2, AlertTriangle, Search, Wrench, X,
} from "lucide-react"

const A = "#FF7A00"

// ─── Types matching the API ────────────────────────────────────────────

interface SkillArg {
  name:         string
  label:        string
  type:         "string" | "text"
  required?:    boolean
  placeholder?: string
  default?:     string
}

interface SkillRow {
  id:               string
  name:             string
  displayName:      string
  description:      string
  category:         string
  argSchema:        SkillArg[]
  recommendedTools: string[]
  ownerType:        "system" | "workspace"
  enabled:          boolean
}

interface ListResponse { skills: SkillRow[] }

const fetcher = async (url: string) => {
  const r = await fetch(url, { cache: "no-store" })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json() as Promise<ListResponse>
}

// ─── Page ──────────────────────────────────────────────────────────────

export default function SkillsPage() {
  const params = useParams<{ id: string }>()
  const projectId = params?.id ?? ""

  const { data, error, isLoading } = useSWR<ListResponse>(
    projectId ? `/api/nova/projects/${projectId}/skills` : null,
    fetcher,
  )

  const [query, setQuery]         = useState("")
  const [activeCat, setActiveCat] = useState<string>("all")
  const [running, setRunning]     = useState<SkillRow | null>(null)

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const s of data?.skills ?? []) set.add(s.category)
    return ["all", ...Array.from(set).sort()]
  }, [data?.skills])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data?.skills ?? []).filter(s => {
      if (activeCat !== "all" && s.category !== activeCat) return false
      if (!q) return true
      return s.displayName.toLowerCase().includes(q)
        || s.description.toLowerCase().includes(q)
        || s.name.toLowerCase().includes(q)
    })
  }, [data?.skills, query, activeCat])

  return (
    <div style={{ padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader
        title="Skills"
        description="Saved prompt + toolset combos. Click Run to send into Nova chat with the recommended tools loaded."
      />

      {/* Filter row */}
      <div style={{ display: "flex", gap: 12, alignItems: "center", margin: "16px 0", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 240px", minWidth: 200 }}>
          <Search style={{
            position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)",
            width: 14, height: 14, color: "var(--muted-fg)",
          }} />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search skills…"
            style={{
              width: "100%", padding: "8px 10px 8px 32px", borderRadius: 6,
              border: "1px solid var(--border)", backgroundColor: "var(--card)",
              color: "var(--fg)", fontSize: 13,
            }}
          />
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {categories.map(c => (
            <button
              key={c}
              onClick={() => setActiveCat(c)}
              style={{
                padding: "6px 12px", borderRadius: 999, fontSize: 12, fontWeight: 600,
                border: `1px solid ${activeCat === c ? A : "var(--border)"}`,
                backgroundColor: activeCat === c ? `${A}15` : "var(--card)",
                color: activeCat === c ? A : "var(--fg)", cursor: "pointer",
              }}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div style={{ padding: 12, border: "1px solid #ef4444", borderRadius: 8, backgroundColor: "rgba(239,68,68,0.04)", color: "#dc2626" }}>
          Failed to load skills: {error.message}
        </div>
      )}

      {isLoading && (
        <div style={{ padding: 24, textAlign: "center", color: "var(--muted-fg)" }}>
          <Loader2 style={{ width: 18, height: 18, animation: "spin 1s linear infinite", display: "inline" }} /> Loading skills…
        </div>
      )}

      {!isLoading && filtered.length === 0 && (
        <div style={{ padding: 64, textAlign: "center", color: "var(--muted-fg)" }}>
          <Sparkles style={{ width: 32, height: 32, margin: "0 auto 12px" }} />
          <p style={{ fontSize: 14 }}>No skills match the current filter.</p>
        </div>
      )}

      {/* Skill grid */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
        gap: 12,
      }}>
        {filtered.map(s => (
          <SkillCard key={s.id} skill={s} onRun={() => setRunning(s)} />
        ))}
      </div>

      {running && (
        <RunModal
          skill={running}
          projectId={projectId}
          onClose={() => setRunning(null)}
        />
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

// ─── Card ──────────────────────────────────────────────────────────────

function SkillCard({ skill, onRun }: { skill: SkillRow; onRun: () => void }) {
  return (
    <div style={{
      padding: 14, border: "1px solid var(--border)", borderRadius: 10,
      backgroundColor: "var(--card)", display: "flex", flexDirection: "column", gap: 10,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{
          padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 700,
          backgroundColor: skill.ownerType === "system" ? `${A}15` : "var(--bg)",
          color: skill.ownerType === "system" ? A : "var(--muted-fg)",
          textTransform: "uppercase",
        }}>
          {skill.category}
        </span>
        {skill.ownerType === "workspace" && (
          <span style={{ fontSize: 10, color: "var(--muted-fg)", fontWeight: 600 }}>
            CUSTOM
          </span>
        )}
      </div>
      <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
        {skill.displayName}
      </h3>
      <p style={{ fontSize: 13, color: "var(--muted-fg)", margin: 0, flex: 1, lineHeight: 1.5 }}>
        {skill.description}
      </p>
      {skill.recommendedTools.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--muted-fg)", flexWrap: "wrap" }}>
          <Wrench style={{ width: 11, height: 11 }} />
          {skill.recommendedTools.slice(0, 3).map(t => (
            <code key={t} style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>{t}</code>
          ))}
          {skill.recommendedTools.length > 3 && (
            <span>+{skill.recommendedTools.length - 3} more</span>
          )}
        </div>
      )}
      <button className="btn-std"
        onClick={onRun}
        style={{
          padding: "8px 12px",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
          fontSize: 13, fontWeight: 600, marginTop: "auto" }}
      >
        <Play style={{ width: 13, height: 13 }} /> Run
      </button>
    </div>
  )
}

// ─── Run modal ─────────────────────────────────────────────────────────

function RunModal({ skill, projectId, onClose }: {
  skill:     SkillRow
  projectId: string
  onClose:   () => void
}) {
  const [args, setArgs]       = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const a of skill.argSchema) if (a.default) init[a.name] = a.default
    return init
  })
  const [busy, setBusy]       = useState(false)
  const [errMsg, setErrMsg]   = useState<string | null>(null)

  // Lock body scroll when modal open. Defensive cleanup — try/catch
  // protects against the React-DOM removeChild race when an extension
  // (Grammarly / Translate / etc.) has mutated body's children just
  // before unmount. See src/components/shared/modal.tsx for the shared
  // primitive new modals should use.
  useEffect(() => {
    let orig = ""
    try { orig = document.body.style.overflow; document.body.style.overflow = "hidden" } catch { /* body unavailable */ }
    return () => { try { if (document?.body?.style) document.body.style.overflow = orig } catch { /* unmount race */ } }
  }, [])

  async function runIt() {
    setBusy(true)
    setErrMsg(null)
    try {
      const res = await fetch(`/api/nova/projects/${projectId}/skills`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillName: skill.name, args }),
      })
      const data = await res.json()
      if (!res.ok) {
        setErrMsg(data?.error ?? `HTTP ${res.status}`)
        return
      }
      // Hand off to the chat panel via a window event the panel listens for.
      // The panel will open itself and stream through /api/nova/chat.
      window.dispatchEvent(new CustomEvent("nova:run-prompt", {
        detail: {
          prompt:    data.skill.finalPrompt,
          intent:    `skill:${skill.name}`,
          skillName: skill.name,
        },
      }))
      onClose()
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Network error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50,
        padding: 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          backgroundColor: "var(--bg)", borderRadius: 12, padding: 20,
          maxWidth: 480, width: "100%", border: "1px solid var(--border)",
          maxHeight: "90vh", overflowY: "auto",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Sparkles style={{ width: 18, height: 18, color: A }} />
          <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
            {skill.displayName}
          </h2>
          <button
            onClick={onClose}
            style={{ marginLeft: "auto", background: "transparent", border: "none", color: "var(--muted-fg)", cursor: "pointer", padding: 4 }}
            aria-label="Close"
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>
        <p style={{ fontSize: 13, color: "var(--muted-fg)", margin: "0 0 16px 0", lineHeight: 1.5 }}>
          {skill.description}
        </p>

        {skill.argSchema.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {skill.argSchema.map(a => (
              <label key={a.name} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)" }}>
                  {a.label}
                  {a.required && <span style={{ color: "#dc2626", marginLeft: 4 }}>*</span>}
                </span>
                {a.type === "text" ? (
                  <textarea
                    value={args[a.name] ?? ""}
                    onChange={e => setArgs(p => ({ ...p, [a.name]: e.target.value }))}
                    placeholder={a.placeholder}
                    rows={3}
                    style={inputSx}
                  />
                ) : (
                  <input
                    value={args[a.name] ?? ""}
                    onChange={e => setArgs(p => ({ ...p, [a.name]: e.target.value }))}
                    placeholder={a.placeholder}
                    style={inputSx}
                  />
                )}
              </label>
            ))}
          </div>
        )}

        {errMsg && (
          <div style={{
            marginTop: 12, padding: 10, borderRadius: 6,
            backgroundColor: "rgba(239,68,68,0.08)", color: "#dc2626",
            fontSize: 12, display: "flex", alignItems: "center", gap: 6,
          }}>
            <AlertTriangle style={{ width: 14, height: 14 }} /> {errMsg}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={onClose} disabled={busy} style={btnSecondary(busy)}>Cancel</button>
          <button onClick={runIt} disabled={busy} style={btnPrimary(busy)}>
            {busy
              ? <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
              : <Play style={{ width: 13, height: 13 }} />}
            Run skill
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Style helpers ─────────────────────────────────────────────────────

const inputSx: React.CSSProperties = {
  width: "100%", padding: 8, borderRadius: 6,
  border: "1px solid var(--border)", backgroundColor: "var(--card)",
  color: "var(--fg)", fontSize: 13, fontFamily: "inherit", resize: "vertical",
}

function btnPrimary(disabled: boolean): React.CSSProperties {
  return {
    padding: "8px 14px", borderRadius: 6, border: "none",
    backgroundColor: disabled ? "var(--muted)" : A, color: "white",
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600,
  }
}

function btnSecondary(disabled: boolean): React.CSSProperties {
  return {
    padding: "8px 14px", borderRadius: 6, border: "1px solid var(--border)",
    backgroundColor: "var(--card)", color: "var(--fg)",
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600,
  }
}
