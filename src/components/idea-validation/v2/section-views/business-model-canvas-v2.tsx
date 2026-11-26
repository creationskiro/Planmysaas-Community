"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, Box, Building2, Coins, Heart, Megaphone, ScrollText, Sparkles, Truck,
  Users,
} from "lucide-react"
import type { BusinessModelCanvasContent } from "@/lib/idea-validation/sections/business-model-canvas"
import { renderMd } from "../md"

/**
 * Business Model Canvas — premium magazine view.
 *
 * Renders Osterwalder's 9-block canvas. We use a responsive grid that
 * collapses to single column on small viewports. Each block carries:
 *   · Icon + label header
 *   · Up to 5 bullet items (chips)
 *   · Optional 1-line narrative (muted)
 *
 * Plus:
 *   · Narrative strip at top (the "story" of how the model fits).
 *   · Risky-assumption red callout at the bottom (one bet that, if
 *     wrong, breaks the model).
 */

interface Props { content: unknown }

type BmcBlock = {
  key:    keyof BusinessModelCanvasContent
  title:  string
  Icon:   React.ElementType
  tone:   string
  /** Grid placement (Tailwind) — desktop only. Mobile stacks. */
  area:   string
}

const BLOCKS: BmcBlock[] = [
  { key: "keyPartners",          title: "Key Partners",          Icon: Building2, tone: "bg-violet-500/[0.04] border-violet-500/25", area: "md:col-span-2 md:row-span-2" },
  { key: "keyActivities",        title: "Key Activities",        Icon: Truck,     tone: "bg-sky-500/[0.04] border-sky-500/25",        area: "md:col-span-2 md:row-span-1" },
  { key: "keyResources",         title: "Key Resources",         Icon: Box,       tone: "bg-sky-500/[0.04] border-sky-500/25",        area: "md:col-span-2 md:row-span-1" },
  { key: "valuePropositions",    title: "Value Propositions",    Icon: Sparkles,  tone: "bg-primary/[0.06] border-primary/30",        area: "md:col-span-2 md:row-span-2" },
  { key: "customerRelationships",title: "Customer Relationships",Icon: Heart,     tone: "bg-rose-500/[0.04] border-rose-500/25",      area: "md:col-span-2 md:row-span-1" },
  { key: "channels",             title: "Channels",              Icon: Megaphone, tone: "bg-rose-500/[0.04] border-rose-500/25",      area: "md:col-span-2 md:row-span-1" },
  { key: "customerSegments",     title: "Customer Segments",     Icon: Users,     tone: "bg-amber-500/[0.04] border-amber-500/25",    area: "md:col-span-2 md:row-span-2" },
  { key: "costStructure",        title: "Cost Structure",        Icon: ScrollText,tone: "bg-orange-500/[0.04] border-orange-500/25",  area: "md:col-span-5 md:row-span-1" },
  { key: "revenueStreams",       title: "Revenue Streams",       Icon: Coins,     tone: "bg-emerald-500/[0.04] border-emerald-500/25", area: "md:col-span-5 md:row-span-1" },
]

export function BusinessModelCanvasV2({ content }: Props) {
  const c = content as BusinessModelCanvasContent | null
  if (!c) return null

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Narrative */}
      {c.bmcNarrative && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
        >
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
            <p className="text-[13px] leading-relaxed text-foreground/85">
              {renderMd(c.bmcNarrative)}
            </p>
          </div>
        </motion.div>
      )}

      {/* 2 · The canvas grid (10 cols, 4 rows desktop) */}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-10 md:auto-rows-fr">
        {BLOCKS.map((b, i) => {
          // Get the block content — typed as unknown to handle the
          // schema's nested element shape ({ items, narrative, source }).
          const data = c[b.key] as { items?: string[]; narrative?: string; source?: string } | undefined
          const items = data?.items ?? []
          const narrative = data?.narrative ?? ""
          const Icon = b.Icon
          return (
            <motion.div
              key={b.key}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3, delay: i * 0.04 }}
              className={`rounded-lg border p-3.5 ${b.tone} ${b.area}`}
            >
              <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-foreground/70">
                <Icon className="h-3 w-3 opacity-80" />
                {b.title}
              </div>
              {items.length > 0 && (
                <ul className="space-y-0.5">
                  {items.slice(0, 5).map((it, k) => (
                    <li
                      key={k}
                      className="text-[12px] leading-relaxed text-foreground/85"
                    >
                      • {it}
                    </li>
                  ))}
                </ul>
              )}
              {items.length === 0 && !narrative && (
                <span className="text-[11px] italic text-muted-foreground/60">
                  Not specified
                </span>
              )}
              {narrative && (
                <p className="mt-1.5 text-[10.5px] italic leading-relaxed text-muted-foreground line-clamp-2">
                  {renderMd(narrative)}
                </p>
              )}
            </motion.div>
          )
        })}
      </div>

      {/* 3 · Risky assumption */}
      {c.riskyAssumption && (
        <div className="rounded-md border border-red-500/30 bg-red-500/[0.05] p-4">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
            <AlertTriangle className="h-3 w-3" />
            Riskiest assumption · break this and the model breaks
          </div>
          <p className="text-[13.5px] leading-relaxed text-red-900/85">
            {renderMd(c.riskyAssumption)}
          </p>
        </div>
      )}
    </div>
  )
}
