import { jsonLdString } from "@/lib/seo/json-ld"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Link from "next/link"
import Script from "next/script"
import { db } from "@/lib/db"
import { headers } from "next/headers"
import { bandColor, bandLabel } from "@/lib/bcs/score"
import { loadIdeaStrength } from "@/lib/bcs/load-idea-strength"
import { publicTier } from "@/lib/bcs/tier"
import { APP_URL } from "@/lib/edition"

const BASE = APP_URL

interface PublicPlanData {
  slug: string
  displayName: string
  publishedAt: string | null
  allowGoogleIndex: boolean
  shareMode: "full" | "score-only"
  isPremium: boolean
  isFeatured: boolean
  firstPremiumAt: string | null
  /** Idea Strength 0-100, null until the idea has a verdict. */
  ideaStrength: number | null
  bcs: {
    score: number | null
    breakdown: Record<string, number> | null
    strengths: string[]
    gaps: string[]
    computedAt: string | null
  }
  idea: { summary: string | null; problem: string | null; targetAudience: string | null; businessModel: string | null } | null
  analysis: { pmfScore?: number; tamSamSom?: { tam?: number; sam?: number; som?: number }; competitors?: number; gtmDefined?: boolean } | null
  architecture: { hasPlan: boolean } | null
  features: { count: number } | null
  phases: { list: { number: number; name: string; weeks: number | null }[] } | null
  buildPlaybook: { hasPlan: boolean } | null
  founder: { name: string | null; bio: string | null; image: string | null } | null
  investor: {
    enabled: boolean
    pitch: { problem: string | null; solution: string | null; marketSize: { tam?: number; sam?: number; som?: number } | null; businessModel: string | null; gtm: boolean }
    ask: { amount: string | null; useOfFunds: string | null } | null
    traction: string | null
    team: string | null
  } | null
}

async function fetchPlan(slug: string): Promise<PublicPlanData | null> {
  // SSR-safe DB read — go direct to DB instead of fetch loop
  const project = await db.project.findUnique({
    where: { publicSlug: slug },
    select: {
      id: true,
      name: true,
      publicCodename: true,
      isPublic: true,
      publishedAt: true,
      shareMode: true,
      optInToFeatured: true,
      featuredAt: true,
      firstPremiumAt: true,
      hideFounderName: true,
      hiddenStages: true,
      allowGoogleIndex: true,
      bcsScore: true,
      bcsBreakdown: true,
      bcsStrengths: true,
      bcsGaps: true,
      bcsComputedAt: true,
      investorModeOn: true,
      investorAskAmount: true,
      investorUseOfFunds: true,
      investorTraction: true,
      founderBio: true,
      showAsk: true,
      showTeam: true,
      showTraction: true,
      idea: { select: { oneLineSummary: true, problemStatement: true, targetAudience: true, businessModel: true } },
      analysisRuns: { orderBy: { createdAt: "desc" }, take: 1, select: { providerId: true } },
      phasePlanVersions: { orderBy: { createdAt: "desc" }, take: 1, select: { phases: { select: { phaseNumber: true, name: true, estimatedWeeks: true } } } },
      featureSpecVersions: { orderBy: { createdAt: "desc" }, take: 1, select: { _count: { select: { specs: true } } } },
      // Audit fix #9.1: pull workspace.deletedAt so we can hide PII for
      // soft-deleted workspaces (30-day grace before cron purge). Was
      // previously crawlable for the entire grace window — founder name,
      // bio, avatar, investorAskAmount, investorTraction all leaked.
      workspace: { select: { deletedAt: true, owner: { select: { name: true, avatarUrl: true } } } },
    },
  })

  // Audit fix #9.1: also gate on workspace.deletedAt — a soft-deleted
  // workspace's published plans must 404 immediately, not stay crawlable
  // for 30 days while waiting on the cron purge.
  if (!project || !project.isPublic || project.workspace?.deletedAt) return null

  let analysis: PublicPlanData["analysis"] = null
  try {
    const raw = project.analysisRuns[0]?.providerId
    if (raw) {
      const parsed = JSON.parse(raw)
      analysis = {
        pmfScore:    typeof parsed.pmfScore === "number" ? parsed.pmfScore : undefined,
        tamSamSom:   parsed.tamSamSom,
        competitors: Array.isArray(parsed.competitors) ? parsed.competitors.length : undefined,
        gtmDefined:  !!parsed.gtmStrategy,
      }
    }
  } catch { /* ignore */ }

  // Premium and Featured need Idea Strength as well as Plan Completeness.
  const ideaStrength = (await loadIdeaStrength(project.id))?.score ?? null
  const tier = publicTier(project.bcsScore, ideaStrength)

  const hidden = new Set(Array.isArray(project.hiddenStages) ? (project.hiddenStages as string[]) : [])
  const founderName = project.hideFounderName ? null : project.workspace?.owner?.name ?? null
  const displayName = project.publicCodename || project.name

  return {
    slug,
    displayName,
    publishedAt: project.publishedAt?.toISOString() ?? null,
    allowGoogleIndex: project.allowGoogleIndex,
    shareMode: project.shareMode === "score-only" ? "score-only" : "full",
    isPremium: tier === "premium",
    isFeatured: !!project.featuredAt && project.optInToFeatured && tier !== null,
    firstPremiumAt: project.firstPremiumAt?.toISOString() ?? null,
    ideaStrength,
    bcs: {
      score:     project.bcsScore,
      breakdown: project.bcsBreakdown as Record<string, number> | null,
      strengths: Array.isArray(project.bcsStrengths) ? (project.bcsStrengths as string[]) : [],
      gaps:      Array.isArray(project.bcsGaps) ? (project.bcsGaps as string[]) : [],
      computedAt: project.bcsComputedAt?.toISOString() ?? null,
    },
    idea: hidden.has("idea") ? null : project.idea ? {
      summary:        project.idea.oneLineSummary,
      problem:        project.idea.problemStatement,
      targetAudience: project.idea.targetAudience,
      businessModel:  project.idea.businessModel,
    } : null,
    analysis: hidden.has("analysis") ? null : analysis,
    architecture: hidden.has("architecture") ? null : { hasPlan: true },
    features: hidden.has("features") ? null : { count: project.featureSpecVersions[0]?._count?.specs ?? 0 },
    phases: hidden.has("phases") ? null : {
      list: project.phasePlanVersions[0]?.phases?.map((p) => ({
        number: p.phaseNumber,
        name: p.name,
        weeks: p.estimatedWeeks ?? null,
      })) ?? [],
    },
    buildPlaybook: hidden.has("build-playbook") ? null : { hasPlan: true },
    founder: founderName ? {
      name: founderName,
      bio:  project.founderBio || null,
      image: project.workspace?.owner?.avatarUrl || null,
    } : project.founderBio ? { name: null, bio: project.founderBio, image: null } : null,
    investor: project.investorModeOn ? {
      enabled: true,
      pitch: {
        problem:        project.idea?.problemStatement ?? null,
        solution:       project.idea?.oneLineSummary ?? null,
        marketSize:     analysis?.tamSamSom ?? null,
        businessModel:  project.idea?.businessModel ?? null,
        gtm:            !!analysis?.gtmDefined,
      },
      ask: project.showAsk ? {
        amount:     project.investorAskAmount ?? null,
        useOfFunds: project.investorUseOfFunds ?? null,
      } : null,
      traction: project.showTraction ? project.investorTraction : null,
      team:     project.showTeam ? founderName : null,
    } : null,
  }
}

function bandFromScore(s: number | null): "red" | "yellow" | "green" | "gold" | null {
  if (s === null) return null
  if (s >= 90) return "gold"
  if (s >= 70) return "green"
  if (s >= 40) return "yellow"
  return "red"
}

// ── Metadata + JSON-LD ─────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const plan = await fetchPlan(slug)

  if (!plan) {
    return { title: "Plan not found", robots: { index: false, follow: false } }
  }

  const score = plan.bcs.score ?? 0
  const title = `${plan.displayName} — ${score}/100 Plan Completeness${plan.isPremium ? " · Premium Idea" : ""}`
  const scores = `Plan Completeness ${score}/100${plan.ideaStrength !== null ? `, Idea Strength ${plan.ideaStrength}/100` : ""}`
  const desc  = plan.idea?.summary
    ? `${plan.idea.summary}. ${scores}.`
    : `${scores}. SaaS plan built on PlanMySaaS.`

  return {
    title,
    description: desc.slice(0, 160),
    alternates: { canonical: `${BASE}/plan/${slug}` },
    robots: plan.allowGoogleIndex
      ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } }
      : { index: false, follow: false },
    openGraph: {
      type: "article",
      url: `${BASE}/plan/${slug}`,
      siteName: "PlanMySaaS",
      title,
      description: desc.slice(0, 200),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: desc.slice(0, 200),
    },
  }
}

// ── Page render ────────────────────────────────────────────────────────────

export default async function PublicPlanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const plan = await fetchPlan(slug)
  if (!plan) notFound()

  // Audit view (fire-and-forget — won't block render)
  try {
    const h = await headers()
    const ua = h.get("user-agent")?.slice(0, 200) ?? null
    const ref = h.get("referer")?.slice(0, 300) ?? null
    const ipRaw = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").pop()?.trim() ?? null
    const ipHash = ipRaw && ipRaw !== "unknown"
      ? require("crypto").createHash("sha256").update(ipRaw).digest("hex").slice(0, 32)
      : null
    db.project.findUnique({ where: { publicSlug: slug }, select: { id: true } })
      .then((p) => p && db.projectShareEvent.create({
        data: { projectId: p.id, action: "view", ipHash, userAgent: ua, referrer: ref },
      }))
      .catch(() => {})
  } catch { /* ignore */ }

  const score    = plan.bcs.score ?? 0
  const band     = bandFromScore(plan.bcs.score) ?? "red"
  const color    = bandColor(band)
  const label    = bandLabel(band)
  const isPremium = plan.isPremium

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: plan.displayName,
    url: `${BASE}/plan/${slug}`,
    datePublished: plan.publishedAt,
    dateModified:  plan.bcs.computedAt,
    creator: plan.founder?.name ? { "@type": "Person", name: plan.founder.name } : { "@type": "Organization", name: "PlanMySaaS" },
    publisher: { "@type": "Organization", name: "PlanMySaaS", url: BASE },
    description: plan.idea?.summary ?? `${plan.displayName} — Plan Completeness ${score}/100`,
  }

  return (
    <main style={{ background: "var(--bg)", color: "var(--fg)", minHeight: "100vh" }}>
      <Script id="plan-jsonld" type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />

      {/* Top brand strip */}
      <header style={{ padding: "16px 24px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: 10, textDecoration: "none", color: "var(--fg)" }}>
          <span style={{
            width: 28, height: 28, borderRadius: 8, background: "#1F1F1F",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
          }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <rect x="3" y="3" width="7" height="10" rx="1" fill="#FF7A00"/>
              <rect x="3" y="3" width="9" height="5" rx="1" fill="#FF7A00"/>
              <circle cx="10" cy="5.5" r="2.5" fill="#FF9A35"/>
            </svg>
          </span>
          <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: "-0.02em", fontFamily: "'Inter Tight', sans-serif" }}>
            PlanMy<span style={{ color: "#FF7A00" }}>SaaS</span>
          </span>
        </Link>
        <Link href="/" style={{
          fontSize: 13, fontWeight: 600, color: "#FF7A00",
          textDecoration: "none", fontFamily: "'Inter Tight', sans-serif",
          padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(255,122,0,0.3)",
        }}>
          Build your own blueprint →
        </Link>
      </header>

      {/* Hero — score takes center stage */}
      <section style={{
        padding: "80px 24px 60px", textAlign: "center",
        background: `radial-gradient(800px 400px at 50% 0%, ${color}11, transparent 70%)`,
      }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          {isPremium && (
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 8,
              padding: "6px 16px", borderRadius: 999,
              background: `linear-gradient(135deg, ${color}, #F4D03F)`,
              color: "#1B1B1B", fontSize: 12, fontWeight: 800,
              letterSpacing: "0.08em", textTransform: "uppercase",
              marginBottom: 22, boxShadow: `0 8px 24px ${color}40`,
              fontFamily: "'Inter Tight', sans-serif",
            }}>
              Premium Idea
            </div>
          )}

          <h1 style={{
            fontSize: "clamp(28px, 4.5vw, 48px)", fontWeight: 700,
            lineHeight: 1.05, letterSpacing: "-0.035em",
            margin: "0 0 14px", fontFamily: "'Inter Tight', sans-serif",
            color: "var(--fg)",
          }}>
            {plan.displayName}
          </h1>
          {plan.idea?.summary && (
            <p style={{
              fontSize: 17, color: "var(--muted-fg)", lineHeight: 1.55,
              margin: "0 auto 38px", maxWidth: 620,
              fontFamily: "'Inter Tight', sans-serif",
            }}>
              {plan.idea.summary}
            </p>
          )}

          {/* The Score — the part that gets screenshotted */}
          <div style={{
            display: "inline-flex", flexDirection: "column", alignItems: "center",
            padding: "32px 56px", borderRadius: 24,
            border: `2px solid ${color}55`,
            background: `linear-gradient(180deg, ${color}0F, transparent)`,
            position: "relative",
          }}>
            <div style={{
              fontSize: 12, fontWeight: 700, color: color,
              letterSpacing: "0.1em", textTransform: "uppercase",
              marginBottom: 8, fontFamily: "'Inter Tight', sans-serif",
            }}>
              Plan Completeness
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, fontFamily: "'Inter Tight', sans-serif" }}>
              <span style={{
                fontSize: 100, fontWeight: 800, lineHeight: 0.95,
                color: color, letterSpacing: "-0.04em",
              }}>
                {score}
              </span>
              <span style={{ fontSize: 30, fontWeight: 700, color: "var(--muted-fg)" }}>/ 100</span>
            </div>
            <div style={{
              marginTop: 12,
              fontSize: 14, fontWeight: 700, color: color,
              fontFamily: "'Inter Tight', sans-serif",
            }}>
              {label}
            </div>
            {plan.ideaStrength !== null && (
              <div style={{
                marginTop: 6, fontSize: 13, fontWeight: 600, color: "var(--muted-fg)",
                fontFamily: "'Inter Tight', sans-serif",
              }}>
                Idea Strength {plan.ideaStrength}/100
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ──────────── Score-only mode ends here. Full mode continues. ──────────── */}
      {plan.shareMode === "full" && (<>

      {/* Strengths + Gaps */}
      {(plan.bcs.strengths.length > 0 || plan.bcs.gaps.length > 0) && (
        <section style={{ padding: "20px 24px 60px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ maxWidth: 920, margin: "0 auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }} className="plan-strengths-grid">
            {plan.bcs.strengths.length > 0 && (
              <div style={{ padding: "20px 22px", borderRadius: 14, border: "1px solid var(--border)", background: "var(--card)" }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#22C55E", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 12, fontFamily: "'Inter Tight', sans-serif" }}>
                  ✓ Top strengths
                </div>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                  {plan.bcs.strengths.map((s) => (
                    <li key={s} style={{ fontSize: 14, color: "var(--fg)", fontFamily: "'Inter Tight', sans-serif", display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#22C55E" }} />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {plan.bcs.gaps.length > 0 && (
              <div style={{ padding: "20px 22px", borderRadius: 14, border: "1px solid var(--border)", background: "var(--card)" }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#EAB308", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 12, fontFamily: "'Inter Tight', sans-serif" }}>
                  ⚠ Areas to strengthen
                </div>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                  {plan.bcs.gaps.map((g) => (
                    <li key={g} style={{ fontSize: 14, color: "var(--fg)", fontFamily: "'Inter Tight', sans-serif", display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#EAB308" }} />
                      {g}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Idea + audience + business model */}
      {plan.idea && (
        <section style={{ padding: "60px 24px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ maxWidth: 760, margin: "0 auto" }}>
            <h2 style={{ fontSize: 13, fontWeight: 800, color: "var(--muted-fg)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 26, fontFamily: "'Inter Tight', sans-serif" }}>
              The plan
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 22 }}>
              {plan.idea.problem && <PlanField label="Problem" value={plan.idea.problem} />}
              {plan.idea.targetAudience && <PlanField label="Target audience" value={plan.idea.targetAudience} />}
              {plan.idea.businessModel && <PlanField label="Business model" value={plan.idea.businessModel} />}
            </div>
          </div>
        </section>
      )}

      {/* Market signals */}
      {plan.analysis && (plan.analysis.tamSamSom || plan.analysis.pmfScore !== undefined) && (
        <section style={{ padding: "60px 24px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ maxWidth: 760, margin: "0 auto" }}>
            <h2 style={{ fontSize: 13, fontWeight: 800, color: "var(--muted-fg)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 26, fontFamily: "'Inter Tight', sans-serif" }}>
              Market signals
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
              {typeof plan.analysis.pmfScore === "number" && <Stat label="PMF Score" value={`${plan.analysis.pmfScore}/100`} accent="#FF7A00" />}
              {plan.analysis.tamSamSom?.tam && <Stat label="TAM" value={fmtMoney(plan.analysis.tamSamSom.tam)} />}
              {plan.analysis.tamSamSom?.sam && <Stat label="SAM" value={fmtMoney(plan.analysis.tamSamSom.sam)} />}
              {plan.analysis.tamSamSom?.som && <Stat label="SOM" value={fmtMoney(plan.analysis.tamSamSom.som)} />}
              {typeof plan.analysis.competitors === "number" && <Stat label="Competitors mapped" value={String(plan.analysis.competitors)} />}
              {plan.analysis.gtmDefined && <Stat label="GTM strategy" value="Defined" accent="#22C55E" />}
            </div>
          </div>
        </section>
      )}

      {/* Phases */}
      {plan.phases && plan.phases.list.length > 0 && (
        <section style={{ padding: "60px 24px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ maxWidth: 760, margin: "0 auto" }}>
            <h2 style={{ fontSize: 13, fontWeight: 800, color: "var(--muted-fg)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 26, fontFamily: "'Inter Tight', sans-serif" }}>
              Roadmap
            </h2>
            <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
              {plan.phases.list.map((p) => (
                <li key={p.number} style={{
                  display: "flex", alignItems: "center", gap: 14,
                  padding: "12px 16px", borderRadius: 10,
                  border: "1px solid var(--border)", background: "var(--card)",
                }}>
                  <span style={{
                    width: 28, height: 28, borderRadius: 8,
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    background: "#FF7A0014", color: "#FF7A00",
                    fontSize: 12, fontWeight: 800, fontFamily: "monospace",
                  }}>
                    {String(p.number).padStart(2, "0")}
                  </span>
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: "var(--fg)", fontFamily: "'Inter Tight', sans-serif" }}>
                    {p.name}
                  </span>
                  {p.weeks && (
                    <span style={{ fontSize: 12, color: "var(--muted-fg)", fontFamily: "'Inter Tight', sans-serif" }}>
                      ~{p.weeks} weeks
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* Investor section (opt-in) */}
      {plan.investor?.enabled && (
        <section style={{ padding: "60px 24px", borderBottom: "1px solid var(--border)", background: "var(--card)" }}>
          <div style={{ maxWidth: 760, margin: "0 auto" }}>
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 8,
              padding: "5px 13px", borderRadius: 999,
              border: "1px solid #FF7A0055", background: "#FF7A000E",
              fontSize: 11, fontWeight: 800, color: "#FF7A00",
              letterSpacing: "0.08em", textTransform: "uppercase",
              marginBottom: 18, fontFamily: "'Inter Tight', sans-serif",
            }}>
              💼 Open to investment
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: "var(--fg)", margin: "0 0 22px", letterSpacing: "-0.02em", fontFamily: "'Inter Tight', sans-serif" }}>
              Investor pitch
            </h2>

            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 18 }}>
              {plan.investor.pitch.problem && <PlanField label="Problem" value={plan.investor.pitch.problem} />}
              {plan.investor.pitch.solution && <PlanField label="Solution" value={plan.investor.pitch.solution} />}
              {plan.investor.pitch.businessModel && <PlanField label="Business model" value={plan.investor.pitch.businessModel} />}
              {plan.investor.pitch.marketSize && (
                <PlanField label="Market size" value={[
                  plan.investor.pitch.marketSize.tam ? `TAM ${fmtMoney(plan.investor.pitch.marketSize.tam)}` : null,
                  plan.investor.pitch.marketSize.sam ? `SAM ${fmtMoney(plan.investor.pitch.marketSize.sam)}` : null,
                  plan.investor.pitch.marketSize.som ? `SOM ${fmtMoney(plan.investor.pitch.marketSize.som)}` : null,
                ].filter(Boolean).join(" · ")} />
              )}
              {plan.investor.ask && (plan.investor.ask.amount || plan.investor.ask.useOfFunds) && (
                <div style={{ padding: "16px 18px", borderRadius: 12, border: "1px solid #FF7A0033", background: "#FF7A0008" }}>
                  {plan.investor.ask.amount && (
                    <div style={{ marginBottom: 8 }}>
                      <span style={{ fontSize: 11, fontWeight: 800, color: "#FF7A00", letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: "'Inter Tight', sans-serif" }}>
                        Asking
                      </span>
                      <div style={{ fontSize: 22, fontWeight: 700, color: "var(--fg)", marginTop: 4, fontFamily: "'Inter Tight', sans-serif" }}>
                        {plan.investor.ask.amount}
                      </div>
                    </div>
                  )}
                  {plan.investor.ask.useOfFunds && (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 800, color: "var(--muted-fg)", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 6, fontFamily: "'Inter Tight', sans-serif" }}>
                        Use of funds
                      </div>
                      <p style={{ fontSize: 14, color: "var(--fg)", lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap" }}>
                        {plan.investor.ask.useOfFunds}
                      </p>
                    </div>
                  )}
                </div>
              )}
              {plan.investor.traction && <PlanField label="Traction" value={plan.investor.traction} />}
              {plan.investor.team && <PlanField label="Team" value={plan.investor.team} />}
            </div>

          </div>
        </section>
      )}

      {/* Founder card */}
      {plan.founder && (
        <section style={{ padding: "60px 24px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ maxWidth: 760, margin: "0 auto", display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
            {plan.founder.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={plan.founder.image} alt={plan.founder.name ?? "Founder"} width={64} height={64} style={{ borderRadius: 999, border: "1px solid var(--border)" }} />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              {plan.founder.name && (
                <div style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", marginBottom: 4, fontFamily: "'Inter Tight', sans-serif" }}>
                  {plan.founder.name}
                </div>
              )}
              {plan.founder.bio && (
                <p style={{ fontSize: 13.5, color: "var(--muted-fg)", margin: 0, lineHeight: 1.55, fontFamily: "'Inter Tight', sans-serif" }}>
                  {plan.founder.bio}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      </>)}
      {/* ──────────── End full mode block ──────────── */}

      {/* Footer CTA — every visitor is a potential signup */}
      <footer style={{ padding: "70px 24px", textAlign: "center" }}>
        <h3 style={{ fontSize: "clamp(22px, 3vw, 32px)", fontWeight: 700, margin: "0 0 14px", letterSpacing: "-0.025em", fontFamily: "'Inter Tight', sans-serif" }}>
          Got an idea? Score your own plan.
        </h3>
        <p style={{ fontSize: 14.5, color: "var(--muted-fg)", margin: "0 auto 24px", maxWidth: 540, fontFamily: "'Inter Tight', sans-serif" }}>
          PlanMySaaS turns your one-line idea into an 8-stage blueprint with a scored, shareable plan in minutes.
        </p>
        <div style={{ display: "inline-flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <Link href="/signup" style={{ display: "inline-flex", alignItems: "center", padding: "12px 22px", borderRadius: 12, background: "#FF7A00", color: "#fff", fontSize: 14, fontWeight: 700, textDecoration: "none", boxShadow: "0 10px 32px #FF7A0033", fontFamily: "'Inter Tight', sans-serif" }}>
            Plan your SaaS — free
          </Link>
          <Link href="/skill" style={{ display: "inline-flex", alignItems: "center", padding: "12px 22px", borderRadius: 12, background: "transparent", color: "var(--fg)", border: "1px solid var(--border)", fontSize: 14, fontWeight: 600, textDecoration: "none", fontFamily: "'Inter Tight', sans-serif" }}>
            Or use the Claude Skill
          </Link>
        </div>
      </footer>

      <style>{`
        @media (max-width: 760px) {
          .plan-strengths-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </main>
  )
}

// ── Subcomponents ───────────────────────────────────────────────────────────

function PlanField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 800, color: "var(--muted-fg)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6, fontFamily: "'Inter Tight', sans-serif" }}>
        {label}
      </div>
      <p style={{ fontSize: 15, color: "var(--fg)", lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap", fontFamily: "'Inter Tight', sans-serif" }}>
        {value}
      </p>
    </div>
  )
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div style={{ padding: "14px 16px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--card)" }}>
      <div style={{ fontSize: 10.5, fontWeight: 800, color: "var(--muted-fg)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6, fontFamily: "'Inter Tight', sans-serif" }}>
        {label}
      </div>
      <div style={{ fontSize: 18, fontWeight: 700, color: accent ?? "var(--fg)", fontFamily: "'Inter Tight', sans-serif" }}>
        {value}
      </div>
    </div>
  )
}

function fmtMoney(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000)     return `$${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)         return `$${(n / 1_000).toFixed(0)}K`
  return `$${n}`
}
