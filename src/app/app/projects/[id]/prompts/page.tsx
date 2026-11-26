"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  Wand2, Play, Loader2, Copy, Check, Trash2, AlertTriangle,
  Clock, Hash, ChevronDown, ChevronRight, Zap, AlertCircle,
  CheckCircle2, Circle, ArrowRight, Sparkles, Shield, Download, ExternalLink,
  FileText, Folder, FolderOpen, PanelLeftClose, PanelLeftOpen,
} from "lucide-react"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { PageHeader } from "@/components/layout/page-header"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { UpgradeContextBadge } from "@/components/upgrade/upgrade-context-badge"

// ── Smart prompt renderer ──────────────────────────────────────────────────────
function PromptContentRenderer({ content }: { content: string }) {
  // Split into sections on lines that look like ALL-CAPS HEADERS or ===/--- dividers
  const lines = content.split("\n")
  type Section = { heading: string | null; body: string[] }
  const sections: Section[] = []
  let current: Section = { heading: null, body: [] }

  for (const line of lines) {
    const trimmed = line.trim()
    // Detect section header: ALL CAPS line, or line ending with colon that is short
    const isHeader =
      (trimmed.length > 2 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed) && trimmed.length < 80 && !trimmed.startsWith("http")) ||
      (/^[A-Z][A-Z\s&/()-]{4,}:$/.test(trimmed))
    // Detect divider
    const isDivider = /^[-=]{3,}$/.test(trimmed)

    if ((isHeader || isDivider) && (current.body.join("").trim() || current.heading)) {
      sections.push(current)
      current = { heading: isHeader ? trimmed.replace(/:$/, "") : null, body: [] }
    } else if (isHeader && !current.heading && current.body.length === 0) {
      current.heading = trimmed.replace(/:$/, "")
    } else if (!isDivider) {
      current.body.push(line)
    }
  }
  if (current.body.length || current.heading) sections.push(current)

  // If no sections were detected (prompt is one big blob), just render nicely
  if (sections.length <= 1) {
    return (
      <div style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.85, whiteSpace: "pre-wrap", fontFamily: "'SF Mono', 'Fira Code', Menlo, monospace", backgroundColor: "var(--bg)", border: "1px solid var(--border)", borderRadius: 12, padding: "20px 22px" }}>
        {content}
      </div>
    )
  }

  const pillColors = [
    { bg: "rgba(255,122,0,0.06)", border: "rgba(255,122,0,0.15)", text: "#FF7A00" },
    { bg: "var(--success-muted)", border: "rgba(34,197,94,0.2)", text: "var(--success)" },
    { bg: "rgba(139,92,246,0.06)", border: "rgba(139,92,246,0.15)", text: "#8b5cf6" },
    { bg: "var(--warning-muted)", border: "rgba(240,180,41,0.2)", text: "var(--warning)" },
    { bg: "rgba(6,182,212,0.06)", border: "rgba(6,182,212,0.15)", text: "#06b6d4" },
  ]

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {sections.map((sec, i) => {
        const col = pillColors[i % pillColors.length]
        const bodyText = sec.body.join("\n").trim()
        // Split body into bullet points if lines start with bullets
        const bodyLines = sec.body.filter(l => l.trim())
        const hasBullets = bodyLines.some(l => /^[•\-*]\s/.test(l.trim()))
        return (
          <div key={i} style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden" }}>
            {sec.heading && (
              <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--border)", backgroundColor: col.bg }}>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: col.text, textTransform: "uppercase" }}>
                  {sec.heading}
                </span>
              </div>
            )}
            <div style={{ padding: "14px 16px" }}>
              {hasBullets ? (
                <ul style={{ margin: 0, padding: "0 0 0 16px", display: "flex", flexDirection: "column", gap: 5 }}>
                  {bodyLines.map((l, j) => (
                    <li key={j} style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.7 }}>
                      {l.replace(/^[•\-*]\s+/, "")}
                    </li>
                  ))}
                </ul>
              ) : (
                <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.8, margin: 0, whiteSpace: "pre-wrap" }}>
                  {bodyText}
                </p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton, SecondaryButton } from "@/components/shared/buttons"
import { NovaButton } from "@/components/ui/nova-button"
import { VersionDropdown } from "@/components/shared/version-dropdown"
import { confirmAction } from "@/components/shared/confirm-dialog"

const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  sidebar: "var(--muted)", label: "var(--muted-fg)", text: "var(--fg)",
  sub: "var(--muted-fg)", muted: "var(--muted-fg)", accent: "#FF7A00",
}

function formatDate(iso: string) {
  const d = new Date(iso)
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) +
    " · " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
}

interface PipelineStage {
  key: string
  label: string
  href: string
  done: boolean
  required: boolean
}

interface PipelineStatus {
  stages: PipelineStage[]
  requiredDone: boolean
  allDone: boolean
  completedCount: number
  total: number
}

export default function PromptsPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: packs = [], mutate: mutatePacks } = useProjectApi(projectId, "prompts")

  // Auto-refresh on Nova background task completion (no manual refresh).
  useNovaTaskEvents(projectId, ["prompts.regenerate"], {
    onComplete: () => { void mutatePacks() },
    onFailed:   () => { void mutatePacks() },
  })

  const [selectedPackId, setSelectedPackId] = useState<string | null>(null)
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [activeItem, setActiveItem] = useState<any>(null)
  const [generating, setGenerating] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const [runningAll, setRunningAll] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [packMenuOpen, setPackMenuOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pipeline, setPipeline] = useState<PipelineStatus | null>(null)
  const [pipelineLoading, setPipelineLoading] = useState(true)

  const selectedPack = packs.find((p: any) => p.id === selectedPackId) ?? packs[0] ?? null
  const [refHeaderOn, setRefHeaderOn] = useState(true)

  // Auto-select first pack
  useEffect(() => {
    if (packs.length > 0 && !selectedPackId) {
      setSelectedPackId(packs[0].id)
      const firstItem = packs[0]?.items?.[0]
      if (firstItem) { setActiveCategory(firstItem.category); setActiveItem(firstItem) }
    }
  }, [packs, selectedPackId])

  // Fetch pipeline status
  const fetchPipeline = useCallback(async () => {
    const res = await fetch(`/api/projects/${projectId}/pipeline-status`)
    if (res.ok) setPipeline(await res.json())
    setPipelineLoading(false)
  }, [projectId])

  useEffect(() => { fetchPipeline() }, [fetchPipeline])

  // Poll while any pack is in draft state
  useEffect(() => {
    const hasDraft = packs.some((p: any) => p.status === "draft")
    if (!hasDraft) return
    const t = setInterval(() => mutatePacks(), 3000)
    return () => clearInterval(t)
  }, [packs, mutatePacks])

  // Poll pipeline while running autopilot
  useEffect(() => {
    if (!runningAll) return
    const t = setInterval(fetchPipeline, 4000)
    return () => clearInterval(t)
  }, [runningAll, fetchPipeline])

  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "prompts",
    onSuccess: async (pack: any) => {
      if (pack?.id) setSelectedPackId(pack.id)
      await mutatePacks()
    },
  })
  useEffect(() => {
    setGenerating(isGenerating)
    if (isGenerating) setShowProgress(true)
  }, [isGenerating])

  const runFullPipeline = async () => {
    setRunningAll(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/autopilot`, { method: "POST" })
      if (!res.ok) {
        const d = await res.json()
        setError(d.error ?? "Pipeline run failed")
      } else {
        await fetchPipeline()
        await mutatePacks()
      }
    } catch { setError("Pipeline run failed") }
    finally { setRunningAll(false) }
  }

  const deletePack = async (packId: string) => {
    const { confirmed } = await confirmAction({
      title: "Delete this prompt pack?",
      description: "Every prompt in the pack goes with it.",
      confirmLabel: "Delete pack",
      tone: "danger",
    })
    if (!confirmed) return
    setDeleting(true)
    const remaining = packs.filter((p: any) => p.id !== packId)
    mutatePacks(remaining, { revalidate: false })
    setSelectedPackId(remaining[0]?.id ?? null)
    setActiveItem(remaining[0]?.items?.[0] ?? null)
    setActiveCategory(remaining[0]?.items?.[0]?.category ?? null)
    await fetch(`/api/projects/${projectId}/prompts`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packId }),
    })
    mutatePacks()
    setDeleting(false)
  }

  const copyToClipboard = () => {
    if (!activeItem?.content) return
    let text = activeItem.content
    if (refHeaderOn && pipeline) {
      const done = pipeline.stages?.filter((s: any) => s.done).map((s: any) => s.label) ?? []
      const doneSummary = done.length > 3
        ? done.slice(0, 3).join(", ") + " +" + String(done.length - 3) + " more"
        : done.join(", ") || "None"
      const header = [
        "# REFERENCE HEADER — AI Build Context",
        "# Pipeline: " + pipeline.completedCount + "/" + pipeline.total + " stages complete",
        "# Completed: " + doneSummary,
        "# Generated: " + new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
        "# ─────────────────────────────────────────────",
        "",
      ].join("\n")
      text = header + text
    }
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const selectCategory = (cat: string, items: any[]) => {
    setActiveCategory(cat)
    setActiveItem(items[0])
  }

  const grouped: Record<string, any[]> = selectedPack?.items?.reduce((acc: Record<string, any[]>, item: any) => {
    if (!acc[item.category]) acc[item.category] = []
    acc[item.category].push(item)
    return acc
  }, {}) ?? {}

  const isDraft = selectedPack?.status === "draft"
  const isError = selectedPack?.status === "error"
  const totalPrompts = selectedPack?.items?.length ?? 0
  const totalCategories = Object.keys(grouped).length

  const wordCount = activeItem?.content
    ? activeItem.content.split(/\s+/).filter(Boolean).length
    : 0
  const charCount = activeItem?.content?.length ?? 0

  // ── Pipeline gate — block if required stages are not done ─────────────────
  if (pipelineLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", backgroundColor: C.bg }}>
        <PageHeader title="Prompt Studio" description="AI-ready build prompts for Cursor, Claude Code, and other AI coding tools." />
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Loader2 style={{ width: 20, height: 20, color: C.muted }} className="animate-spin" />
        </div>
      </div>
    )
  }

  if (pipeline && !pipeline.requiredDone && packs.length === 0) {
    const incomplete = pipeline.stages.filter(s => !s.done)
    const incompleteRequired = incomplete.filter(s => s.required)

    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", backgroundColor: C.bg }}>
        <PageHeader title="Prompt Studio" description="AI-ready build prompts for Cursor, Claude Code, and other AI coding tools." />

        <div style={{ flex: 1, overflowY: "auto", padding: "32px 40px" }}>
          {/* Gate header */}
          <div style={{ maxWidth: 580, margin: "0 auto" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 52, height: 52, backgroundColor: "rgba(255,122,0,0.08)", border: "1px solid rgba(255,122,0,0.2)", borderRadius: 14, marginBottom: 20 }}>
              <Wand2 style={{ width: 22, height: 22, color: "#FF7A00" }} />
            </div>

            <h2 style={{ fontSize: 22, fontWeight: 700, color: C.text, marginBottom: 8 }}>
              Complete the pipeline first
            </h2>
            <p style={{ fontSize: 14, color: C.sub, lineHeight: 1.7, marginBottom: 28 }}>
              Prompt packs are only as good as the data behind them. The more pipeline stages you complete — research, architecture, feature specs, technical design — the more specific, implementation-ready, and powerful your prompts will be.
            </p>

            {/* Generate All CTA */}
            <div style={{ padding: "18px 20px", backgroundColor: "rgba(255,122,0,0.06)", border: "1px solid rgba(255,122,0,0.15)", borderRadius: 14, marginBottom: 24, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <p style={{ fontSize: 13, fontWeight: 700, color: "#FF7A00", marginBottom: 4 }}>
                  Generate the full pipeline in one click
                </p>
                <p style={{ fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.6 }}>
                  Runs research → analysis → architecture → features → technical design → phases → prompts automatically in sequence.
                </p>
              </div>
              <NovaButton
                onClick={runFullPipeline}
                disabled={runningAll}
                loading={runningAll}
                loadingLabel="Running…"
                variant="outline"
                size="md"
                icon={Sparkles}
              >
                Generate All
              </NovaButton>
            </div>

            {/* Stage checklist */}
            <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.muted, marginBottom: 12 }}>
              Pipeline Stages — {pipeline.completedCount}/{pipeline.total} complete
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {pipeline.stages.map(stage => (
                <div
                  key={stage.key}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "12px 16px", borderRadius: 10,
                    backgroundColor: stage.done ? "var(--success-muted)" : C.card,
                    border: `1px solid ${stage.done ? "rgba(34,197,94,0.2)" : stage.required ? "rgba(239,68,68,0.2)" : C.border}`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {stage.done
                      ? <CheckCircle2 style={{ width: 16, height: 16, color: "var(--success)", flexShrink: 0 }} />
                      : <Circle style={{ width: 16, height: 16, color: stage.required ? "var(--destructive)" : C.muted, flexShrink: 0 }} />
                    }
                    <div>
                      <p style={{ fontSize: 13, fontWeight: 600, color: stage.done ? "var(--success)" : C.text }}>
                        {stage.label}
                        {stage.required && !stage.done && (
                          <span style={{ marginLeft: 6, fontSize: 10, color: "var(--destructive)", fontWeight: 700 }}>REQUIRED</span>
                        )}
                      </p>
                      {stage.done && (
                        <p style={{ fontSize: 11, color: "var(--success)", marginTop: 1 }}>Complete</p>
                      )}
                    </div>
                  </div>
                  {!stage.done && (
                    <SecondaryButton href={`/app/projects/${projectId}/${stage.href}`}>
                      Go <ArrowRight style={{ width: 11, height: 11 }} />
                    </SecondaryButton>
                  )}
                </div>
              ))}
            </div>

            {incompleteRequired.length === 0 && (
              <div style={{ marginTop: 20 }}>
                <PrimaryButton onClick={generate} loading={generating} loadingText="Generating…">
                  <Play style={{ width: 13, height: 13 }} />
                  Generate Prompts Now
                </PrimaryButton>
              </div>
            )}

            {error && (
              <div style={{ marginTop: 16, padding: "10px 14px", backgroundColor: "var(--destructive-muted)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 8, display: "flex", gap: 8, alignItems: "center" }}>
                <AlertCircle style={{ width: 14, height: 14, color: "var(--destructive)", flexShrink: 0 }} />
                <p style={{ fontSize: 12, color: "var(--destructive)" }}>{error}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ── Main Prompt Studio (pipeline done or packs exist) ─────────────────────
  const totalWords = selectedPack?.items?.reduce((s: number, i: any) => s + (i.content?.split(/\s+/).filter(Boolean).length ?? 0), 0) ?? 0
  const premiumCount = selectedPack?.items?.filter((i: any) => (i.content?.split(/\s+/).filter(Boolean).length ?? 0) > 400).length ?? 0

  const downloadPack = () => {
    window.open(`/api/projects/${projectId}/prompts/download?format=zip`, "_blank")
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader title="Prompt Studio" description="Copy-paste prompts for Cursor, Claude, v0, Bolt, Lovable — we write the context, your AI writes the code.">
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            onClick={downloadPack}
            title="Download the full prompt pack as a ZIP — master system prompt + conventions + one prompt per feature, plus the full blueprint as one Markdown file"
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "7px 12px", borderRadius: 8,
              border: `1px solid ${C.border}`, background: C.card,
              color: C.text, fontSize: 12, fontWeight: 600, cursor: "pointer",
            }}
          >
            <Download style={{ width: 13, height: 13 }} />
            Download ZIP
          </button>
          {/* Pipeline status badge */}
          {pipeline && (
            <div style={{
              display: "flex", alignItems: "center", gap: 5,
              padding: "5px 10px", borderRadius: 8, fontSize: 11, fontWeight: 600,
              backgroundColor: pipeline.allDone ? "var(--success-muted)" : "var(--warning-muted)",
              border: `1px solid ${pipeline.allDone ? "rgba(34,197,94,0.2)" : "rgba(240,180,41,0.2)"}`,
              color: pipeline.allDone ? "var(--success)" : "var(--warning)",
            }}>
              {pipeline.allDone
                ? <><CheckCircle2 style={{ width: 12, height: 12 }} />Full pipeline</>
                : <><AlertCircle style={{ width: 12, height: 12 }} />{pipeline.completedCount}/{pipeline.total} stages</>
              }
            </div>
          )}

          {selectedPack && (
            <button
              onClick={() => deletePack(selectedPack.id)}
              disabled={deleting || isDraft}
              style={{
                display: "flex", alignItems: "center", gap: 5,
                padding: "7px 12px", fontSize: 12, cursor: "pointer",
                backgroundColor: "var(--destructive-muted)", border: "1px solid rgba(239,68,68,0.2)",
                borderRadius: 8, color: "var(--destructive)", opacity: deleting ? 0.5 : 1,
              }}
            >
              <Trash2 style={{ width: 13, height: 13 }} />
              {deleting ? "Deleting…" : "Delete Pack"}
            </button>
          )}
          {/* Pack selector in header */}
          {packs.length > 1 && (
            <VersionDropdown
              versions={packs}
              selected={selectedPack}
              onSelect={(v) => {
                setSelectedPackId(v.id)
                const firstItem = v.items?.[0]
                setActiveCategory(firstItem?.category ?? null)
                setActiveItem(firstItem ?? null)
              }}
              subtitle={(v) => `${v.items?.length ?? 0} prompts`}
            />
          )}
          <UpgradeContextBadge projectId={projectId} />
          <PrimaryButton onClick={generate} loading={generating} loadingText="Generating…">
            <Play style={{ width: 13, height: 13 }} />
            {packs.length > 0 ? "New Pack" : "Generate Prompts"}
          </PrimaryButton>
        </div>
      </PageHeader>

      <div style={{ padding: "12px 20px 0 20px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={generate} />
      </div>

      {error && (
        <div style={{ margin: "8px 20px 0", padding: "10px 14px", backgroundColor: "var(--destructive-muted)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 8, display: "flex", gap: 8, alignItems: "center" }}>
          <AlertCircle style={{ width: 14, height: 14, color: "var(--destructive)", flexShrink: 0 }} />
          <p style={{ fontSize: 12, color: "var(--destructive)" }}>{error}</p>
        </div>
      )}

      {/* Supported AI tools strip — always visible so users know what they can paste this into */}
      <div style={{ padding: "10px 20px", borderBottom: `1px solid ${C.border}`, backgroundColor: C.card, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: C.muted }}>
          Works with
        </span>
        {[
          { name: "Cursor",  url: "https://cursor.sh",     dot: "#3b82f6" },
          { name: "Claude",  url: "https://claude.ai",     dot: "#d97706" },
          { name: "v0",      url: "https://v0.dev",        dot: "#8b5cf6" },
          { name: "Bolt",    url: "https://bolt.new",      dot: "#10b981" },
          { name: "Lovable", url: "https://lovable.dev",   dot: "#ec4899" },
          { name: "Copilot", url: "https://github.com/features/copilot", dot: "#6366f1" },
        ].map(t => (
          <a key={t.name} href={t.url} target="_blank" rel="noreferrer" style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            padding: "4px 9px", borderRadius: 999,
            border: `1px solid ${C.border}`, background: C.bg,
            color: C.text, fontSize: 11, fontWeight: 600, textDecoration: "none",
          }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: t.dot }} />
            {t.name}
            <ExternalLink style={{ width: 10, height: 10, color: C.muted }} />
          </a>
        ))}
      </div>

      {packs.length === 0 ? (
        <EmptyState
          icon={Wand2}
          title="No prompts yet"
          description="Generate your AI prompt pack — a master system prompt + per-feature build prompts that any AI coding tool (Cursor, Claude, v0, Bolt) can use to build the real app."
          action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate Prompts</PrimaryButton>}
        />
      ) : isError ? (
        // A failed version used to fall straight through to the file explorer,
        // which rendered an empty tree and "Select a prompt from the tree to
        // preview it" — visually identical to a pack that had generated fine
        // and simply had nothing selected. `isError` was computed and never
        // used, so a failure produced no signal at all and the only way to
        // learn about it was to generate again. One project reached seven dead
        // versions that way.
        <EmptyState
          icon={AlertTriangle}
          title="This version didn't generate"
          description={
            selectedPack?.errorMessage
              ?? "The generation failed before any prompts were written. Nothing was saved for this version."
          }
          action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Try again</PrimaryButton>}
        />
      ) : isDraft && totalPrompts === 0 ? (
        <EmptyState
          icon={Loader2}
          title="Writing your prompts…"
          description="This pack takes a few minutes — the model plans all 26 blocks before writing any of them. You can leave this page; the result is saved to this version."
        />
      ) : (
        <PromptFileExplorer
          projectId={projectId}
          pack={selectedPack}
          grouped={grouped}
          copied={copied}
          onCopy={copyToClipboard}
          onDownload={downloadPack}
        />
      )}
    </div>
  )
}

// ── Folder-tree file explorer (premium, mobile-friendly) ───────────────────
type ExplorerNode = { name: string; path: string; isFile: boolean; children: ExplorerNode[]; item?: any }

function buildExplorerTree(grouped: Record<string, any[]>): ExplorerNode {
  // Map a prompt category + label → folder/file path. Keep category as folder.
  const root: ExplorerNode = { name: "/", path: "", isFile: false, children: [] }
  const slug = (s: string) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  for (const [cat, items] of Object.entries(grouped)) {
    const folder: ExplorerNode = { name: cat, path: slug(cat), isFile: false, children: [] }
    items.forEach((it: any, i: number) => {
      const filename = `${String(i + 1).padStart(2, "0")}-${slug(it.label ?? `prompt-${i + 1}`)}.md`
      folder.children.push({ name: filename, path: `${folder.path}/${filename}`, isFile: true, children: [], item: it })
    })
    root.children.push(folder)
  }
  return root
}

function PromptFileExplorer({
  projectId: _projectId, pack, grouped, copied, onCopy, onDownload,
}: { projectId: string; pack: any; grouped: Record<string, any[]>; copied: boolean; onCopy: () => void; onDownload: () => void }) {
  const [treeOpen, setTreeOpen] = useState(true)
  const [openFolders, setOpenFolders] = useState<Set<string>>(() => new Set(Object.keys(grouped).map(k => k.toLowerCase().replace(/[^a-z0-9]+/g, "-"))))
  const [selectedItem, setSelectedItem] = useState<any | null>(null)
  const tree = useMemo(() => buildExplorerTree(grouped), [grouped])

  // Default selection — first prompt in first folder
  useEffect(() => {
    if (selectedItem) return
    for (const f of tree.children) {
      const first = f.children.find((c: ExplorerNode) => c.isFile)
      if (first?.item) { setSelectedItem(first.item); return }
    }
  }, [tree, selectedItem])

  // Breakpoint — on mobile, hide tree when a file is selected
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])
  const showTree = !isMobile || !selectedItem || treeOpen
  const showContent = !isMobile || !!selectedItem

  const toggleFolder = (p: string) => {
    setOpenFolders(prev => {
      const n = new Set(prev)
      if (n.has(p)) n.delete(p); else n.add(p)
      return n
    })
  }

  const fileIconColor = (path: string) => {
    if (/master|00/.test(path)) return "#FF7A00"
    if (/feature/.test(path)) return "#3b82f6"
    if (/api|data|auth/.test(path)) return "#8b5cf6"
    if (/ui|test/.test(path)) return "#22c55e"
    return "var(--muted-fg)"
  }

  const wordCount = (selectedItem?.content?.split(/\s+/).filter(Boolean).length ?? 0) as number

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0 }}>
      {/* Desktop + tablet two-pane · mobile stack */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>

        {/* ── File tree (folder explorer) ── */}
        {showTree && (
          <div style={{
            width: isMobile ? "100%" : 280,
            flexShrink: 0,
            borderRight: isMobile ? "none" : `1px solid ${C.border}`,
            background: C.card,
            display: "flex", flexDirection: "column",
            overflow: "hidden",
          }}>
            <div style={{ padding: "10px 14px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                <Folder style={{ width: 13, height: 13, color: C.accent, flexShrink: 0 }} />
                <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", color: C.muted, textTransform: "uppercase", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {pack?.items?.length ?? 0} prompts · {Object.keys(grouped).length} folders
                </p>
              </div>
              {!isMobile && (
                <button onClick={() => setTreeOpen(o => !o)} style={{
                  background: "none", border: "none", cursor: "pointer", padding: 2, color: C.muted,
                }}>
                  <PanelLeftClose style={{ width: 14, height: 14 }} />
                </button>
              )}
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "6px 4px" }}>
              {tree.children.map((folder: ExplorerNode) => {
                const isOpen = openFolders.has(folder.path)
                return (
                  <div key={folder.path}>
                    <button
                      onClick={() => toggleFolder(folder.path)}
                      style={{
                        width: "100%", textAlign: "left",
                        display: "flex", alignItems: "center", gap: 6,
                        padding: "6px 10px", border: "none",
                        background: "transparent", cursor: "pointer",
                        fontSize: 12, fontWeight: 600, color: C.text,
                        borderRadius: 6,
                      }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "var(--muted)" }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent" }}
                    >
                      {isOpen ? <ChevronDown style={{ width: 11, height: 11, color: C.muted }} /> : <ChevronRight style={{ width: 11, height: 11, color: C.muted }} />}
                      {isOpen ? <FolderOpen style={{ width: 13, height: 13, color: C.accent }} /> : <Folder style={{ width: 13, height: 13, color: C.muted }} />}
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{folder.name}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: C.muted, background: "var(--muted)", padding: "1px 6px", borderRadius: 99 }}>{folder.children.length}</span>
                    </button>
                    {isOpen && folder.children.map((file: ExplorerNode) => {
                      const active = selectedItem?.id === file.item?.id
                      return (
                        <button
                          key={file.path}
                          onClick={() => setSelectedItem(file.item)}
                          style={{
                            width: "100%", textAlign: "left",
                            display: "flex", alignItems: "center", gap: 7,
                            padding: "5px 10px 5px 30px", border: "none",
                            background: active ? `${C.accent}15` : "transparent",
                            color: active ? C.accent : "var(--fg)",
                            cursor: "pointer", borderRadius: 6,
                            fontSize: 12, fontWeight: active ? 600 : 400,
                          }}
                          onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = "var(--muted)" }}
                          onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = "transparent" }}
                        >
                          <FileText style={{ width: 12, height: 12, color: fileIconColor(file.path), flexShrink: 0 }} />
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{file.name}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>

            {/* Pack download footer */}
            <div style={{ padding: "10px 12px", borderTop: `1px solid ${C.border}`, background: "var(--bg)" }}>
              <button className="btn-std"
                onClick={onDownload}
                style={{
                  width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                  padding: "8px 12px",
                  fontSize: 12, fontWeight: 700 }}
              >
                <Download style={{ width: 13, height: 13 }} />
                Download pack.zip
              </button>
              <p style={{ fontSize: 10, color: C.muted, textAlign: "center", marginTop: 6 }}>
                {pack?.items?.length ?? 0} markdown files · ready for Cursor, Claude, v0
              </p>
            </div>
          </div>
        )}

        {/* ── Content pane ── */}
        {showContent && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, overflow: "hidden", background: "var(--bg)" }}>
            {selectedItem ? (
              <>
                <div style={{
                  padding: "10px 16px", borderBottom: `1px solid ${C.border}`, background: C.card,
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
                  flexShrink: 0,
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    {isMobile && (
                      <button onClick={() => setSelectedItem(null)} style={{
                        background: "none", border: "none", cursor: "pointer", color: C.muted, padding: 2, marginRight: 4,
                      }}>
                        <ChevronRight style={{ width: 14, height: 14, transform: "rotate(180deg)" }} />
                      </button>
                    )}
                    <FileText style={{ width: 13, height: 13, color: C.accent, flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selectedItem.label}</p>
                      <p style={{ fontSize: 10.5, color: C.muted, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <Hash style={{ width: 9, height: 9, display: "inline", verticalAlign: "middle" }} /> {wordCount.toLocaleString()} words · {selectedItem.category}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={onCopy}
                    style={{
                      display: "flex", alignItems: "center", gap: 5,
                      padding: "6px 11px", borderRadius: 7, flexShrink: 0,
                      border: `1px solid ${copied ? "rgba(34,197,94,0.3)" : C.border}`,
                      background: copied ? "var(--success-muted)" : C.card,
                      color: copied ? "var(--success)" : C.text,
                      fontSize: 11.5, fontWeight: 600, cursor: "pointer",
                    }}
                  >
                    {copied ? <Check style={{ width: 12, height: 12 }} /> : <Copy style={{ width: 12, height: 12 }} />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px" }}>
                  <PromptContentRenderer content={selectedItem.content} />
                </div>
              </>
            ) : (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8, padding: 40, textAlign: "center" }}>
                <Zap style={{ width: 24, height: 24, color: C.muted }} />
                <p style={{ fontSize: 13, color: C.muted }}>Select a prompt from the tree to preview it.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
