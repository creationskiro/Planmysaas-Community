"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, Check, CircleCheck, CircleX, ExternalLink, FileText, Globe,
  HelpCircle, ShieldCheck, ShieldX, Sparkles, X,
} from "lucide-react"
import type { BrandNamingCheckContent } from "@/lib/idea-validation/sections/brand-naming-check"
import { renderMd } from "../md"

/**
 * Brand & Naming Check — premium magazine view.
 *
 * Visual hierarchy:
 *  1. Recommendation strip (highlighted) when present.
 *  2. Per-name cards (up to N): overall verdict pill
 *     (clear / watch-out / blocker) tone-coded, then three sub-tables
 *     for Domain · Trademark · Social handles, each row with a
 *     traffic-light status, verify action, and evidence excerpt.
 *  3. USPTO live marks summary (if any) — shown as a separate red
 *     callout when usptoHasLiveMark = true.
 *  4. Disclaimer at the foot (small, muted) — always.
 */

interface Props { content: unknown }

const OVERALL: Record<string, {
  text: string
  tone: string
  Icon: React.ElementType
}> = {
  clear:       { text: "Clear",       tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700", Icon: ShieldCheck },
  "watch-out": { text: "Watch out",   tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700",       Icon: AlertTriangle },
  blocker:     { text: "Blocker",     tone: "border-red-500/30 bg-red-500/[0.06] text-red-700",             Icon: ShieldX },
}

const STATUS: Record<string, { Icon: React.ElementType; tone: string; label: string }> = {
  "likely-clear":    { Icon: CircleCheck, tone: "text-emerald-600", label: "Clear" },
  "likely-conflict": { Icon: CircleX,     tone: "text-red-600",     label: "Conflict" },
  "unknown":         { Icon: HelpCircle,  tone: "text-amber-600",   label: "Unknown" },
}

export function BrandNamingCheckV2({ content }: Props) {
  const c = content as BrandNamingCheckContent | null
  if (!c) return null

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Recommendation */}
      {c.recommendation && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
        >
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
            <p className="text-[13.5px] font-medium leading-relaxed text-foreground">
              {renderMd(c.recommendation)}
            </p>
          </div>
        </motion.div>
      )}

      {/* 2 · Per-name cards */}
      <div className="space-y-3">
        {c.names.map((n, i) => {
          const ov = OVERALL[n.overall] ?? OVERALL["watch-out"]
          const OvIcon = ov.Icon
          return (
            <motion.div
              key={n.name + i}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: i * 0.06 }}
              className={`rounded-lg border bg-card/60 p-4 ${ov.tone}`}
            >
              {/* Header */}
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-70">
                    Name candidate
                  </div>
                  <h4 className="mt-0.5 text-[18px] font-bold leading-tight text-foreground">
                    {n.name}
                  </h4>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-full border bg-background/40 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em]`}>
                  <OvIcon className="h-3 w-3" />
                  {ov.text}
                </span>
              </div>

              {/* Sub-tables */}
              <div className="space-y-3">
                {n.domains.length > 0 && (
                  <CheckList
                    title="Domains"
                    Icon={Globe}
                    items={n.domains}
                  />
                )}
                {n.trademarks.length > 0 && (
                  <CheckList
                    title="Trademarks"
                    Icon={FileText}
                    items={n.trademarks}
                  />
                )}
                {n.socialHandles.length > 0 && (
                  <CheckList
                    title="Social handles"
                    Icon={Sparkles}
                    items={n.socialHandles}
                  />
                )}
              </div>

              {/* USPTO live marks callout */}
              {n.usptoHasLiveMark && n.usptoMarks.length > 0 && (
                <div className="mt-3 rounded-md border border-red-500/30 bg-red-500/[0.04] p-4">
                  <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
                    <AlertTriangle className="h-3 w-3" />
                    Live USPTO mark{n.usptoMarks.length !== 1 ? "s" : ""} · {n.usptoMarks.length}
                  </div>
                  <div className="space-y-1.5">
                    {n.usptoMarks.slice(0, 4).map((m, k) => (
                      <div key={k} className="text-[12.5px] leading-relaxed text-foreground/85">
                        <span className="font-semibold">{m.wordMark || "Unnamed mark"}</span>
                        {m.status && (
                          <span className="text-red-700/85"> · {m.status}</span>
                        )}
                        {m.owner && (
                          <span className="text-muted-foreground"> · {m.owner}</span>
                        )}
                        {m.classes.length > 0 && (
                          <span className="text-muted-foreground"> · class{m.classes.length !== 1 ? "es" : ""} {m.classes.join(", ")}</span>
                        )}
                        {m.tsdrUrl && (
                          <>
                            {" · "}
                            <a
                              href={m.tsdrUrl}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="inline-flex items-center gap-0.5 font-semibold text-red-700 underline-offset-2 hover:underline"
                            >
                              TSDR <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Naming risks */}
              {n.namingRisks.length > 0 && (
                <div className="mt-3">
                  <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.12em] opacity-70">
                    Other naming risks
                  </div>
                  <ul className="space-y-1">
                    {n.namingRisks.map((r, k) => (
                      <li key={k} className="flex items-start gap-1.5 text-[12.5px] leading-relaxed text-foreground/80">
                        <X className="mt-0.5 h-3 w-3 flex-shrink-0 text-red-500" />
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </motion.div>
          )
        })}
      </div>

      {/* 3 · Disclaimer */}
      {c.disclaimer && (
        <p className="rounded-md border border-border/50 bg-muted/30 px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
          <span className="font-semibold">Note: </span>
          {renderMd(c.disclaimer)}
        </p>
      )}
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

function CheckList({
  title,
  Icon,
  items,
}: {
  title: string
  Icon: React.ElementType
  items: Array<{ surface: string; status: string; evidence: string; verifyAction: string }>
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        <Icon className="h-2.5 w-2.5" />
        {title}
      </div>
      <ul className="space-y-1">
        {items.map((it, i) => {
          const st = STATUS[it.status] ?? STATUS.unknown
          const StIcon = st.Icon
          return (
            <li
              key={i}
              className="rounded-md border border-border/60 bg-background/30 px-2.5 py-1.5"
            >
              <div className="flex items-center gap-1.5">
                <StIcon className={`h-3 w-3 flex-shrink-0 ${st.tone}`} />
                <span className="text-[13px] font-mono font-semibold leading-relaxed text-foreground/90">
                  {it.surface}
                </span>
                <span className={`ml-auto text-[9px] font-bold uppercase tracking-[0.08em] ${st.tone}`}>
                  {st.label}
                </span>
              </div>
              {it.evidence && (
                <p className="mt-0.5 text-[10.5px] italic leading-relaxed text-muted-foreground line-clamp-2">
                  {it.evidence}
                </p>
              )}
              {it.verifyAction && (
                <p className="mt-0.5 flex items-start gap-1 text-[10.5px] leading-relaxed text-foreground/70">
                  <Check className="mt-0.5 h-2.5 w-2.5 flex-shrink-0 text-primary" />
                  <span><span className="font-semibold">To verify: </span>{it.verifyAction}</span>
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
