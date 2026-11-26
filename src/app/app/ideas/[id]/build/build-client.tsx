"use client"

/**
 * Phase-2 build form — client component
 * ───────────────────────────────────────────────────────────────────────────
 * One column of cards in the same style as the Project brief editor:
 *   - What the validation found (verdict + highlights)
 *   - Your project: name, one-line summary, project shape (ranked
 *     recommendations), and what it ships as — asked once, here
 *   - Project setup — the founder's decisions a validation does not answer
 *     (features, market, team, budget, timeline, sign-in, integrations,
 *     brand, rules), prefilled from the validation and from the founder's own
 *     idea text (lib/project-brief)
 *   - Technical direction and notes for the AI
 *   - A footer bar with the one action
 *
 * 2026-10-07 rebuild (owner: "buttons fix karo, layout fix karo"): the summary
 * card was squeezed to a 1px line (a flex column of fixed height shrinks an
 * overflow-hidden child to nothing), the platform was asked twice (project
 * shape and "What are you building?"), sections mixed orange caps labels with
 * cards, and on a phone the header badge wrapped into three lines.
 *
 * On submit POSTs to /api/ideas/[id]/promote and routes to the new Project.
 */

import { useState, useMemo, useEffect, useRef, FormEvent } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { BuildDefaults, ProjectTypeRecommendation } from "@/lib/idea-validation/build-defaults"
import {
  briefFormFromValidation, surfacesFromLegacyPlatforms,
  type BriefFormValue, type ExtractedBrief, type IntakeFacts, type ValidationFacts,
} from "@/lib/project-brief/form"
import { BriefCard, ProjectBriefEditor, SURFACE_HINT } from "@/components/project-brief/project-brief-editor"
import { FieldLabel } from "@/components/project-brief/fields"
import { ProductSurfacePicker } from "@/components/shared/product-surface-picker"

/** Verdict chip colours, from the theme's status tokens. */
const VERDICT_TONE: Record<string, string> = {
  BUILD_NOW:        "text-[var(--success)] bg-[color-mix(in_srgb,var(--success)_12%,transparent)]",
  BUILD_WITH_PIVOT: "text-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_12%,transparent)]",
  RECONSIDER:       "text-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_12%,transparent)]",
  DO_NOT_BUILD:     "text-[var(--destructive)] bg-[color-mix(in_srgb,var(--destructive)_12%,transparent)]",
}

interface BuildClientProps {
  ideaId:   string
  tier:     "quick" | "full"
  defaults: BuildDefaults
  /** What the validation knows, for the Project setup defaults. */
  seed:     { ctx: ValidationFacts; intake: IntakeFacts | null }
}

export default function BuildClient({ ideaId, tier, defaults, seed }: BuildClientProps) {
  const router = useRouter()

  const [name,            setName]           = useState(defaults.projectName)
  const [projectTypeKey,  setProjectTypeKey] = useState(defaults.projectTypes[0]?.key ?? "")
  // Project setup. Starts from the validation; the founder's own idea text is
  // read in the background and fills only the fields they have not touched.
  const [form, setForm] = useState<BriefFormValue>(() =>
    briefFormFromValidation({ ctx: seed.ctx, intake: seed.intake, extracted: null, platforms: defaults.suggestedPlatforms }))
  const touched = useRef(new Set<keyof BriefFormValue>())
  const [extracting, setExtracting] = useState(true)
  const [tech,            setTech]           = useState<string[]>(defaults.suggestedTech)
  const [techInput,       setTechInput]      = useState("")
  const [designDirection, setDesignDir]      = useState(defaults.designDirection)
  const [founderNotes,    setFounderNotes]   = useState(defaults.founderNotesSeed)

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg,   setErrorMsg]   = useState<string | null>(null)

  const selectedType: ProjectTypeRecommendation | undefined = useMemo(
    () => defaults.projectTypes.find((p) => p.key === projectTypeKey),
    [defaults.projectTypes, projectTypeKey],
  )

  function onFormChange(next: BriefFormValue) {
    for (const k of Object.keys(next) as Array<keyof BriefFormValue>) {
      if (JSON.stringify(next[k]) !== JSON.stringify(form[k])) touched.current.add(k)
    }
    setForm(next)
  }

  useEffect(() => {
    let cancelled = false
    fetch(`/api/ideas/${ideaId}/brief-extract`, { method: "POST" })
      .then(r => (r.ok ? r.json() : null))
      .then((j: { extracted?: ExtractedBrief | null } | null) => {
        if (cancelled || !j?.extracted) return
        const fromText = briefFormFromValidation({ ctx: seed.ctx, intake: seed.intake, extracted: j.extracted, platforms: defaults.suggestedPlatforms })
        setForm(prev => {
          const next = { ...prev }
          for (const k of Object.keys(fromText) as Array<keyof BriefFormValue>) {
            if (k === "targetPlatform" || touched.current.has(k)) continue
            ;(next as Record<string, unknown>)[k] = fromText[k]
          }
          return next
        })
      })
      .catch(() => { /* the validation defaults stand */ })
      .finally(() => { if (!cancelled) setExtracting(false) })
    return () => { cancelled = true }
    // Once per visit — the seed and defaults come from the server render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaId])

  function addTech() {
    const v = techInput.trim()
    if (!v) return
    if (tech.includes(v)) { setTechInput(""); return }
    setTech([...tech, v])
    setTechInput("")
  }

  function removeTech(t: string) {
    setTech(tech.filter((x) => x !== t))
  }

  // Sync platforms when user changes project type — only if user hasn't
  // already customised platforms (i.e. they still match a previous type's
  // defaults). Avoids stomping their explicit choices.
  function selectProjectType(key: string) {
    setProjectTypeKey(key)
    const next = defaults.projectTypes.find((p) => p.key === key)
    if (!next) return
    const prev = defaults.projectTypes.find((p) => p.key === projectTypeKey)
    const prevSurfaces = prev ? surfacesFromLegacyPlatforms(prev.platforms) : []
    const platformsUnchanged = prev && prevSurfaces.length === form.targetPlatform.length && prevSurfaces.every((x) => form.targetPlatform.includes(x))
    const techUnchanged      = prev && prev.techHints.length === tech.length && prev.techHints.every((x) => tech.includes(x))
    if (platformsUnchanged) setForm(f => ({ ...f, targetPlatform: surfacesFromLegacyPlatforms(next.platforms) }))
    if (techUnchanged)      setTech(next.techHints)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    setErrorMsg(null)

    if (!name.trim() || name.trim().length < 2) {
      setErrorMsg("Give your project a name (at least 2 characters).")
      return
    }
    if (form.targetPlatform.length === 0) {
      setErrorMsg("Pick at least one thing you're building (web app, iOS app, extension…).")
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/promote`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name:            name.trim(),
          projectType:     selectedType?.label ?? null,
          techStack:       tech,
          designDirection: designDirection.trim() || null,
          founderNotes:    founderNotes.trim() || null,
          // Project setup (lib/project-brief) — validated by the route.
          ...form,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json?.error ?? `Promotion failed (${res.status})`)
      }
      const projectId = json?.project?.id
      if (projectId) {
        router.push(`/app/projects/${projectId}/overview?from=validation`)
      } else {
        router.push("/app/projects")
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Promotion failed")
      setSubmitting(false)
    }
  }

  return (
    <div className="app-page-body flex h-full flex-col overflow-hidden bg-background">
      {/* ── Top bar ───────────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href={`/app/ideas/${ideaId}`}
            aria-label="Back to validation report"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-[14px] font-semibold text-foreground">Build this idea</h1>
            <p className="hidden truncate text-[11.5px] text-muted-foreground sm:block">
              Confirm a few details and we&apos;ll create the full project blueprint
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary/10 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide text-primary">
          <Sparkles className="h-3 w-3" />
          <span className="hidden sm:inline">{tier === "full" ? "Full report" : "Quick check"} validated</span>
          <span className="sm:hidden">Validated</span>
        </span>
      </div>

      {/* ── Body (scrolls; a block, so no card is ever squeezed) ─────── */}
      <div className="flex-1 overflow-y-auto">
        <form id="build-idea-form" onSubmit={onSubmit} className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
          <ValidationSummaryCard highlights={defaults.highlights} />

          <BriefCard title="Your project" hint="The name, the shape it takes and what it ships as. Picking a shape fills in what it ships as — change either.">
            <div>
              <FieldLabel hint="Shown in your sidebar. You can rename it any time.">Project name</FieldLabel>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="h-9 text-[13px]" />
            </div>
            <div>
              <FieldLabel>One-line summary</FieldLabel>
              <Input
                value={form.oneLineSummary}
                maxLength={300}
                onChange={(e) => onFormChange({ ...form, oneLineSummary: e.target.value })}
                placeholder="What it is and who it is for, in one sentence"
                className="h-9 text-[13px]"
              />
            </div>
            {defaults.projectTypes.length > 0 && (
              <div>
                <FieldLabel hint={`The ${defaults.projectTypes.length === 1 ? "best fit" : `${defaults.projectTypes.length} best fits`} for what the validation found.`}>Project shape</FieldLabel>
                <div role="radiogroup" aria-label="Project shape" className="flex flex-col gap-2">
                  {defaults.projectTypes.map((opt, idx) => {
                    const selected = projectTypeKey === opt.key
                    return (
                      <label
                        key={opt.key}
                        className={cn(
                          "block cursor-pointer rounded-xl border p-3.5 transition-colors sm:p-4",
                          selected ? "border-primary bg-primary/5" : "border-border bg-background hover:border-foreground/25",
                        )}
                      >
                        <input
                          type="radio"
                          name="projectType"
                          value={opt.key}
                          checked={selected}
                          onChange={() => selectProjectType(opt.key)}
                          className="sr-only"
                        />
                        <div className="flex items-start gap-3">
                          <span
                            aria-hidden
                            className={cn(
                              "mt-0.5 h-4 w-4 shrink-0 rounded-full border bg-card transition-all",
                              selected ? "border-[5px] border-primary" : "border-border",
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[13.5px] font-semibold text-foreground">{opt.label}</span>
                              {idx === 0 && (
                                <span className="rounded-full bg-primary px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-primary-foreground">
                                  Recommended
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{opt.reason}</p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {opt.platforms.map((p) => (
                                <span key={p} className="rounded-md border border-border bg-card px-1.5 py-0.5 text-[10.5px] text-muted-foreground">{p}</span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}
            <div>
              <FieldLabel hint={SURFACE_HINT}>What it ships as</FieldLabel>
              <ProductSurfacePicker value={form.targetPlatform} onChange={(v) => onFormChange({ ...form, targetPlatform: v })} />
            </div>
          </BriefCard>

          {/* The founder's decisions — features, market, team, budget, rules… */}
          <ProjectBriefEditor value={form} onChange={onFormChange} busy={extracting} showIdentity={false} />

          <BriefCard title="Technical direction" hint="Preferences, not orders: the plan can pick something else when the findings point to a better fit.">
            <div>
              <FieldLabel>Tech stack hints</FieldLabel>
              {tech.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {tech.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-md border border-border bg-background py-1 pl-2.5 pr-1 text-[12px] text-foreground">
                      {t}
                      <button
                        type="button"
                        onClick={() => removeTech(t)}
                        aria-label={`Remove ${t}`}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2">
                <Input
                  value={techInput}
                  placeholder="e.g. Next.js, PostgreSQL, Stripe"
                  onChange={(e) => setTechInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTech() } }}
                  className="h-9 flex-1 text-[13px]"
                />
                <button type="button" className="btn-std" onClick={addTech} disabled={!techInput.trim()}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>
            <div>
              <FieldLabel hint="One sentence the design generator treats as its north star.">Design direction</FieldLabel>
              <Textarea value={designDirection} onChange={(e) => setDesignDir(e.target.value)} rows={2} maxLength={500} className="text-[13px]" />
            </div>
          </BriefCard>

          <BriefCard title="Notes for the AI" hint="Context every AI step on this project reads. Prefilled from the validation — edit freely or leave it.">
            <Textarea value={founderNotes} onChange={(e) => setFounderNotes(e.target.value)} rows={5} maxLength={4000} className="text-[13px] leading-relaxed" />
          </BriefCard>

          {errorMsg && (
            <div role="alert" className="rounded-xl border border-[color-mix(in_srgb,var(--destructive)_35%,transparent)] bg-[color-mix(in_srgb,var(--destructive)_8%,transparent)] px-4 py-3 text-[13px] leading-relaxed text-[var(--destructive)]">
              {errorMsg}
            </div>
          )}
        </form>
      </div>

      {/* ── Footer — the one action ──────────────────────────────────── */}
      <div className="shrink-0 border-t border-border bg-card px-4 py-3 sm:px-6">
        <div className="mx-auto flex w-full max-w-[760px] items-center justify-between gap-4">
          <p className="hidden text-[12px] leading-snug text-muted-foreground sm:block">
            Your validation findings flow into Architecture, Features, Phases, Pricing and Outreach.
          </p>
          <button type="submit" form="build-idea-form" className="btn-std w-full justify-center sm:w-auto" disabled={submitting}>
            {submitting ? (
              <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Creating the project…</>
            ) : (
              <>Build project blueprint <ArrowRight className="h-3.5 w-3.5" /></>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Sub-components ─────────────────────────────────────────────────────────

const VERDICT_WORDS: Record<string, string> = {
  BUILD_NOW: "Build now", BUILD_WITH_PIVOT: "Build with a pivot", RECONSIDER: "Reconsider", DO_NOT_BUILD: "Don't build",
}

function ValidationSummaryCard({ highlights }: { highlights: BuildDefaults["highlights"] }) {
  const verdict = highlights.find((h) => h.label === "Verdict")
  const verdictKey = verdict?.value.split(" ")[0] ?? ""
  const tone = verdict ? VERDICT_TONE[verdictKey] : undefined
  // "BUILD_WITH_PIVOT · 67/100" → "Build with a pivot · 67/100"
  const verdictText = verdict ? verdict.value.replace(verdictKey, VERDICT_WORDS[verdictKey] ?? verdictKey.replace(/_/g, " ")) : ""
  const rows = highlights.filter((h) => h.label !== "Verdict")

  return (
    <section className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-primary" />
          <h2 className="text-[13.5px] font-bold text-foreground">What the validation found</h2>
        </div>
        {verdict && (
          <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", tone ?? "bg-muted text-foreground")}>
            {verdictText}
          </span>
        )}
      </div>
      {rows.length > 0 ? (
        <dl className="flex flex-col gap-2.5 px-4 py-3.5 sm:px-5">
          {rows.map((h) => (
            <div key={h.label} className="grid gap-0.5 sm:grid-cols-[130px_1fr] sm:gap-4">
              <dt className="text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground sm:pt-0.5">{h.label}</dt>
              <dd className={cn("text-[13px] leading-relaxed text-foreground", h.emphasis && "font-semibold")}>{h.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="px-4 py-3.5 text-[12.5px] text-muted-foreground sm:px-5">
          The findings are still coming in — what is finished so far is used, nothing is guessed.
        </p>
      )}
    </section>
  )
}
