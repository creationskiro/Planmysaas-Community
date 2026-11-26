"use client"

import { motion } from "motion/react"
import {
  Banknote, Briefcase, Building2, Coins, FileText, Globe2, Scale, ScrollText, Shield,
  ShieldCheck, Sparkles, Users,
} from "lucide-react"
import type { FounderSideLegalContent } from "@/lib/idea-validation/sections/founder-side-legal"
import { renderMd } from "../md"

/**
 * Founder-Side Legal — premium magazine view.
 *
 * Layout:
 *  1. Incorporation hero card — recommended entity (big), rationale,
 *     setup cost + timeline, alternates as chips.
 *  2. IP & Agreements — when-in-journey ordered list.
 *  3. Cap table primer — 3 stat blocks (vesting · option pool · early
 *     hires) when populated.
 *  4. Insurance, Tax, Legal partners — 3 parallel sections.
 *  5. Disclaimer footer (always).
 */

interface Props { content: unknown }

export function FounderSideLegalV2({ content }: Props) {
  const c = content as FounderSideLegalContent | null
  if (!c) return null

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Incorporation */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="flex items-start gap-2">
          <Building2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
              Recommended incorporation
            </div>
            <h4 className="mt-0.5 text-[20px] font-bold leading-tight text-foreground">
              {c.incorporation.recommended}
            </h4>
            {c.incorporation.rationale && (
              <p className="mt-1 text-[13px] leading-relaxed text-foreground/85">
                {renderMd(c.incorporation.rationale)}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {c.incorporation.setupCost && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background/40 px-2 py-0.5 text-[10.5px] text-foreground/80">
                  <Coins className="h-2.5 w-2.5" />
                  {c.incorporation.setupCost}
                </span>
              )}
              {c.incorporation.timeline && (
                <span className="rounded-full border border-border bg-background/40 px-2 py-0.5 text-[10.5px] text-foreground/80">
                  Timeline · {c.incorporation.timeline}
                </span>
              )}
            </div>
            {c.incorporation.alternates.length > 0 && (
              <div className="mt-2">
                <div className="mb-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                  Alternates considered
                </div>
                <div className="flex flex-wrap gap-1">
                  {c.incorporation.alternates.map((a, i) => (
                    <span key={i} className="rounded-full border border-border bg-muted/30 px-2 py-0.5 text-[10.5px] text-foreground/70">
                      {a}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>

      {/* 2 · IP & Agreements timeline */}
      {c.ipAndAgreements.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <FileText className="h-3 w-3" />
            IP & agreements · when to do what
          </div>
          <div className="space-y-2">
            {c.ipAndAgreements.map((it, i) => (
              <motion.div
                key={it.item + i}
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: i * 0.05 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                <div className="mb-1 flex items-start justify-between gap-2">
                  <h5 className="min-w-0 text-[13.5px] font-semibold text-foreground">
                    {it.item}
                  </h5>
                  {/* `it.when` is LLM-generated and frequently a full sentence,
                      not the short label a pill assumes. Cap its width, let it
                      wrap (rounded-lg reads fine multi-line) and shrink so it
                      never blows the row out past the column. */}
                  <span className="inline-flex min-w-0 max-w-[52%] flex-shrink items-center gap-0.5 rounded-lg border border-primary/30 bg-primary/[0.06] px-2 py-0.5 text-right text-[10px] font-bold uppercase leading-tight tracking-[0.06em] text-primary [overflow-wrap:anywhere]">
                    When · {it.when}
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  {renderMd(it.why)}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* 3 · Cap table */}
      {(c.capTable.coFounderVesting || c.capTable.optionPool || c.capTable.earlyHires) && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Users className="h-3 w-3" />
            Cap table primer
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {c.capTable.coFounderVesting && (
              <CapBlock label="Co-founder vesting" value={c.capTable.coFounderVesting} />
            )}
            {c.capTable.optionPool && (
              <CapBlock label="Option pool" value={c.capTable.optionPool} />
            )}
            {c.capTable.earlyHires && (
              <CapBlock label="Early hires" value={c.capTable.earlyHires} />
            )}
          </div>
        </div>
      )}

      {/* 4 · Insurance · Tax · Partners — 3 parallel sections */}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
        {c.insurance.length > 0 && (
          <ParallelCard icon={Shield} title="Insurance">
            <ul className="space-y-1">
              {c.insurance.slice(0, 4).map((ins, i) => (
                <li key={i} className="text-[12.5px] leading-relaxed text-foreground/85">
                  <span className="font-semibold">{ins.type}</span>
                  {ins.needWhen && <span className="text-muted-foreground"> · {ins.needWhen}</span>}
                  {ins.estCost && <span className="text-muted-foreground"> · {ins.estCost}</span>}
                </li>
              ))}
            </ul>
          </ParallelCard>
        )}
        {c.taxSetup.length > 0 && (
          <ParallelCard icon={Banknote} title="Tax setup">
            <ul className="space-y-1">
              {c.taxSetup.slice(0, 4).map((t, i) => (
                <li key={i} className="text-[12.5px] leading-relaxed text-foreground/85">
                  <div className="font-semibold">{t.item}</div>
                  {t.rationale && <p className="text-muted-foreground">{t.rationale}</p>}
                  {t.threshold && <p className="text-[10.5px] text-muted-foreground">Threshold · {t.threshold}</p>}
                </li>
              ))}
            </ul>
          </ParallelCard>
        )}
        {c.legalPartners.length > 0 && (
          <ParallelCard icon={Scale} title="Legal partners">
            <ul className="space-y-1">
              {c.legalPartners.slice(0, 4).map((lp, i) => (
                <li key={i} className="text-[12.5px] leading-relaxed text-foreground/85">
                  <div className="flex items-center gap-1 font-semibold">
                    <Globe2 className="h-2.5 w-2.5 text-muted-foreground" />
                    {lp.jurisdiction}
                  </div>
                  {lp.suggestion && <p className="text-muted-foreground">{lp.suggestion}</p>}
                </li>
              ))}
            </ul>
          </ParallelCard>
        )}
      </div>

      {/* 5 · Disclaimer */}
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

function CapBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-card/60 p-4">
      <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </div>
      <p className="text-[13px] leading-relaxed text-foreground/85">
        {value}
      </p>
    </div>
  )
}

function ParallelCard({
  icon: Icon, title, children,
}: {
  icon: React.ElementType
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-card/40 p-4">
      <div className="mb-2 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.1em] text-foreground/70">
        <Icon className="h-3 w-3 opacity-80" />
        {title}
      </div>
      {children}
    </div>
  )
}
