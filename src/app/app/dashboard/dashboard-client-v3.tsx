"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import useSWR from "swr"
import {
  FolderKanban,
  Plus,
  Search,
  Network,
  Package,
  GitBranch,
  ArrowRight,
  Activity,
  Clock,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Lightbulb,
  Layers,
  Milestone,
  Code2,
  BarChart3,
  Target,
  Flame,
  Users,
  FileText,
  AlertTriangle,
  ListChecks,
  Rocket,
  X,
} from "lucide-react"
import { ClientGreeting } from "./client-greeting"
import { NovaButton } from "@/components/ui/nova-button"
import { IdeaHero } from "@/components/idea-validation/idea-hero"
import { FirstIdeaOnboarding } from "@/components/idea-validation/first-idea-onboarding"
import { DemoExampleStrip } from "@/components/onboarding/DemoExampleStrip"
import { useNewProjectModal } from "@/app/app/projects/new-project-button"

const fetcher = (url: string) => fetch(url).then(r => r.ok ? r.json() : null)

const ACCENT = "#FF7A00"
const IC = "var(--fg-tertiary)"

/* ── Helpers ───────────────────────────────────── */

function timeAgo(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return "just now"
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

function eventLabel(type: string, status: string): { label: string; icon: any; color: string } {
  const ok = status === "success"
  if (type.includes("research")) return { label: "Research completed", icon: ok ? CheckCircle2 : AlertCircle, color: ok ? "var(--success)" : "var(--destructive)" }
  if (type.includes("architecture")) return { label: "Architecture generated", icon: ok ? CheckCircle2 : AlertCircle, color: ok ? "var(--success)" : "var(--destructive)" }
  if (type.includes("features")) return { label: "Feature specs generated", icon: ok ? CheckCircle2 : AlertCircle, color: ok ? "var(--success)" : "var(--destructive)" }
  if (type.includes("phases")) return { label: "Phase plan generated", icon: ok ? CheckCircle2 : AlertCircle, color: ok ? "var(--success)" : "var(--destructive)" }
  if (type.includes("prompts")) return { label: "Prompt pack generated", icon: ok ? Sparkles : AlertCircle, color: ok ? ACCENT : "var(--destructive)" }
  if (type.includes("technical")) return { label: "Technical design generated", icon: ok ? CheckCircle2 : AlertCircle, color: ok ? "var(--success)" : "var(--destructive)" }
  if (type.includes("autopilot")) return { label: "Full pipeline completed", icon: CheckCircle2, color: "var(--success)" }
  if (type.includes("idea") || type.includes("analysis")) return { label: "Product analysis generated", icon: ok ? CheckCircle2 : AlertCircle, color: ok ? "var(--success)" : "var(--destructive)" }
  return { label: type.replaceAll("_", " "), icon: Activity, color: "var(--muted-fg)" }
}

function stageLabel(key: string): string {
  const map: Record<string, string> = {
    researchRuns: "Research",
    architectureVersions: "Architecture",
    featureSpecVersions: "Features",
    technicalDesignVersions: "Technical Design",
    phasePlanVersions: "Phases",
    promptPacks: "Prompt Packs",
  }
  return map[key] || key
}

const PIPELINE_STAGES = [
  { key: "researchRuns", label: "Research", icon: Search },
  { key: "architectureVersions", label: "Architecture", icon: Network },
  { key: "featureSpecVersions", label: "Features", icon: Layers },
  { key: "technicalDesignVersions", label: "Tech Design", icon: Code2 },
  { key: "phasePlanVersions", label: "Phases", icon: Milestone },
  { key: "promptPacks", label: "Prompts", icon: Sparkles },
] as const

/* ── Inline skeleton ────────────────────────────── */
function Skeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", backgroundColor: "var(--bg)" }}>
      <div style={{ padding: "24px 28px 20px", borderBottom: "1px solid var(--border)", backgroundColor: "var(--card)" }}>
        <div style={{ height: 22, width: 200, background: "var(--muted)", borderRadius: 6, marginBottom: 8 }} />
        <div style={{ height: 13, width: 280, background: "var(--muted)", borderRadius: 6 }} />
        <div style={{ display: "grid", gap: 10, marginTop: 18, gridTemplateColumns: "repeat(6, 1fr)" }} className="app-stats-grid">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} style={{ padding: "14px 16px", backgroundColor: "var(--bg)", border: "1px solid var(--border)", borderRadius: 10, height: 64 }} />
          ))}
        </div>
      </div>
      <div style={{ padding: "20px 28px" }}>
        <div style={{ height: 140, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, marginBottom: 12 }} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div style={{ height: 240, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12 }} />
          <div style={{ height: 240, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12 }} />
        </div>
      </div>
    </div>
  )
}

/* ── Main component ───────────────────────────────── */

export function DashboardClient() {
  const { openModal: openNewProjectModal } = useNewProjectModal()
  const { data, isLoading } = useSWR("/api/dashboard", fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60000,
  })

  // First-visit welcome banner (userflow audit P2-7). Shown when the user
  // arrives via ?welcome=1 from the onboarding-submit redirect. Dismisses
  // on X click or after the first session. sessionStorage (not localStorage)
  // so a logout/login from the same tab still shows it once — but refresh
  // within the same tab doesn't re-show.
  const searchParams = useSearchParams()
  const [showWelcome, setShowWelcome] = useState(false)

  useEffect(() => {
    if (searchParams.get("welcome") !== "1") return
    try {
      if (sessionStorage.getItem("pms-welcome-shown") === "1") return
      sessionStorage.setItem("pms-welcome-shown", "1")
    } catch { /* storage disabled → still show once, won't re-show after nav */ }
    setShowWelcome(true)
  }, [searchParams])

  if (isLoading || !data) return <Skeleton />

  const {
    userName,
    workspace,
    stats: s,
    velocity,
    streak,
    bottleneck,
    team,
    docs,
    promptPacks,
    feedback,
    checklist,
    recentProjects,
    recentActivity,
    allProjects,
  } = data

  const { projectCount, researchCount, exportCount, versionCount } = s ?? {}

  /* ── Derived analytics ── */
  const activeProjects = (allProjects ?? []).filter((p: any) => p.status !== "archived")

  const projectPipelines = activeProjects.map((p: any) => {
    const completed = PIPELINE_STAGES.filter(st => (p._count?.[st.key] ?? 0) > 0).length
    return { ...p, completed, pct: Math.round((completed / PIPELINE_STAGES.length) * 100) }
  })
  const pipelineAgg = PIPELINE_STAGES.map(st => ({
    ...st,
    projectsCompleted: activeProjects.filter((p: any) => (p._count?.[st.key] ?? 0) > 0).length,
    total: activeProjects.length,
  }))
  const avgCompletion = projectPipelines.length > 0
    ? Math.round(projectPipelines.reduce((sum: number, p: any) => sum + p.pct, 0) / projectPipelines.length)
    : 0

  const successEvents = (recentActivity ?? []).filter((e: any) => e.status === "success").length
  const failEvents = (recentActivity ?? []).filter((e: any) => e.status !== "success").length
  const successRate = recentActivity?.length > 0 ? Math.round((successEvents / recentActivity.length) * 100) : 100

  const groupedActivity: Record<string, any[]> = {}
  for (const ev of recentActivity ?? []) {
    const key = new Date(ev.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    if (!groupedActivity[key]) groupedActivity[key] = []
    groupedActivity[key].push(ev)
  }

  /* ── Velocity math ── */
  const projectDelta = velocity.projectsThisWeek - velocity.projectsLastWeek
  const eventDelta = velocity.eventsThisWeek - velocity.eventsLastWeek
  const projectDeltaPct = velocity.projectsLastWeek > 0
    ? Math.round(((velocity.projectsThisWeek - velocity.projectsLastWeek) / velocity.projectsLastWeek) * 100)
    : velocity.projectsThisWeek > 0 ? 100 : 0
  const eventDeltaPct = velocity.eventsLastWeek > 0
    ? Math.round(((velocity.eventsThisWeek - velocity.eventsLastWeek) / velocity.eventsLastWeek) * 100)
    : velocity.eventsThisWeek > 0 ? 100 : 0

  /* ── Smart suggestions (context-aware) ── */
  const suggestions: { text: string; href: string; icon: any; tone: "info" | "warn" | "success" }[] = []
  if (projectCount === 0) {
    suggestions.push({ text: "Create your first project to start building", href: "/app/projects/new", icon: Plus, tone: "info" })
  } else if (researchCount === 0) {
    suggestions.push({ text: "Run research on a project to unlock deeper insights", href: "/app/projects", icon: Search, tone: "info" })
  }
  if (projectCount > 0 && exportCount === 0) {
    suggestions.push({ text: "Export your first blueprint — developer-ready in seconds", href: "/app/projects", icon: Package, tone: "info" })
  }
  if (bottleneck && bottleneck.missing >= Math.max(1, Math.round(bottleneck.total * 0.5))) {
    suggestions.push({
      text: `${bottleneck.missing} of ${bottleneck.total} projects are missing ${stageLabel(bottleneck.stage)}`,
      href: "/app/projects",
      icon: AlertTriangle,
      tone: "warn",
    })
  }
  if (streak >= 3) {
    suggestions.push({ text: `${streak}-day build streak — keep it going with one more action`, href: "/app/projects", icon: Flame, tone: "success" })
  }

  const quickStats = [
    { label: "Active Projects", value: projectCount, icon: FolderKanban, href: "/app/projects" },
    { label: "Research Runs", value: researchCount, icon: Search, href: "/app/projects" },
    { label: "Docs Generated", value: docs.total, icon: FileText, href: "/app/projects" },
    { label: "Prompt Packs", value: promptPacks, icon: Sparkles, href: "/app/projects" },
    { label: "Exports Created", value: exportCount, icon: Package, href: "/app/projects" },
    { label: "Versions", value: versionCount, icon: GitBranch, href: "/app/projects" },
  ]

  /* ── RENDER ── */
  return (
    // dash-root → outer is the scroll container; .app-page-body inside
    // is overflow: visible (see globals.css). Result: hero + banners +
    // KPI grid scroll as one unified column instead of the hero staying
    // pinned. (Mobile audit fix 2026-04-30.)
    <div className="dash-root" style={{ display: "flex", flexDirection: "column", height: "100%", overflowY: "auto", backgroundColor: "var(--bg)" }}>


      {/* First-visit welcome banner (userflow audit P2-7) — one-shot
          orientation line. Dismissible.

          Wrapped in a slot that is always present. This banner and the one
          above it both used to appear out of nothing right after hydration,
          two siblings inserting themselves into the same parent in the same
          commit — which is how a customer got "Failed to execute
          'insertBefore' on 'Node'" on this page. The slot keeps the child
          list stable; only what is inside it changes. */}
      <div data-slot="welcome-banner">
      {showWelcome && (
        <div style={{
          padding: "12px 28px",
          display: "flex",
          alignItems: "center",
          gap: 14,
          backgroundColor: "rgba(255,122,0,0.06)",
          borderBottom: "1px solid rgba(255,122,0,0.2)",
        }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: "linear-gradient(135deg,#FF7A00,#FF9A35)",
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}>
            <Sparkles style={{ width: 16, height: 16, color: "#fff" }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
              Welcome aboard — your workspace is ready.
            </p>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0" }}>
              Every AI step runs on the provider keys set for this install. Hit <strong style={{ color: "var(--fg)" }}>New Project</strong> to start your first blueprint.
            </p>
          </div>
          <button
            onClick={() => {
              setShowWelcome(false)
              // Scrub ?welcome=1 so sharing the URL doesn't re-show the
              // banner to a teammate (userflow audit F18).
              if (typeof window !== "undefined" && window.history?.replaceState) {
                try { window.history.replaceState(null, "", "/app/dashboard") } catch { /* noop */ }
              }
            }}
            aria-label="Dismiss welcome"
            style={{
              background: "none", border: "none", cursor: "pointer",
              padding: 6, borderRadius: 6,
              color: "var(--muted-fg)", display: "flex",
            }}
          >
            <X style={{ width: 14, height: 14 }} />
          </button>
        </div>
      )}
      </div>

      {/* ══════ HERO ══════ */}
      <div className="dash-hero" style={{ padding: "24px 28px 20px", borderBottom: "1px solid var(--border)", backgroundColor: "var(--card)" }}>
        <div className="dash-hero-top" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <h1 className="dash-hero-h1" style={{ fontSize: 22, fontWeight: 700, color: "var(--fg)", letterSpacing: "-0.02em", marginBottom: 4 }}>
              <ClientGreeting userName={userName ?? "there"} />
            </h1>
            <p className="dash-hero-sub" style={{ fontSize: 13, color: "var(--muted-fg)", lineHeight: 1.5, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {projectCount === 0
                ? `Welcome to PlanMySaaS — let's build your first blueprint.`
                : `You have ${projectCount} active project${projectCount !== 1 ? "s" : ""} in ${workspace?.name ?? "your workspace"}.`
              }
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 99, background: "var(--muted)", border: "1px solid var(--border)", fontSize: 11, fontWeight: 600, color: "var(--fg-secondary)" }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: ACCENT }} />
                Community Edition
              </span>
              {streak >= 2 && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 99, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", fontSize: 11, fontWeight: 600, color: "#EF4444" }}>
                  <Flame style={{ width: 10, height: 10 }} />
                  {streak}-day streak
                </span>
              )}
            </p>
          </div>
          <div className="dash-hero-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {/* Discreet entry to validation flow for users who already have
                projects — empty-state hero only shows for brand-new users,
                so this button is the path for everyone else. */}
            {projectCount > 0 && (
              <NovaButton href="/app/ideas/new" variant="ghost" size="md" icon={Lightbulb}>
                Validate idea
              </NovaButton>
            )}
            <NovaButton onClick={openNewProjectModal} variant="outline" size="md" icon={Plus}>
              New Project
            </NovaButton>
          </div>
        </div>

        {/* Empty state — validation-first by default (Sprint 1 of idea-validation
            system, see docs/idea-validation/03-UX-FLOWS.md Flow A). User can
            opt out via "skip for now" link → falls back to project-first CTA
            below for backward compat. */}
        {projectCount === 0 && searchParams?.get("skip") !== "1" && (
          <>
            <FirstIdeaOnboarding />
            <IdeaHero />
          </>
        )}
        {projectCount === 0 && searchParams?.get("skip") === "1" && (
          <div style={{
            marginTop: 18,
            padding: "28px 32px",
            borderRadius: 14,
            background: `linear-gradient(135deg, rgba(255,122,0,0.08), rgba(255,154,53,0.04))`,
            border: "1px solid rgba(255,122,0,0.2)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 24,
            flexWrap: "wrap",
          }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: ACCENT, marginBottom: 6 }}>
                Start here
              </p>
              <h2 style={{ fontSize: 20, fontWeight: 700, color: "var(--fg)", letterSpacing: "-0.015em", marginBottom: 6 }}>
                Turn an idea into a full blueprint in minutes
              </h2>
              <p style={{ fontSize: 13, color: "var(--muted-fg)", lineHeight: 1.55, maxWidth: 480 }}>
                Describe what you&apos;re building. Nova AI drafts the architecture,
                feature specs, phases, and prompt pack.
              </p>
              <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 10 }}>
                <Link href="/app/dashboard" style={{ color: ACCENT, fontWeight: 600 }}>
                  ← validate an idea first instead
                </Link>
              </p>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <NovaButton onClick={openNewProjectModal} variant="outline" size="lg" icon={Rocket}>
                Create your first project
              </NovaButton>
            </div>
          </div>
        )}

        {/* KPI cards — hidden when there's nothing to count yet (F21). */}
        {projectCount > 0 && (
        <div style={{ display: "grid", gap: 10, marginTop: 18, gridTemplateColumns: "repeat(6, 1fr)" }} className="dash-kpi-grid">
          {quickStats.map((st) => {
            const Icon = st.icon
            return (
              <Link key={st.label} href={st.href} style={{ padding: "12px 14px", backgroundColor: "var(--bg)", border: "1px solid var(--border)", borderRadius: 10, display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }} className="dash-kpi-card">
                <div style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: "var(--muted)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon style={{ width: 14, height: 14, color: IC }} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 18, fontWeight: 700, color: "var(--fg)", lineHeight: 1 }}>{st.value ?? 0}</p>
                  <p style={{ fontSize: 10.5, color: "var(--muted-fg)", marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{st.label}</p>
                </div>
              </Link>
            )
          })}
        </div>
        )}
      </div>

      <div className="app-page-body">

        {/* ═══════════ LIVE EXAMPLE (demo idea + project, every user) ═══════════ */}
        <DemoExampleStrip />

        {/* ═══════════ WELCOME CARD (zero projects) ═══════════ */}
        {/* NOTE: superseded by the F21 hero empty-state above when
            projectCount === 0. Kept rendering disabled so we don't ship
            two giant "welcome" surfaces on the same first visit. */}
        {false && projectCount === 0 && (
          <div style={{
            padding: "32px 28px", borderRadius: 16,
            background: `linear-gradient(135deg, rgba(255,122,0,0.08) 0%, var(--card) 60%)`,
            border: "1px solid var(--accent-emphasis)",
            textAlign: "center", marginBottom: 8,
            position: "relative", overflow: "hidden",
          }}>
            <div style={{ position: "absolute", top: -50, right: -50, width: 200, height: 200, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,122,0,0.15), transparent 70%)", pointerEvents: "none" }} />
            <div style={{ position: "relative" }}>
              <div style={{ width: 56, height: 56, borderRadius: 16, background: "linear-gradient(135deg, #FF7A00, #FF9A35)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", boxShadow: "0 4px 20px rgba(255,122,0,0.3)" }}>
                <Lightbulb style={{ width: 24, height: 24, color: "#fff" }} />
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: "var(--fg)", marginBottom: 8, letterSpacing: "-0.02em" }}>Welcome to PlanMySaaS</h2>
              <p style={{ fontSize: 14, color: "var(--muted-fg)", maxWidth: 440, margin: "0 auto 20px", lineHeight: 1.7 }}>
                Describe your SaaS idea and let AI generate your full blueprint — architecture, features, phases, prompts, and docs. All in minutes.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <NovaButton onClick={openNewProjectModal} variant="outline" size="lg" icon={Plus}>
                  Create Your First Project
                </NovaButton>
              </div>
              <div style={{ display: "flex", gap: 20, justifyContent: "center", marginTop: 24 }}>
                {[
                  { icon: Search, label: "AI Research", desc: "Market & competitor analysis" },
                  { icon: Layers, label: "Architecture", desc: "System design & tech stack" },
                  { icon: Sparkles, label: "AI Prompts", desc: "Copy-paste coding prompts" },
                ].map(f => (
                  <div key={f.label} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: "var(--muted)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <f.icon style={{ width: 15, height: 15, color: "var(--muted-fg)" }} />
                    </div>
                    <p style={{ fontSize: 11, fontWeight: 600, color: "var(--fg)" }}>{f.label}</p>
                    <p style={{ fontSize: 10, color: "var(--muted-fg)" }}>{f.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ═══════════ VELOCITY + STREAK ROW ═══════════ */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }} className="dash-velocity-grid">
          {[
            {
              label: "Projects created",
              thisWeek: velocity.projectsThisWeek,
              lastWeek: velocity.projectsLastWeek,
              delta: projectDelta,
              deltaPct: projectDeltaPct,
              icon: FolderKanban,
            },
            {
              label: "Build events",
              thisWeek: velocity.eventsThisWeek,
              lastWeek: velocity.eventsLastWeek,
              delta: eventDelta,
              deltaPct: eventDeltaPct,
              icon: Activity,
            },
            {
              label: "Active day streak",
              thisWeek: streak,
              lastWeek: null,
              delta: null,
              deltaPct: null,
              icon: Flame,
              highlight: streak >= 3,
            },
          ].map((v) => {
            const Icon = v.icon
            const up = (v.delta ?? 0) >= 0
            return (
              <div key={v.label} style={{
                padding: "16px 18px",
                backgroundColor: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 12,
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <p style={{ fontSize: 10.5, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.1em", display: "flex", alignItems: "center", gap: 6 }}>
                    <Icon style={{ width: 11, height: 11, color: (v as any).highlight ? "#EF4444" : IC }} />
                    {v.label}
                  </p>
                  {v.delta !== null && v.delta !== 0 && (
                    <span style={{
                      display: "inline-flex", alignItems: "center", gap: 3,
                      fontSize: 10.5, fontWeight: 700,
                      color: up ? "var(--success)" : "var(--destructive)",
                    }}>
                      {up ? <TrendingUp style={{ width: 11, height: 11 }} /> : <TrendingDown style={{ width: 11, height: 11 }} />}
                      {up && "+"}
                      {v.deltaPct}%
                    </span>
                  )}
                </div>
                <p style={{ fontSize: 24, fontWeight: 800, color: "var(--fg)", letterSpacing: "-0.02em", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
                  {v.thisWeek}
                </p>
                <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 6 }}>
                  {v.lastWeek !== null
                    ? <>vs {v.lastWeek} last week</>
                    : streak >= 3 ? "Keep it going — one action today" : streak === 0 ? "Start a streak today" : "Nice start — push to 3 days"}
                </p>
              </div>
            )
          })}
        </div>

        {/* ═══════════ SMART SUGGESTIONS ═══════════ */}
        {suggestions.length > 0 && (
          <div>
            <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-fg)", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
              <Lightbulb style={{ width: 12, height: 12 }} />
              Suggested next steps
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {suggestions.map((sg, i) => {
                const Icon = sg.icon
                const toneColor = sg.tone === "warn" ? "#F59E0B" : sg.tone === "success" ? "#10B981" : "var(--fg-tertiary)"
                const toneBg = sg.tone === "warn" ? "rgba(245,158,11,0.08)" : sg.tone === "success" ? "rgba(16,185,129,0.08)" : "var(--muted)"
                const toneBorder = sg.tone === "warn" ? "rgba(245,158,11,0.25)" : sg.tone === "success" ? "rgba(16,185,129,0.25)" : "var(--border)"
                const cardStyle: React.CSSProperties = {
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "12px 16px",
                  backgroundColor: toneBg,
                  border: `1px solid ${toneBorder}`,
                  borderRadius: 10,
                  textDecoration: "none",
                }
                const inner = (
                  <>
                    <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "var(--card)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, border: `1px solid ${toneBorder}` }}>
                      <Icon style={{ width: 14, height: 14, color: toneColor }} />
                    </div>
                    <p style={{ flex: 1, fontSize: 13, fontWeight: 500, color: "var(--fg)", margin: 0, textAlign: "left" }}>{sg.text}</p>
                    <ArrowRight style={{ width: 14, height: 14, color: toneColor, flexShrink: 0 }} />
                  </>
                )
                if (sg.href === "/app/projects/new") {
                  return (
                    <button key={i} type="button" onClick={openNewProjectModal} style={{ ...cardStyle, cursor: "pointer" }}>
                      {inner}
                    </button>
                  )
                }
                return (
                  <Link key={i} href={sg.href} style={cardStyle}>
                    {inner}
                  </Link>
                )
              })}
            </div>
          </div>
        )}

        {/* ═══════════ PIPELINE + HEALTH + BREAKDOWN ═══════════ */}
        {projectCount > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: 12 }} className="dash-analytics-3col">

            {/* Pipeline Progress */}
            <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: "20px 22px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <h3 style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", display: "flex", alignItems: "center", gap: 6 }}>
                  <BarChart3 style={{ width: 14, height: 14, color: IC }} />
                  Pipeline progress
                </h3>
                <span style={{ fontSize: 11, fontWeight: 600, color: IC }}>{avgCompletion}% avg</span>
              </div>
              {pipelineAgg.map((st) => {
                const Icon = st.icon
                const pct = st.total > 0 ? Math.round((st.projectsCompleted / st.total) * 100) : 0
                return (
                  <div key={st.key} style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: "var(--fg)", display: "flex", alignItems: "center", gap: 5 }}>
                        <Icon style={{ width: 11, height: 11, color: IC }} />
                        {st.label}
                      </span>
                      <span style={{ fontSize: 10, color: "var(--muted-fg)" }}>{st.projectsCompleted}/{st.total}</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 3, backgroundColor: "var(--border)", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${pct}%`, borderRadius: 3, backgroundColor: IC, minWidth: pct > 0 ? 4 : 0, transition: "width 0.4s ease" }} />
                    </div>
                  </div>
                )
              })}
              {bottleneck && bottleneck.missing > 0 && (
                <div style={{ marginTop: 12, padding: "10px 12px", background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: 8, display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <AlertTriangle style={{ width: 12, height: 12, color: "#F59E0B", flexShrink: 0, marginTop: 2 }} />
                  <p style={{ fontSize: 11.5, color: "var(--fg-secondary)", lineHeight: 1.5 }}>
                    <strong style={{ color: "var(--fg)", fontWeight: 600 }}>{stageLabel(bottleneck.stage)}</strong> is the bottleneck — {bottleneck.missing} of {bottleneck.total} projects haven&apos;t reached it yet.
                  </p>
                </div>
              )}
            </div>

            {/* Workspace Health */}
            <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: "20px 22px" }}>
              <h3 style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", marginBottom: 16, display: "flex", alignItems: "center", gap: 6 }}>
                <Target style={{ width: 14, height: 14, color: "var(--success)" }} />
                Workspace health
              </h3>
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
                <div style={{ position: "relative", width: 56, height: 56, flexShrink: 0 }}>
                  <svg width="56" height="56" viewBox="0 0 56 56">
                    <circle cx="28" cy="28" r="23" fill="none" stroke="var(--border)" strokeWidth="4" />
                    <circle cx="28" cy="28" r="23" fill="none"
                      stroke={successRate >= 80 ? "var(--success)" : successRate >= 50 ? "var(--warning)" : "var(--destructive)"}
                      strokeWidth="4"
                      strokeDasharray={`${successRate * 1.445} 999`}
                      strokeLinecap="round"
                      transform="rotate(-90 28 28)"
                    />
                  </svg>
                  <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, color: "var(--fg)" }}>{successRate}%</span>
                </div>
                <div>
                  <p style={{ fontSize: 12, fontWeight: 700, color: "var(--fg)" }}>Build success rate</p>
                  <p style={{ fontSize: 10.5, color: "var(--muted-fg)", marginTop: 2 }}>{successEvents} passed &middot; {failEvents} failed</p>
                </div>
              </div>

              {/* Team + extras */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5 }}>
                  <Users style={{ width: 11, height: 11, color: IC }} />
                  <span style={{ color: "var(--muted-fg)", flex: 1 }}>Team members</span>
                  <span style={{ fontWeight: 600, color: "var(--fg)" }}>{team.count}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5 }}>
                  <FileText style={{ width: 11, height: 11, color: IC }} />
                  <span style={{ color: "var(--muted-fg)", flex: 1 }}>Docs last 7d</span>
                  <span style={{ fontWeight: 600, color: "var(--fg)" }}>{docs.last7Days}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5 }}>
                  <AlertCircle style={{ width: 11, height: 11, color: IC }} />
                  <span style={{ color: "var(--muted-fg)", flex: 1 }}>Open feedback/bugs</span>
                  <span style={{ fontWeight: 600, color: "var(--fg)" }}>{feedback.feedbackCount + feedback.bugCount}</span>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ═══════════ PROJECT PIPELINE TABLE ═══════════ */}
        {projectPipelines.length > 0 && (
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-fg)", display: "flex", alignItems: "center", gap: 6 }}>
                <Layers style={{ width: 12, height: 12 }} />
                Project pipeline status
              </h2>
              <Link href="/app/projects" style={{ fontSize: 12, color: ACCENT, textDecoration: "none", display: "flex", alignItems: "center", gap: 4 }}>
                View all <ArrowRight style={{ width: 12, height: 12 }} />
              </Link>
            </div>
            <div className="dash-pipeline-scroll" style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.5fr repeat(6, 1fr) 80px", gap: 0, padding: "10px 16px", borderBottom: "1px solid var(--border)", backgroundColor: "var(--bg)" }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Project</span>
                {PIPELINE_STAGES.map(st => {
                  const Icon = st.icon
                  return <span key={st.key} style={{ fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.05em", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: 3 }}><Icon style={{ width: 9, height: 9, color: IC }} />{st.label.slice(0, 5)}</span>
                })}
                <span style={{ fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.05em", textAlign: "right" }}>Done</span>
              </div>
              {projectPipelines.slice(0, 8).map((p: any, pi: number) => (
                <Link key={p.id} href={`/app/projects/${p.id}/overview`} style={{
                  display: "grid", gridTemplateColumns: "1.5fr repeat(6, 1fr) 80px", gap: 0,
                  padding: "10px 16px", textDecoration: "none",
                  borderBottom: pi < Math.min(projectPipelines.length, 8) - 1 ? "1px solid var(--border)" : "none",
                }} className="dash-table-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <FolderKanban style={{ width: 12, height: 12, color: IC }} />
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                  </div>
                  {PIPELINE_STAGES.map(st => {
                    const val = (p._count as any)?.[st.key] ?? 0
                    const done = val > 0
                    return (
                      <div key={st.key} style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {done ? (
                          <div style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: "rgba(34,197,94,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <CheckCircle2 style={{ width: 12, height: 12, color: "var(--success)" }} />
                          </div>
                        ) : (
                          <div style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: "var(--bg)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <div style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "var(--border)" }} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                    <div style={{ width: 40, height: 6, borderRadius: 3, backgroundColor: "var(--border)", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${p.pct}%`, borderRadius: 3, backgroundColor: p.pct === 100 ? "var(--success)" : IC, minWidth: p.pct > 0 ? 3 : 0 }} />
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, color: p.pct === 100 ? "var(--success)" : "var(--muted-fg)", minWidth: 28, textAlign: "right" }}>{p.pct}%</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* ═══════════ RECENT PROJECTS + ACTIVITY ═══════════ */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }} className="dash-analytics-grid">

          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-fg)" }}>Recent projects</h2>
              <Link href="/app/projects" style={{ fontSize: 12, color: ACCENT, textDecoration: "none", display: "flex", alignItems: "center", gap: 4 }}>View all <ArrowRight style={{ width: 12, height: 12 }} /></Link>
            </div>
            {(recentProjects ?? []).length === 0 ? (
              <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, padding: "40px 24px", textAlign: "center" }}>
                <FolderKanban style={{ width: 20, height: 20, color: "var(--muted-fg)", margin: "0 auto 8px" }} />
                <p style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", marginBottom: 10 }}>No projects yet</p>
                <NovaButton onClick={openNewProjectModal} variant="outline" size="sm" icon={Plus}>
                  Create first project
                </NovaButton>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(recentProjects ?? []).map((p: any) => (
                  <Link key={p.id} href={`/app/projects/${p.id}/overview`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", textDecoration: "none", backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10 }} className="dash-recent-project">
                    <div style={{ width: 34, height: 34, borderRadius: 9, backgroundColor: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <FolderKanban style={{ width: 15, height: 15, color: IC }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</p>
                      <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 1, display: "flex", alignItems: "center", gap: 6 }}>
                        <span>{p.category ?? "SaaS"}</span>
                        <span style={{ color: "var(--border)" }}>·</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Clock style={{ width: 9, height: 9 }} />{timeAgo(p.updatedAt)}</span>
                      </p>
                    </div>
                    {p._count?.researchRuns > 0 && (
                      <span style={{ fontSize: 10, fontWeight: 600, padding: "2px 8px", borderRadius: 99, backgroundColor: "var(--muted)", color: "var(--fg-secondary)" }}>
                        {p._count.researchRuns} runs
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-fg)", marginBottom: 10 }}>Recent activity</h2>
            <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
              {(recentActivity ?? []).length === 0 ? (
                <div style={{ padding: "36px 24px", textAlign: "center" }}>
                  <Activity style={{ width: 20, height: 20, color: "var(--muted-fg)", margin: "0 auto 8px" }} />
                  <p style={{ fontSize: 13, color: "var(--muted-fg)" }}>Activity will appear here</p>
                </div>
              ) : (
                Object.entries(groupedActivity).map(([dateKey, events], gi) => (
                  <div key={dateKey}>
                    <div style={{ padding: "6px 16px", backgroundColor: "var(--bg)", borderBottom: "1px solid var(--border)", borderTop: gi > 0 ? "1px solid var(--border)" : "none" }}>
                      <p style={{ fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.06em" }}>{dateKey}</p>
                    </div>
                    {events.map((ev: any, i: number) => {
                      const { label, icon: Icon, color } = eventLabel(ev.type, ev.status)
                      return (
                        <Link key={ev.id} href={`/app/projects/${ev.project.id}/overview`} style={{
                          display: "flex", alignItems: "center", gap: 12,
                          padding: "10px 16px", textDecoration: "none",
                          borderBottom: i < events.length - 1 ? "1px solid var(--border)" : "none",
                        }}>
                          <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: `${color}12`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <Icon style={{ width: 13, height: 13, color }} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ fontSize: 12, fontWeight: 500, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</p>
                            <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ev.project.name}</p>
                          </div>
                          <p style={{ fontSize: 10, color: "var(--muted-fg)", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <Clock style={{ width: 9, height: 9 }} />{timeAgo(ev.createdAt)}
                          </p>
                        </Link>
                      )
                    })}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ═══════════ CHECKLIST PROGRESS (if any tracked) ═══════════ */}
        {checklist.total > 0 && (
          <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: "18px 22px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <h3 style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", display: "flex", alignItems: "center", gap: 6 }}>
                <ListChecks style={{ width: 14, height: 14, color: IC }} />
                Founder checklist
              </h3>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--fg)" }}>
                {checklist.done} / {checklist.total}
                <span style={{ color: "var(--muted-fg)", fontWeight: 500, fontSize: 11, marginLeft: 6 }}>
                  ({Math.round((checklist.done / checklist.total) * 100)}%)
                </span>
              </span>
            </div>
            <div style={{ height: 8, borderRadius: 4, backgroundColor: "var(--border)", overflow: "hidden" }}>
              <div style={{
                height: "100%",
                width: `${Math.round((checklist.done / checklist.total) * 100)}%`,
                borderRadius: 4,
                background: `linear-gradient(90deg, ${ACCENT}, #EA580C)`,
                transition: "width 0.4s ease",
              }} />
            </div>
            <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 8 }}>
              Open any project to see and tick its founder checklist items.
            </p>
          </div>
        )}

        {/* ═══════════ QUICK ACTIONS ═══════════ */}
        <div>
          <h2 style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted-fg)", marginBottom: 10 }}>Quick actions</h2>
          <div className="app-3col-grid">
            {[
              { label: "New Project", href: "/app/projects/new", icon: Plus, desc: "Start a new product blueprint" },
              // Growth-related quick actions removed 2026-05-29 — module
              // not yet shipped. Re-enable when /app/growth/* lands:
              //   { label: "Write with AI", href: "/app/growth/writer", icon: Sparkles, desc: "Draft posts and copy with AI" },
              //   { label: "Connect Channel", href: "/app/growth/channels", icon: Radio, desc: "Link your social channels" },
              //   { label: "Growth Dashboard", href: "/app/growth", icon: TrendingUp, desc: "Content & social analytics" },
            ].map((a) => {
              const Icon = a.icon
              const cardStyle: React.CSSProperties = { padding: "14px 16px", display: "flex", alignItems: "flex-start", gap: 12, textDecoration: "none", backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10 }
              const inner = (
                <>
                  <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon style={{ width: 14, height: 14, color: IC }} />
                  </div>
                  <div style={{ flex: 1, textAlign: "left" }}>
                    <p style={{ fontSize: 13, fontWeight: 500, color: "var(--fg)", margin: 0 }}>{a.label}</p>
                    <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 2 }}>{a.desc}</p>
                  </div>
                  <ArrowRight style={{ width: 13, height: 13, color: "var(--border)", flexShrink: 0, marginTop: 2 }} />
                </>
              )
              if (a.href === "/app/projects/new") {
                return (
                  <button key={a.label} type="button" onClick={openNewProjectModal} style={{ ...cardStyle, cursor: "pointer", width: "100%" }} className="dash-quick-action">
                    {inner}
                  </button>
                )
              }
              return (
                <Link key={a.label} href={a.href} style={cardStyle} className="dash-quick-action">
                  {inner}
                </Link>
              )
            })}
          </div>
        </div>
      </div>

      {/* ═══════════ STYLES ═══════════ */}
      <style>{`
        .dash-kpi-grid { grid-template-columns: repeat(6, 1fr); }
        .dash-velocity-grid { grid-template-columns: repeat(3, 1fr); }
        .dash-analytics-3col { grid-template-columns: 1.3fr 1fr 1fr; }
        .dash-analytics-grid { grid-template-columns: 1fr 1fr; }
        .dash-credit-grid { grid-template-columns: 1.05fr 1.55fr 1fr; }

        .dash-kpi-card { transition: border-color .15s, transform .15s; }
        .dash-kpi-card:hover { border-color: ${ACCENT}; transform: translateY(-1px); }
        .dash-recent-project { transition: border-color .15s; }
        .dash-recent-project:hover { border-color: ${ACCENT}; }
        .dash-quick-action { transition: border-color .15s; }
        .dash-quick-action:hover { border-color: ${ACCENT}; }
        .dash-table-row { transition: background .1s; }
        .dash-table-row:hover { background: var(--bg) !important; }

        @media (max-width: 1200px) {
          .dash-kpi-grid { grid-template-columns: repeat(3, 1fr); }
          .dash-analytics-3col { grid-template-columns: 1fr 1fr !important; }
        }
        @media (max-width: 1024px) {
          .dash-kpi-grid { grid-template-columns: repeat(3, 1fr) !important; }
          .dash-velocity-grid { grid-template-columns: repeat(2, 1fr) !important; }
          .dash-analytics-3col { grid-template-columns: repeat(2, 1fr) !important; }
          .dash-credit-grid { grid-template-columns: 1fr 1fr !important; }
          .dash-credit-grid > div:last-child { grid-column: 1 / -1; }
        }
        @media (max-width: 900px) {
          .dash-kpi-grid { grid-template-columns: repeat(2, 1fr) !important; }
        }
        @media (max-width: 768px) {
          .dash-hero { padding: 16px 16px 14px !important; }
          .dash-hero-top { flex-direction: column; align-items: stretch !important; gap: 12px !important; }
          .dash-hero-h1 { font-size: 18px !important; line-height: 1.25; }
          .dash-hero-sub { font-size: 12px !important; gap: 6px !important; }
          .dash-hero-actions { width: 100%; }
          .dash-hero-btn { flex: 1; min-width: 0; white-space: nowrap; }
          .dash-kpi-grid { grid-template-columns: repeat(2, 1fr); }
          .dash-velocity-grid { grid-template-columns: 1fr !important; }
          .dash-analytics-3col { grid-template-columns: 1fr !important; }
          .dash-analytics-grid { grid-template-columns: 1fr !important; }
          .dash-credit-grid { grid-template-columns: 1fr !important; }
          /* Pipeline table — keeps its 8-col grid but scrolls horizontally
             on mobile instead of compressing each column to 25px (which
             made the stage indicators invisible). 600px min-width gives
             each column ~75px breathing room with touch-swipe to reach
             the rightmost "Done %" column. */
          .dash-pipeline-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
          .dash-pipeline-scroll > * { min-width: 600px; }
        }
        @media (max-width: 480px) {
          /* Tightest viewport — collapse everything to single column.
             Pre-audit at 320px the 2-col KPI cards were 130px each which
             was OK but cramped. 1-col gives each card the full content
             width so the 13-character labels (e.g. "AI credits used")
             never truncate. */
          .dash-kpi-grid { grid-template-columns: 1fr !important; }
          /* Quick actions / app-3col-grid handled by globals.css update. */
        }
      `}</style>
    </div>
  )
}

