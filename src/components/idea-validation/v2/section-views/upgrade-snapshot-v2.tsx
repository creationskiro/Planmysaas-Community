"use client"

import { motion } from "motion/react"
import {
  Activity, Box, Cog, Database, FileCode, Globe, Layers, Network, Server, Sparkles,
  Users, Zap,
} from "lucide-react"
import type { UpgradeSnapshotContent } from "@/lib/idea-validation/sections/upgrade-snapshot"
import { renderMd } from "../md"

/**
 * Upgrade Snapshot — premium magazine view (kind="upgrade").
 *
 * Captures the CURRENT state of the founder's app before the v2/v3
 * conversation begins. Layout:
 *  1. Product one-liner (brand-orange strip) + long description.
 *  2. Primary use case + user types chip row.
 *  3. Surface area cards (pages/features/APIs/integrations/automation).
 *  4. Tech stack table by layer (frontend/backend/data/etc).
 *  5. Inferred scale stat block (user base hint + reasoning).
 *  6. Current positioning narrative + data confidence pill.
 */

interface Props { content: unknown }

const SURFACE_ICON: Record<string, React.ElementType> = {
  page:        Globe,
  feature:     Sparkles,
  api:         Network,
  integration: Box,
  automation:  Cog,
}

const TECH_LAYER_LABEL: Record<string, string> = {
  frontend:        "Frontend",
  backend:         "Backend",
  database:        "Database",
  infrastructure:  "Infrastructure",
  observability:   "Observability",
  authentication:  "Auth",
  payments:        "Payments",
  email:           "Email",
  storage:         "Storage",
  ai:              "AI / LLM",
  analytics:       "Analytics",
  other:           "Other",
}

const CONFIDENCE: Record<string, { text: string; tone: string }> = {
  high:   { text: "High confidence",   tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  medium: { text: "Medium confidence", tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  low:    { text: "Low confidence",    tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

export function UpgradeSnapshotV2({ content }: Props) {
  const c = content as UpgradeSnapshotContent | null
  if (!c) return null

  const conf = CONFIDENCE[c.dataConfidence] ?? CONFIDENCE.medium
  const techStack   = c.techStack   ?? []
  const userTypes   = c.userTypes   ?? []
  const surfaceArea = c.surfaceArea ?? []

  // Group tech stack by layer.
  const stackByLayer = new Map<string, typeof techStack>()
  for (const t of techStack) {
    const list = stackByLayer.get(t.layer) ?? []
    list.push(t)
    stackByLayer.set(t.layer, list)
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Product one-liner */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="flex items-start gap-2">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
              Product · current state
            </div>
            <p className="mt-0.5 text-[14px] font-semibold leading-relaxed text-foreground">
              {c.productOneLiner}
            </p>
            {c.productLongDescription && (
              <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/85">
                {c.productLongDescription}
              </p>
            )}
          </div>
        </div>
      </motion.div>

      {/* 2 · Primary use case + user types */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-border/70 bg-card/60 p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Zap className="h-2.5 w-2.5" />
            Primary use case
          </div>
          <p className="text-[13px] leading-relaxed text-foreground/85">
            {c.primaryUseCase}
          </p>
        </div>
        {userTypes.length > 0 && (
          <div className="rounded-lg border border-border/70 bg-card/60 p-4">
            <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              <Users className="h-2.5 w-2.5" />
              User types · {userTypes.length}
            </div>
            <div className="flex flex-wrap gap-1">
              {userTypes.map((u, i) => (
                <span key={i} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/80">
                  {u}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3 · Surface area */}
      {surfaceArea.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Layers className="h-3 w-3" />
            Surface area · {surfaceArea.length}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {surfaceArea.slice(0, 12).map((s, i) => {
              const Icon = SURFACE_ICON[s.kind] ?? Box
              return (
                <div key={i} className="rounded-md border border-border/60 bg-card/40 p-2.5">
                  <div className="flex items-center gap-1.5">
                    <Icon className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
                    <span className="text-[12px] font-semibold text-foreground">
                      {s.name}
                    </span>
                    <span className="ml-auto rounded-full border border-border bg-muted/40 px-1.5 py-0 text-[9.5px] uppercase tracking-[0.06em] text-foreground/65">
                      {s.kind}
                    </span>
                  </div>
                  {s.notes && (
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground line-clamp-2">
                      {s.notes}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 4 · Tech stack by layer */}
      {techStack.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <FileCode className="h-3 w-3" />
            Tech stack · {techStack.length} components
          </div>
          <div className="space-y-2">
            {[...stackByLayer.entries()].slice(0, 8).map(([layer, items]) => (
              <div key={layer} className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  {TECH_LAYER_LABEL[layer] ?? layer}
                </div>
                <div className="flex flex-wrap gap-1">
                  {items.map((t, i) => {
                    const confTone = t.confidence === "high" ? "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700"
                                   : t.confidence === "medium" ? "border-amber-500/30 bg-amber-500/[0.06] text-amber-700"
                                   : "border-slate-500/30 bg-slate-500/[0.06] text-slate-600"
                    return (
                      <span
                        key={i}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${confTone}`}
                        title={t.evidence}
                      >
                        <span className="font-semibold">{t.name}</span>
                        {t.versionGuess && <span className="opacity-70">@{t.versionGuess}</span>}
                      </span>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5 · Inferred scale */}
      <div className="rounded-lg border border-border/70 bg-card/40 p-4">
        <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          <Activity className="h-2.5 w-2.5" />
          Inferred scale
        </div>
        <div className="text-[13px] font-semibold text-foreground">
          {c.inferredScale.userBaseHint}
        </div>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
          {c.inferredScale.reasoning}
        </p>
      </div>

      {/* 6 · Positioning + confidence */}
      <div className="rounded-lg border border-border/70 bg-card/40 p-4">
        <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          <Server className="h-2.5 w-2.5" />
          Current positioning
        </div>
        <p className="text-[13px] leading-relaxed text-foreground/85">
          {c.currentPositioningGuess}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${conf.tone}`}>
          {conf.text}
        </span>
        {c.dataConfidenceReasoning && (
          <span className="text-[11.5px] text-muted-foreground">
            {c.dataConfidenceReasoning}
          </span>
        )}
      </div>
    </div>
  )
}
