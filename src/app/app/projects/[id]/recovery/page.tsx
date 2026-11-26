import { db } from "@/lib/db"
import { getUser } from "@/lib/auth"
import { PageHeader } from "@/components/layout/page-header"
import {
  CheckCircle2, Database, Layers, Wrench, Shield,
  FileText, BookOpen, Layout, Zap, GitBranch, Clock,
  AlertCircle, ArrowRight, Package, Cpu, Code2,
} from "lucide-react"
import { RepairPromptPanel } from "./repair-prompt-panel"

const A = "#FF7A00"
const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
}

async function getSnapshots(projectId: string) {
  const [project, arch, feat, tech, phase, docs, fb, analysis, prompts, exports] = await Promise.all([
    db.project.findUnique({ where: { id: projectId }, include: { idea: true, productDefinition: true } }),
    db.architectureVersion.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { nodes: true, edges: true } }),
    db.featureSpecVersion.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { specs: true } }),
    db.technicalDesignVersion.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { dataModels: true, services: true, apiGroups: { include: { endpoints: true } } } }),
    db.phasePlanVersion.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { phases: true } }),
    db.document.findMany({ where: { projectId, status: "complete" }, orderBy: { createdAt: "desc" } }),
    db.frontendBlueprintVersion.findFirst({ where: { projectId, status: "complete" }, orderBy: { createdAt: "desc" }, include: { routes: true, pages: true } }),
    db.analysisRun.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    db.promptPack.findFirst({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { items: true } }),
    db.exportBundle.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } }),
  ])
  return { project, arch, feat, tech, phase, docs, fb, analysis, prompts, exports }
}

function ScoreRing({ value, max, color, size = 72 }: { value: number; max: number; color: string; size?: number }) {
  const pct = max > 0 ? (value / max) * 100 : 0
  const r = (size - 8) / 2
  const circ = 2 * Math.PI * r
  const offset = circ - (pct / 100) * circ
  return (
    <svg width={size} height={size} style={{ filter: `drop-shadow(0 0 6px ${color}60)` }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={5} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={5}
        strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dashoffset 0.8s cubic-bezier(0.4,0,0.2,1)" }} />
      <text x={size / 2} y={size / 2 - 4} textAnchor="middle" style={{ fontSize: 18, fontWeight: 800, fill: "var(--fg)" }}>{value}</text>
      <text x={size / 2} y={size / 2 + 11} textAnchor="middle" style={{ fontSize: 9, fontWeight: 600, fill: color }}>of {max}</text>
    </svg>
  )
}

export default async function RecoveryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await getUser()
  const { project, arch, feat, tech, phase, docs, fb, analysis, prompts, exports } = await getSnapshots(id)

  const totalArtifacts = 9
  const completedCount = [project?.idea, arch, feat, tech, phase, fb, analysis, prompts].filter(Boolean).length + (docs?.length ? 1 : 0)
  const pct = Math.round((completedCount / totalArtifacts) * 100)

  // Rich details
  const nodeCount = arch?.nodes?.length ?? 0
  const edgeCount = arch?.edges?.length ?? 0
  const featCount = feat?.specs?.length ?? 0
  const modelCount = tech?.dataModels?.length ?? 0
  const serviceCount = tech?.services?.length ?? 0
  const endpointCount = tech?.apiGroups?.flatMap((g: any) => g.endpoints)?.length ?? 0
  const phaseCount = phase?.phases?.length ?? 0
  const totalWeeks = phase?.phases?.reduce((s: number, p: any) => s + (p.estimatedWeeks ?? 0), 0) ?? 0
  const routeCount = fb?.routes?.length ?? 0
  const pageCount = (fb?.pages?.filter((p: any) => p.name !== "__meta__")?.length) ?? 0
  const promptCount = prompts?.items?.length ?? 0
  const docCount = docs?.length ?? 0

  const ARTIFACTS = [
    { icon: Database, color: A, label: "Project Idea", exists: !!project?.idea, date: project?.idea?.updatedAt, detail: project?.idea?.problemStatement?.slice(0, 80), stats: project?.idea ? "Problem + Audience + Business Model" : null },
    { icon: Layers, color: "#818cf8", label: "Architecture", exists: !!arch, date: arch?.createdAt, detail: arch ? `${arch.versionTag} — ${nodeCount} nodes, ${edgeCount} connections` : null, stats: arch ? `Tech: ${(arch as any).techStack?.join?.(", ") ?? "N/A"}` : null },
    { icon: CheckCircle2, color: "#4ade80", label: "Feature Specs", exists: !!feat, date: feat?.createdAt, detail: feat ? `${feat.versionTag} — ${featCount} developer-ready specifications` : null, stats: feat ? `Modules: ${[...new Set(feat.specs?.map((s: any) => s.module))].join(", ")}` : null },
    { icon: Cpu, color: "#f87171", label: "Technical Design", exists: !!tech, date: tech?.createdAt, detail: tech ? `${tech.versionTag} — ${modelCount} models, ${serviceCount} services, ${endpointCount} endpoints` : null, stats: null },
    { icon: GitBranch, color: "#06b6d4", label: "Phase Plan", exists: !!phase, date: phase?.createdAt, detail: phase ? `${phase.phases?.length} phases, ~${totalWeeks} weeks total` : null, stats: phase ? phase.phases?.map((p: any) => p.name).join(" → ") : null },
    { icon: Layout, color: A, label: "Frontend Blueprint", exists: !!fb, date: fb?.createdAt, detail: fb ? `${fb.versionTag} — ${routeCount} routes, ${pageCount} pages` : null, stats: null },
    { icon: Zap, color: "#f59e0b", label: "Analysis", exists: !!analysis, date: analysis?.createdAt, detail: analysis ? `Status: ${analysis.status}` : null, stats: null },
    { icon: Code2, color: "#a855f7", label: "AI Prompt Pack", exists: !!prompts, date: prompts?.createdAt, detail: prompts ? `${promptCount} copy-paste coding prompts` : null, stats: null },
    { icon: BookOpen, color: "#0ea5e9", label: "Documentation", exists: docCount > 0, date: docs?.[0]?.createdAt, detail: docCount > 0 ? `${docCount} document${docCount > 1 ? "s" : ""} generated` : null, stats: null },
  ]

  const snapshotSummary = {
    projectName: project?.name ?? "Unnamed Project",
    hasIdea: !!project?.idea, hasArch: !!arch, hasFeat: !!feat, hasTech: !!tech,
    hasPhase: !!phase, hasFb: !!fb, hasAnalysis: !!analysis, hasPrompts: !!prompts,
    featureCount: featCount, phaseCount, archVersion: arch?.versionTag ?? null, completedCount,
    nodeCount, modelCount, serviceCount, endpointCount, routeCount, pageCount, promptCount,
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader title="Project Recovery" description="Complete snapshot of all generated artifacts — auto-saved after every step. Use the repair prompt to protect your architecture." />

      <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>

        {/* ── Hero Stats Bar ── */}
        {/* Wraps: on a phone the counts drop under the ring and summary. */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 20, padding: "20px 24px", backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 14, marginBottom: 20, position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", top: -40, right: -40, width: 120, height: 120, borderRadius: "50%", background: `radial-gradient(circle, ${A}10, transparent 70%)`, pointerEvents: "none" }} />
          <ScoreRing value={completedCount} max={totalArtifacts} color={pct === 100 ? "#4ade80" : A} size={80} />
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 4, flex: "1 1 180px", minWidth: 0 }}>
            <p style={{ fontSize: 16, fontWeight: 800, color: C.text }}>{pct === 100 ? "All artifacts generated" : `${pct}% Complete`}</p>
            <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>
              {pct === 100
                ? "Your full blueprint is persisted. Every generation auto-saves so you never lose work."
                : `${completedCount} of ${totalArtifacts} artifacts generated. Run "Generate All" to complete the remaining.`}
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { label: "Nodes", value: nodeCount, color: "#818cf8" },
              { label: "Features", value: featCount, color: "#4ade80" },
              { label: "Models", value: modelCount, color: "#f87171" },
              { label: "Routes", value: routeCount, color: A },
              { label: "Endpoints", value: endpointCount, color: "#06b6d4" },
              { label: "Pages", value: pageCount, color: "#a855f7" },
            ].map(({ label, value, color }) => (
              <div key={label} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 8px", backgroundColor: `${color}10`, borderRadius: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 800, color }}>{value}</span>
                <span style={{ fontSize: 9, fontWeight: 600, color: C.muted, textTransform: "uppercase" }}>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Artifact Cards ── */}
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>Artifact Snapshot</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 24 }}>
          {ARTIFACTS.map((a, i) => {
            const Icon = a.icon
            return (
              <div key={i} style={{
                display: "flex", alignItems: "flex-start", gap: 14, padding: "14px 16px",
                backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10,
                borderLeft: `3px solid ${a.exists ? a.color : "var(--border)"}`,
                position: "relative", overflow: "hidden", transition: "all 0.15s",
              }}>
                {a.exists && <div style={{ position: "absolute", top: -20, right: -20, width: 60, height: 60, borderRadius: "50%", background: `radial-gradient(circle, ${a.color}10, transparent 70%)`, pointerEvents: "none" }} />}
                <div style={{ width: 38, height: 38, borderRadius: 9, backgroundColor: `${a.color}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon style={{ width: 16, height: 16, color: a.exists ? a.color : C.muted }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: a.exists ? C.text : C.muted }}>{a.label}</p>
                    <span style={{
                      fontSize: 9, fontWeight: 700, padding: "2px 8px", borderRadius: 99,
                      backgroundColor: a.exists ? `${a.color}15` : "var(--muted)",
                      color: a.exists ? a.color : C.muted,
                    }}>{a.exists ? "Saved" : "Not generated"}</span>
                  </div>
                  {a.detail && <p style={{ fontSize: 11, color: C.sub, lineHeight: 1.5 }}>{a.detail}</p>}
                  {a.stats && <p style={{ fontSize: 10, color: C.muted, marginTop: 3, fontFamily: "monospace" }}>{a.stats}</p>}
                </div>
                {a.date && (
                  <div style={{ display: "flex", alignItems: "center", gap: 4, color: C.muted, flexShrink: 0 }}>
                    <Clock style={{ width: 10, height: 10 }} />
                    <span style={{ fontSize: 10 }}>{new Date(a.date).toLocaleDateString()}</span>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* ── Pipeline Flow ── */}
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>Generation Pipeline</p>
        <div style={{ display: "flex", alignItems: "center", gap: 0, padding: "14px 16px", backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 24, overflowX: "auto" }}>
          {["Idea", "Architecture", "Features", "Phases", "Tech Design", "Blueprint", "Prompts", "Docs"].map((step, i) => {
            const done = [!!project?.idea, !!arch, !!feat, !!phase, !!tech, !!fb, !!prompts, docCount > 0][i]
            const colors = [A, "#818cf8", "#4ade80", "#06b6d4", "#f87171", A, "#a855f7", "#0ea5e9"]
            const c = colors[i]
            return (
              <div key={step} style={{ display: "flex", alignItems: "center" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 70 }}>
                  <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: done ? `${c}20` : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {done ? <CheckCircle2 size={13} style={{ color: c }} /> : <AlertCircle size={13} style={{ color: C.muted }} />}
                  </div>
                  <span style={{ fontSize: 8, fontWeight: 600, color: done ? c : C.muted, textAlign: "center" }}>{step}</span>
                </div>
                {i < 7 && <div style={{ width: 20, height: 2, backgroundColor: done ? `${c}40` : "var(--border)", flexShrink: 0, marginBottom: 14 }} />}
              </div>
            )
          })}
        </div>

        {/* ── Repair Prompt ── */}
        <RepairPromptPanel snapshot={snapshotSummary} />

        <p style={{ fontSize: 11, color: C.muted, marginTop: 16, textAlign: "center" }}>
          Data auto-saved to database after each generation step
        </p>
      </div>
    </div>
  )
}
