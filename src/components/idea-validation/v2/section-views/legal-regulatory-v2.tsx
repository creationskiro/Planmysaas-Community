"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, Building2, Cookie, Gavel, Globe2, ListChecks, ScrollText, Shield,
  Sparkles, ShieldCheck,
} from "lucide-react"
import type { LegalRegulatoryContent } from "@/lib/idea-validation/sections/legal-regulatory"
import { renderMd } from "../md"

/**
 * Legal & Regulatory — premium magazine view.
 *
 * Layout:
 *  1. Headline insight strip (when present).
 *  2. Overall risk gauge — big numeric score 0-100 + tone-coded label
 *     (low/medium/high/critical).
 *  3. Industries detected + jurisdictions analysed chip rows so the
 *     founder sees the scope of analysis at a glance.
 *  4. Industry-specific rules — cards with regulation, jurisdiction,
 *     "applies because", requirements, cost/time estimates, government
 *     permissions sub-list, "risks if ignored" red callout.
 *  5. Privacy & data laws — cards with law, jurisdiction, requirements
 *     bullets, cookie-consent flag.
 *  6. Must-resolve-before-launch checklist (red, numbered).
 *  7. Disclaimer footer (always — never legal advice).
 */

interface Props { content: unknown }

const RISK_LABEL: Record<string, { text: string; hex: string; tone: string }> = {
  low:      { text: "Low risk",      hex: "#16a34a", tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  medium:   { text: "Medium risk",   hex: "#f59e0b", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  high:     { text: "High risk",     hex: "#ea580c", tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700" },
  critical: { text: "Critical risk", hex: "#dc2626", tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

export function LegalRegulatoryV2({ content }: Props) {
  const c = content as LegalRegulatoryContent | null
  if (!c) return null

  const risk = RISK_LABEL[c.overallRiskLabel] ?? RISK_LABEL.medium

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Headline */}
      {c.headlineInsight && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
        >
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
            <p className="text-[13.5px] font-medium leading-relaxed text-foreground">
              {renderMd(c.headlineInsight)}
            </p>
          </div>
        </motion.div>
      )}

      {/* 2 · Risk gauge */}
      <div className={`rounded-lg border p-4 ${risk.tone}`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[110px_1fr] sm:items-center">
          <div className="relative inline-flex h-[110px] w-[110px] flex-shrink-0 items-center justify-center">
            <svg width={110} height={110} viewBox="0 0 110 110" className="-rotate-90">
              <circle cx="55" cy="55" r="44" fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={9} />
              <motion.circle
                cx="55" cy="55" r="44"
                fill="none"
                stroke={risk.hex}
                strokeWidth={9}
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 44}
                initial={{ strokeDashoffset: 2 * Math.PI * 44 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 44 - (c.overallRiskScore / 100) * 2 * Math.PI * 44 }}
                transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[28px] font-bold tabular-nums leading-none tracking-tight" style={{ color: risk.hex }}>
                {c.overallRiskScore}
              </span>
              <span className="text-[9.5px] font-medium opacity-70">/ 100</span>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
              Overall regulatory exposure
            </div>
            <h4 className="mt-0.5 text-[18px] font-bold leading-tight">
              {risk.text}
            </h4>
            <p className="mt-1 text-[11.5px] leading-relaxed opacity-85">
              {c.industriesDetected.length} industr{c.industriesDetected.length !== 1 ? "ies" : "y"} · {c.jurisdictionsAnalyzed.length} jurisdiction{c.jurisdictionsAnalyzed.length !== 1 ? "s" : ""} · {c.industrySpecific.length} rule{c.industrySpecific.length !== 1 ? "s" : ""}
            </p>
          </div>
        </div>
      </div>

      {/* 3 · Scope chip rows */}
      {(c.industriesDetected.length > 0 || c.jurisdictionsAnalyzed.length > 0) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {c.industriesDetected.length > 0 && (
            <div>
              <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                <Building2 className="h-2.5 w-2.5" />
                Industries detected
              </div>
              <div className="flex flex-wrap gap-1">
                {c.industriesDetected.map((it, i) => (
                  <span key={i} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/80">
                    {it}
                  </span>
                ))}
              </div>
            </div>
          )}
          {c.jurisdictionsAnalyzed.length > 0 && (
            <div>
              <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                <Globe2 className="h-2.5 w-2.5" />
                Jurisdictions analysed
              </div>
              <div className="flex flex-wrap gap-1">
                {c.jurisdictionsAnalyzed.map((j, i) => (
                  <span key={i} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/80">
                    {j}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4 · Industry-specific rules */}
      {c.industrySpecific.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Gavel className="h-3 w-3" />
            Industry-specific rules
          </div>
          <div className="space-y-2.5">
            {c.industrySpecific.map((r, i) => (
              <motion.div
                key={r.regulation + i}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: i * 0.05 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                <div className="mb-1 flex flex-wrap items-baseline gap-1.5">
                  <h5 className="text-[13.5px] font-semibold leading-tight text-foreground">
                    {r.regulation}
                  </h5>
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/40 px-1.5 py-0 text-[9.5px] uppercase tracking-[0.06em] text-foreground/70">
                    <Globe2 className="h-2 w-2" />
                    {r.jurisdiction}
                  </span>
                </div>
                <p className="text-[11.5px] italic leading-relaxed text-muted-foreground">
                  Applies because · {renderMd(r.appliesBecause)}
                </p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/85">
                  {renderMd(r.requirementsSummary)}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.complianceCostEstimate && (
                    <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] text-foreground/75">
                      Cost · {r.complianceCostEstimate}
                    </span>
                  )}
                  {r.complianceTimeEstimate && (
                    <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] text-foreground/75">
                      Time · {r.complianceTimeEstimate}
                    </span>
                  )}
                </div>
                {r.governmentPermissionsNeeded && r.governmentPermissionsNeeded.length > 0 && (
                  <div className="mt-2.5 rounded-md border border-border/60 bg-muted/30 p-3">
                    <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      Government permissions needed
                    </div>
                    <ul className="space-y-0.5">
                      {r.governmentPermissionsNeeded.slice(0, 4).map((p, k) => (
                        <li key={k} className="text-[12.5px] leading-relaxed text-foreground/85">
                          <span className="font-semibold">{p.permission}</span>
                          <span className="text-muted-foreground"> · {p.issuingBody}</span>
                          {p.typicalProcessingTime && <span className="text-muted-foreground"> · {p.typicalProcessingTime}</span>}
                          {p.cost && <span className="text-muted-foreground"> · {p.cost}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {r.risksIfIgnored && (
                  <div className="mt-2 rounded-md border border-red-500/25 bg-red-500/[0.04] p-3">
                    <div className="mb-0.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em] text-red-700">
                      <AlertTriangle className="h-2.5 w-2.5" />
                      If ignored
                    </div>
                    <p className="text-[12.5px] leading-relaxed text-red-900/85">
                      {renderMd(r.risksIfIgnored)}
                    </p>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* 5 · Privacy & data laws */}
      {c.privacyDataLaws.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Shield className="h-3 w-3" />
            Privacy & data laws
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {c.privacyDataLaws.map((p, i) => (
              <div key={p.law + i} className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="mb-1 flex items-baseline justify-between gap-1.5">
                  <h5 className="text-[12.5px] font-semibold text-foreground">
                    {p.law}
                  </h5>
                  <span className="text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                    {p.jurisdiction}
                  </span>
                </div>
                {p.keyRequirements.length > 0 && (
                  <ul className="space-y-0.5">
                    {p.keyRequirements.slice(0, 4).map((k, j) => (
                      <li key={j} className="text-[12px] leading-relaxed text-foreground/80">
                        • {k}
                      </li>
                    ))}
                  </ul>
                )}
                {p.cookieConsentRequired === true && (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-1.5 py-0 text-[9.5px] font-bold uppercase tracking-[0.06em] text-amber-700">
                    <Cookie className="h-2.5 w-2.5" />
                    Cookie consent banner required
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6 · Must resolve */}
      {c.mustResolveBeforeLaunch.length > 0 && (
        <div className="rounded-md border border-red-500/30 bg-red-500/[0.04] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
            <ListChecks className="h-3 w-3" />
            Must resolve before launch · {c.mustResolveBeforeLaunch.length}
          </div>
          <ol className="space-y-1">
            {c.mustResolveBeforeLaunch.map((m, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[13px] leading-relaxed text-red-900/85">
                <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-red-500/35 bg-background/40 text-[9px] font-bold tabular-nums text-red-700">
                  {i + 1}
                </span>
                {m}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* 7 · Disclaimer (always) */}
      {c.disclaimer && (
        <p className="rounded-md border border-border/50 bg-muted/30 px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
          <ShieldCheck className="mr-1 inline-block h-3 w-3 align-text-bottom" />
          <span className="font-semibold">Disclaimer: </span>
          {renderMd(c.disclaimer)}
        </p>
      )}
    </div>
  )
}
