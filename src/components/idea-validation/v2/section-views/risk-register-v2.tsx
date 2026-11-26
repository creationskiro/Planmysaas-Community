"use client"

import { motion } from "motion/react"
import { AlertTriangle, ShieldAlert, Sparkles, Target } from "lucide-react"
import type { RiskRegisterContent } from "@/lib/idea-validation/sections/risk-register"
import { renderMd } from "../md"
import { SvgScatter } from "./_svg-scatter"

/**
 * Risk Register — premium magazine view.
 *
 * Visual hierarchy:
 *  1. Composite-risk strip (tone-coded: manageable/elevated/high/
 *     founder-defining) + the founder takeaway.
 *  2. Top-3 risks callout (red-tinted, named).
 *  3. Probability × Impact scatter chart — each risk plotted by
 *     probability (X, 0-100) and impact (Y, 0-100). Severity drives
 *     bubble colour. Founder sees the danger zone (top-right) at a
 *     glance.
 *  4. Risk cards: severity-bordered, with category, description,
 *     mitigation (blue) + contingency (amber) split, and source-
 *     sections breadcrumb.
 */

interface Props { content: unknown }

const COMPOSITE: Record<string, { text: string; tone: string }> = {
  manageable:        { text: "Manageable",         tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  elevated:          { text: "Elevated",           tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  high:              { text: "High",               tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700" },
  "founder-defining":{ text: "Founder-defining",   tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

const SEVERITY: Record<string, { color: string; chip: string; border: string }> = {
  low:      { color: "#64748b", chip: "text-slate-600 bg-slate-500/[0.08] border-slate-500/30",   border: "border-slate-500/30" },
  medium:   { color: "#f59e0b", chip: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30",   border: "border-amber-500/30" },
  high:     { color: "#ea580c", chip: "text-orange-600 bg-orange-500/[0.08] border-orange-500/30", border: "border-orange-500/30" },
  critical: { color: "#dc2626", chip: "text-red-600 bg-red-500/[0.08] border-red-500/30",         border: "border-red-500/30" },
}

export function RiskRegisterV2({ content }: Props) {
  const c = content as RiskRegisterContent | null
  if (!c) return null

  const comp = COMPOSITE[c.composite] ?? COMPOSITE.elevated

  const scatterData = c.risks.map((r) => ({
    title: r.title,
    severity: r.severity,
    color: (SEVERITY[r.severity] ?? SEVERITY.medium).color,
    x: r.probability,
    y: r.impact,
    z: r.probability + r.impact,
  }))

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Composite */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${comp.tone}`}
      >
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
              Composite risk · {comp.text}
            </div>
            <p className="mt-0.5 text-[13.5px] leading-relaxed">
              {renderMd(c.takeaway)}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · Top 3 */}
      {c.topThree.length > 0 && (
        <div className="rounded-md border border-red-500/30 bg-red-500/[0.04] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
            <Target className="h-3 w-3" />
            Top {c.topThree.length} · fix these first
          </div>
          <ul className="space-y-1">
            {c.topThree.map((t, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[13px] leading-relaxed text-red-900/85">
                <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-red-500/35 bg-background/40 text-[9px] font-bold tabular-nums text-red-700">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 3 · Probability × Impact */}
      {scatterData.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border/60 bg-background/40 p-3">
          <div className="mb-1 px-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Probability × Impact · danger = top-right
          </div>
          <SvgScatter
            points={scatterData.map((d) => ({
              x: d.x, y: d.y, color: d.color,
              r: 5 + (Math.min(200, d.z) / 200) * 4,
              label: `${d.title} · Prob ${d.x}% · Impact ${d.y}% · ${d.severity}`,
            }))}
            xDomain={[0, 100]}
            yDomain={[0, 100]}
            xTicks={[0, 25, 50, 75, 100].map((v) => ({ value: v, label: String(v) }))}
            yTicks={[0, 25, 50, 75, 100].map((v) => ({ value: v, label: String(v) }))}
            xLabel="Probability →"
            yLabel="Impact ↑"
            quadrants={["transparent", "rgba(239,68,68,0.07)", "transparent", "transparent"]}
            height={220}
          />
        </div>
      )}

      {/* 4 · Risk cards (top 6 by severity desc) */}
      {c.risks.length > 0 && (
        <div>
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Detailed risks
          </div>
          <div className="space-y-2.5">
            {[...c.risks]
              .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))
              .slice(0, 6)
              .map((r, i) => {
                const sv = SEVERITY[r.severity] ?? SEVERITY.medium
                return (
                  <motion.div
                    key={r.title + i}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.05 }}
                    className={`rounded-lg border-l-2 border-y border-r border-border/70 bg-card/60 p-4 ${sv.border}`}
                    style={{ borderLeftColor: sv.color }}
                  >
                    <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                      <h4 className="text-[13px] font-semibold leading-tight text-foreground">
                        {r.title}
                      </h4>
                      <span className={`inline-flex flex-shrink-0 items-center rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] ${sv.chip}`}>
                        {r.severity} · P{r.probability} I{r.impact}
                      </span>
                    </div>
                    <div className="mb-1.5 inline-flex items-center rounded-full border border-border bg-muted/40 px-1.5 py-0 text-[9.5px] uppercase tracking-[0.06em] text-foreground/65">
                      {r.category}
                    </div>
                    <p className="text-[13px] leading-relaxed text-foreground/85">
                      {renderMd(r.description)}
                    </p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-md border border-sky-500/25 bg-sky-500/[0.05] p-3">
                        <div className="mb-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-sky-700">
                          Mitigation · prevent
                        </div>
                        <p className="text-[12.5px] leading-relaxed text-foreground/80">
                          {renderMd(r.mitigation)}
                        </p>
                      </div>
                      <div className="rounded-md border border-amber-500/25 bg-amber-500/[0.05] p-3">
                        <div className="mb-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-amber-700">
                          Contingency · if it happens
                        </div>
                        <p className="text-[12.5px] leading-relaxed text-foreground/80">
                          {renderMd(r.contingency)}
                        </p>
                      </div>
                    </div>
                    {r.sourceSections.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
                        <Sparkles className="h-2.5 w-2.5" />
                        From: {r.sourceSections.map((s, k) => (
                          <span key={k} className="rounded-full border border-border bg-muted/40 px-1.5 py-0">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )
              })}
          </div>
        </div>
      )}
    </div>
  )
}

function severityRank(s: string) {
  return s === "critical" ? 3 : s === "high" ? 2 : s === "medium" ? 1 : 0
}
