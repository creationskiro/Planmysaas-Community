"use client"

/**
 * BCSHeroCard — always-visible hero on the validation page.
 *
 * Shows Plan Completeness (internally "BCS"): how much of the plan has been
 * built across seven stages, with the per-stage breakdown, top strengths and
 * gaps, and the path to the public rewards. It is NOT a verdict on the idea —
 * that is Idea Strength, shown in its own card below. Featured and the
 * Premium Idea Certificate need both scores (src/lib/bcs/tier.ts).
 *
 * Display only: the parent fetches /api/projects/[id]/bcs, which computes
 * both scores and the tier on the server.
 */

import Link from "next/link"
import {
  Award, Sparkles, ArrowRight, TrendingUp, Loader2,
  CheckCircle2, AlertTriangle, Star, Hash,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import type { BCSResult } from "@/lib/bcs/score"
import type { IdeaStrength } from "@/lib/bcs/idea-strength"
import { TIER_RULES, nextTierGap, type PublicTier } from "@/lib/bcs/tier"

const ACCENT = "#FF7A00"
const GOLD = "#D4AF37"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  card: "var(--card)", border: "var(--border)", bg: "var(--bg)",
  success: "#22C55E", warning: "#EAB308", error: "#EF4444",
}

export interface PlanScoreResponse extends BCSResult {
  ideaStrength: IdeaStrength | null
  tier: PublicTier
}

const COMPONENT_LABELS: Record<keyof BCSResult["breakdown"], { label: string; href: string }> = {
  ideaClarity:         { label: "Idea clarity",         href: "/idea" },
  marketOpportunity:   { label: "Market opportunity",   href: "/analysis" },
  competitionAware:    { label: "Competition awareness", href: "/research" },
  architectureMatured: { label: "Architecture maturity", href: "/architecture" },
  featureDefined:      { label: "Feature definition",   href: "/features" },
  roadmapClear:        { label: "Roadmap clarity",      href: "/phases" },
  buildReady:          { label: "Build readiness",      href: "/checklist" },
}

// Bands describe how complete the plan is — never how good the idea is.
function bandMeta(band: BCSResult["band"]) {
  switch (band) {
    case "gold":   return { color: GOLD,      label: "Complete Plan",    tag: "90+ — nearly every stage is complete" }
    case "green":  return { color: "#22C55E", label: "Strong Plan",      tag: "70-89 — most stages are complete" }
    case "yellow": return { color: "#EAB308", label: "Solid Foundation", tag: "40-69 — several stages are still thin" }
    case "red":    return { color: "#EF4444", label: "Early Stage",      tag: "<40 — most stages not started yet" }
  }
}

const TIER_NAME = { featured: "Featured", premium: "Premium Certificate" } as const
const TIER_REWARD = { featured: "Listing on /featured", premium: "Premium Idea Certificate + top placement" } as const

export default function BCSHeroCard({
  projectId, data, loading,
}: {
  projectId: string
  data: PlanScoreResponse | null | undefined
  loading: boolean
}) {
  if (loading) {
    return (
      <div style={{
        padding: "32px", borderRadius: 16,
        background: C.card, border: `1px solid ${C.border}`,
        display: "flex", alignItems: "center", gap: 12,
        color: C.sub, fontFamily: "'Inter Tight', sans-serif",
      }}>
        <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
        Computing your Plan Completeness…
      </div>
    )
  }

  if (!data) {
    return null  // Fall back silently — page still works
  }

  // A project that has not been through any stage yet scores zero on all seven
  // components. Rendering that as "0 / 100 — fundamentals need work", with
  // AREAS TO STRENGTHEN listing everything and a Publish & share button beside
  // it, reads as a verdict on the idea. It is not a verdict — nothing has been
  // measured yet. Say that instead, and point at the first step.
  const measured = Object.values(data.breakdown).reduce((sum, v) => sum + (v || 0), 0)
  if (measured === 0) {
    return <NotStartedCard projectId={projectId} />
  }

  const meta = bandMeta(data.band)
  const isPremium = data.tier === "premium"
  const ideaScore = data.ideaStrength?.score ?? null

  // Next milestone. Below 70 the nudge is about finishing the plan; from 70
  // up it is the next public tier, and names whichever score is short.
  type Milestone = { title: string; reward: string; color: string; icon: "trend" | "star" | "award"; progress: { current: number; target: number } | null }
  let milestone: Milestone | null = null
  if (data.score < 40) {
    milestone = { title: `${40 - data.score} points to Solid Foundation`, reward: "Yellow band", color: "#EAB308", icon: "trend", progress: { current: data.score, target: 40 } }
  } else if (data.score < 70) {
    milestone = { title: `${70 - data.score} points to Strong Plan`, reward: "Green band", color: "#22C55E", icon: "trend", progress: { current: data.score, target: 70 } }
  } else {
    const gap = nextTierGap(data.score, ideaScore)
    if (gap) {
      const color = gap.tier === "premium" ? GOLD : ACCENT
      const icon = gap.tier === "premium" ? "award" : "star"
      const reward = TIER_REWARD[gap.tier]
      const name = TIER_NAME[gap.tier]
      milestone =
        gap.metric === "plan"
          ? { title: `${gap.target - gap.current} Plan Completeness points to ${name}`, reward, color, icon, progress: { current: gap.current, target: gap.target } }
        : gap.metric === "idea"
          ? { title: `Idea Strength ${gap.current} — ${name} needs ${gap.target}+`, reward, color, icon, progress: { current: gap.current, target: gap.target } }
          : { title: `Run Research and Analysis to get your Idea Strength — ${name} needs ${gap.target}+`, reward, color, icon, progress: null }
    }
  }

  return (
    <div style={{
      borderRadius: 16, overflow: "hidden",
      border: `1px solid ${isPremium ? `${GOLD}66` : C.border}`,
      background: isPremium
        ? "linear-gradient(180deg, #FFFEF7 0%, var(--card) 100%)"
        : C.card,
      boxShadow: isPremium ? `0 10px 30px -12px ${GOLD}33` : "none",
      fontFamily: "'Inter Tight', sans-serif",
    }}>

      {/* Top strip — score + label + premium chip */}
      <div style={{
        padding: "26px 28px",
        display: "grid",
        gridTemplateColumns: "auto 1fr auto",
        gap: 24, alignItems: "center",
        borderBottom: `1px solid ${C.border}`,
        position: "relative",
      }}>
        <div aria-hidden style={{
          position: "absolute", top: 0, right: 0, width: 220, height: "100%",
          background: `radial-gradient(circle at top right, ${meta.color}11, transparent 70%)`,
          pointerEvents: "none",
        }} />

        {/* Big score */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", position: "relative" }}>
          <div style={{
            fontSize: 10, fontWeight: 800, color: meta.color,
            letterSpacing: "0.1em", textTransform: "uppercase",
            marginBottom: 4,
          }}>
            Plan Completeness
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
            <span style={{
              fontSize: 56, fontWeight: 800, lineHeight: 1,
              color: meta.color, letterSpacing: "-0.04em",
            }}>
              {data.score}
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: C.sub }}>/ 100</span>
          </div>
        </div>

        {/* Band label — Premium Idea only when both scores earn it */}
        <div style={{ position: "relative" }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 7,
            padding: "5px 12px", borderRadius: 999,
            background: isPremium ? `linear-gradient(135deg, ${GOLD}, #F4D03F)` : `${meta.color}1A`,
            color: isPremium ? "#1B1B1B" : meta.color,
            fontSize: 11, fontWeight: 800,
            letterSpacing: "0.06em", textTransform: "uppercase",
            boxShadow: isPremium ? `0 4px 12px ${GOLD}55` : "none",
            marginBottom: 8,
          }}>
            {isPremium && <Award size={12} />}
            {isPremium ? "Premium Idea" : meta.label}
          </div>
          <div style={{ fontSize: 13, color: C.sub, lineHeight: 1.5 }}>
            {meta.tag}
          </div>
        </div>

        {/* CTA stack — share / publish. The app's default outline Button, the
            same look as "Generate All", so this card has no solid fill competing
            with the score for attention. */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, position: "relative" }}>
          <Button asChild size="sm" className="gap-1.5">
            <Link href={`/app/projects/${projectId}/settings`}>
              {isPremium ? "Claim Premium" : data.tier === "featured" ? "Apply to Featured" : "Publish & share"}
              <ArrowRight size={12} />
            </Link>
          </Button>
        </div>
      </div>

      {/* Breakdown bars */}
      <div style={{ padding: "22px 28px", borderBottom: `1px solid ${C.border}` }}>
        <div style={{
          fontSize: 11, fontWeight: 800, color: C.sub,
          letterSpacing: "0.08em", textTransform: "uppercase",
          marginBottom: 14,
        }}>
          Score breakdown — 7 components
        </div>
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "10px 24px",
        }}>
          {(Object.entries(data.breakdown) as Array<[keyof BCSResult["breakdown"], number]>).map(([key, val]) => {
            const cfg = COMPONENT_LABELS[key]
            const color = val >= 70 ? "#22C55E" : val >= 40 ? "#EAB308" : "#EF4444"
            const targetHref = `/app/projects/${projectId}${cfg.href}`
            return (
              <Link key={key} href={targetHref} style={{
                textDecoration: "none", color: "inherit", display: "block",
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{cfg.label}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color, fontVariantNumeric: "tabular-nums" }}>{val}/100</span>
                </div>
                <div style={{ height: 6, background: C.border, borderRadius: 99, overflow: "hidden" }}>
                  <div style={{
                    height: "100%",
                    width: `${val}%`,
                    background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                    transition: "width 0.6s cubic-bezier(0.4,0,0.2,1)",
                  }} />
                </div>
              </Link>
            )
          })}
        </div>
        <p style={{ fontSize: 11, color: C.muted, marginTop: 12, lineHeight: 1.5 }}>
          Click any component to jump to that stage. Score recomputes automatically.
        </p>
      </div>

      {/* Strengths + Gaps + next milestone */}
      <div style={{
        display: "grid",
        gridTemplateColumns: milestone ? "1fr 1fr 1fr" : "1fr 1fr",
        gap: 0,
      }} className="bcs-hero-grid">
        {data.strengths.length > 0 && (
          <div style={{ padding: "20px 24px", borderRight: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
              <CheckCircle2 size={13} color={C.success} />
              <span style={{ fontSize: 10.5, fontWeight: 800, color: C.success, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Top strengths
              </span>
            </div>
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
              {data.strengths.map((s) => (
                <li key={s} style={{ fontSize: 12.5, color: C.text, display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 4, height: 4, borderRadius: "50%", background: C.success }} />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}

        {data.gaps.length > 0 && (
          <div style={{ padding: "20px 24px", borderRight: milestone ? `1px solid ${C.border}` : "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
              <AlertTriangle size={13} color={C.warning} />
              <span style={{ fontSize: 10.5, fontWeight: 800, color: C.warning, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Areas to strengthen
              </span>
            </div>
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
              {data.gaps.map((g) => (
                <li key={g} style={{ fontSize: 12.5, color: C.text, display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{ width: 4, height: 4, borderRadius: "50%", background: C.warning }} />
                  {g}
                </li>
              ))}
            </ul>
          </div>
        )}

        {milestone && (
          <div style={{
            padding: "20px 24px",
            background: `linear-gradient(135deg, ${milestone.color}08, transparent)`,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
              {milestone.icon === "award" ? <Award size={13} color={milestone.color} />
                : milestone.icon === "star" ? <Star size={13} color={milestone.color} />
                : <TrendingUp size={13} color={milestone.color} />}
              <span style={{ fontSize: 10.5, fontWeight: 800, color: milestone.color, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Next milestone
              </span>
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: C.text, marginBottom: 4, lineHeight: 1.4 }}>
              {milestone.title}
            </div>
            <div style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.5 }}>
              Reward: <strong style={{ color: milestone.color }}>{milestone.reward}</strong>
            </div>
            {milestone.progress && (
              <div style={{ marginTop: 10 }}>
                <div style={{ height: 4, background: C.border, borderRadius: 99, overflow: "hidden" }}>
                  <div style={{
                    height: "100%",
                    width: `${Math.min(100, (milestone.progress.current / milestone.progress.target) * 100)}%`,
                    background: milestone.color,
                    transition: "width 0.8s cubic-bezier(0.4,0,0.2,1)",
                  }} />
                </div>
                <div style={{ fontSize: 10, color: C.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                  {milestone.progress.current} / {milestone.progress.target}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Empty state when no strengths/gaps — early-stage projects */}
        {data.strengths.length === 0 && data.gaps.length === 0 && !milestone && (
          <div style={{ gridColumn: "1 / -1", padding: "20px 24px", display: "flex", gap: 10, alignItems: "center" }}>
            <Sparkles size={14} color={ACCENT} />
            <span style={{ fontSize: 12.5, color: C.sub }}>
              Complete more stages (idea, research, analysis, architecture, features, phases, build) to see strengths and gaps.
            </span>
          </div>
        )}
      </div>

      {/* Tier path — always shown so the rule is never a surprise */}
      <div style={{
        padding: "16px 24px", background: C.bg,
        display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap",
        fontSize: 12, color: C.sub,
      }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Hash size={12} color={ACCENT} />
          <strong style={{ color: C.text }}>How rewards unlock:</strong>
        </span>
        <span>
          <Link href="/featured" style={{ color: ACCENT, textDecoration: "none", fontWeight: 600 }}>
            /featured directory
          </Link>{" "}
          needs Plan <span style={{ color: ACCENT, fontWeight: 700 }}>{TIER_RULES.featured.plan}+</span>{" "}
          and Idea Strength <span style={{ color: ACCENT, fontWeight: 700 }}>{TIER_RULES.featured.idea}+</span>
        </span>
        <span style={{ color: C.muted }}>·</span>
        <span>
          <strong style={{ color: GOLD }}>Premium Idea Certificate</strong>{" "}
          needs Plan <span style={{ color: GOLD, fontWeight: 700 }}>{TIER_RULES.premium.plan}+</span>{" "}
          and Idea Strength <span style={{ color: GOLD, fontWeight: 700 }}>{TIER_RULES.premium.idea}+</span>
        </span>
      </div>

      <style>{`
        @media (max-width: 880px) {
          .bcs-hero-grid { grid-template-columns: 1fr !important; }
          .bcs-hero-grid > div { border-right: none !important; border-bottom: 1px solid var(--border) !important; }
          .bcs-hero-grid > div:last-child { border-bottom: none !important; }
        }
      `}</style>
    </div>
  )
}


// ── Nothing measured yet ────────────────────────────────────────────────────
//
// Shown instead of the score card on a project whose stages have not run. The
// three stages are listed in the order they feed each other, because the score
// is computed from them: an idea with no problem statement scores zero on idea
// clarity no matter how good it is.
function NotStartedCard({ projectId }: { projectId: string }) {
  const steps = [
    { href: "idea",     label: "Write the idea",  hint: "Problem, audience, business model — everything downstream reads this." },
    { href: "research", label: "Run Research",    hint: "Competitors, insights and market signals." },
    { href: "analysis", label: "Run Analysis",    hint: "Market size, pricing, SWOT and risk." },
  ]
  return (
    <div style={{
      borderRadius: 16, border: `1px solid ${C.border}`, background: C.card,
      padding: "26px 28px", fontFamily: "'Inter Tight', sans-serif",
    }}>
      <p style={{
        margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.1em",
        textTransform: "uppercase", color: C.sub,
      }}>
        Plan Completeness
      </p>
      <h2 style={{ margin: "8px 0 6px", fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>
        Nothing scored yet
      </h2>
      <p style={{ margin: "0 0 20px", fontSize: 13.5, color: C.sub, lineHeight: 1.6, maxWidth: 560 }}>
        The score is computed from the stages below, not from the idea on its own.
        Run them in order and it fills in as you go — this is not a verdict on your idea.
      </p>

      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
        {steps.map((s, i) => (
          <li key={s.href}>
            <Link
              href={`/app/projects/${projectId}/${s.href}`}
              style={{
                display: "flex", alignItems: "flex-start", gap: 12,
                padding: "12px 14px", borderRadius: 10, textDecoration: "none",
                border: `1px solid ${C.border}`, background: C.bg,
              }}
            >
              <span style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
                background: `${ACCENT}1A`, color: ACCENT, fontSize: 11.5, fontWeight: 800,
              }}>{i + 1}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: C.text }}>{s.label}</span>
                <span style={{ display: "block", fontSize: 12, color: C.sub, lineHeight: 1.5, marginTop: 2 }}>{s.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
