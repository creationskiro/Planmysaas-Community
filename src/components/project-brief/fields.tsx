"use client"

/**
 * Building blocks of the project brief forms (lib/project-brief): chips, a
 * list editor, and the build-context fields — team, budget, timeline, launch
 * date, languages, currency, sign-in and brand.
 */

import { useState } from "react"
import { Plus, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  BUDGETS, BUILDERS, LANGUAGE_SUGGESTIONS, SIGN_IN_OPTIONS, TEAM_SIZES, TIMELINES,
  marketFacts, type ProjectBrief,
} from "@/lib/project-brief/brief"

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        "rounded-full border px-3 py-1.5 text-[12.5px] transition-colors " +
        (on ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border bg-card text-foreground hover:border-primary/40")
      }
    >
      {label}
    </button>
  )
}

export function FieldLabel({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-1.5">
      <div className="text-[12px] font-semibold text-foreground">{children}</div>
      {hint && <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** One choice from a row of chips; clicking the chosen one clears it. */
export function SingleChips({ options, value, onChange }: {
  options: ReadonlyArray<{ value: string; label: string }>
  value: string | undefined
  onChange: (v: string | undefined) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(o => <Chip key={o.value} label={o.label} on={value === o.value} onClick={() => onChange(value === o.value ? undefined : o.value)} />)}
    </div>
  )
}

/** Several choices, plus the founder's own entries. */
export function MultiChips({ options, value, onChange, addPlaceholder }: {
  options: readonly string[]
  value: string[]
  onChange: (v: string[]) => void
  addPlaceholder?: string
}) {
  const [draft, setDraft] = useState("")
  const has = (s: string) => value.some(v => same(v, s))
  const toggle = (s: string) => onChange(has(s) ? value.filter(v => !same(v, s)) : [...value, s])
  const custom = value.filter(v => !options.some(o => same(o, v)))
  const add = () => {
    const t = draft.replace(/\s+/g, " ").trim().slice(0, 60)
    if (t && !has(t)) onChange([...value, t])
    setDraft("")
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {options.map(o => <Chip key={o} label={o} on={has(o)} onClick={() => toggle(o)} />)}
        {custom.map(c => <Chip key={c} label={`${c} ×`} on onClick={() => toggle(c)} />)}
      </div>
      {addPlaceholder && (
        <div className="flex items-center gap-2">
          <Input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add() } }}
            placeholder={addPlaceholder}
            aria-label={addPlaceholder}
            className="h-9 max-w-xs text-[13px]"
          />
          <button type="button" className="btn-std" onClick={add} disabled={!draft.trim()}>
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
      )}
    </div>
  )
}

/** An editable list of short lines — features, integrations. */
export function ListEditor({ value, onChange, placeholder, emptyNote }: {
  value: string[]
  onChange: (v: string[]) => void
  placeholder: string
  emptyNote?: string
}) {
  const [draft, setDraft] = useState("")
  const add = () => {
    const items = draft.split(/\n|;/).map(t => t.replace(/^[-*•\d.)\s]+/, "").replace(/\s+/g, " ").trim().slice(0, 200)).filter(Boolean)
    const next = [...value]
    for (const t of items) if (!next.some(v => same(v, t))) next.push(t)
    onChange(next)
    setDraft("")
  }
  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {value.map((v, i) => (
            <li key={`${v}-${i}`} className="flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-[13px] text-foreground">
              <span className="flex-1 leading-relaxed">{v}</span>
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((_, j) => j !== i))}
                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : emptyNote ? (
        <p className="text-[12px] text-muted-foreground">{emptyNote}</p>
      ) : null}
      <div className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add() } }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="h-9 flex-1 text-[13px]"
        />
        <button type="button" className="btn-std" onClick={add} disabled={!draft.trim()}>
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>
    </div>
  )
}

/**
 * Team, budget, timeline, launch date, languages, currency, sign-in and
 * brand. `market` (the primary market text) suggests the currency and
 * languages until the founder sets their own.
 */
export function BuildContextFields({ value, onChange, market }: {
  value: ProjectBrief
  onChange: (v: ProjectBrief) => void
  market?: string
}) {
  const set = (patch: Partial<ProjectBrief>) => onChange({ ...value, ...patch })
  const known = marketFacts(market)
  const languages = value.languages ?? []
  const brand = value.brand ?? {}
  const colors = brand.colors ?? []

  return (
    <div className="flex flex-col gap-5">
      <div>
        <FieldLabel hint="Who builds it changes the whole plan — a solo founder with AI tools and an in-house team get different phases, stacks and instructions.">Team</FieldLabel>
        <div className="flex flex-col gap-2">
          <SingleChips options={TEAM_SIZES.map(t => ({ value: t, label: t }))} value={value.team?.size}
            onChange={size => set({ team: { ...value.team, size } })} />
          <MultiChips options={BUILDERS} value={value.team?.builders ?? []}
            onChange={builders => set({ team: { ...value.team, builders } })} />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <FieldLabel hint="What you can spend to build the first release (USD).">Budget</FieldLabel>
          <SingleChips options={BUDGETS} value={value.budget} onChange={b => set({ budget: b as ProjectBrief["budget"] })} />
        </div>
        <div>
          <FieldLabel hint="When the first release should be live.">Timeline</FieldLabel>
          <SingleChips options={TIMELINES} value={value.timeline} onChange={t => set({ timeline: t as ProjectBrief["timeline"] })} />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <FieldLabel hint="Optional — a date you are working towards.">Launch by</FieldLabel>
          <Input type="date" value={value.launchBy ?? ""} onChange={e => set({ launchBy: e.target.value || undefined })} className="h-9 max-w-[220px] text-[13px]" />
        </div>
        <div>
          <FieldLabel hint={known ? `Usually ${known.currency} for ${known.name}.` : "The currency your prices are in, e.g. USD, EUR, GBP."}>Currency</FieldLabel>
          <Input value={value.currency ?? ""} placeholder={known?.currency ?? "USD"} maxLength={3}
            onChange={e => set({ currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") || undefined })}
            className="h-9 max-w-[120px] text-[13px] uppercase" aria-label="Currency code" />
        </div>
      </div>

      <div>
        <FieldLabel hint={known && !value.languages?.length ? `For ${known.name}: ${known.languages.join(", ")}. Pick every language the app, emails and notifications must speak.` : "Every language the app, emails and notifications must speak."}>Languages</FieldLabel>
        <MultiChips options={[...new Set([...(known?.languages ?? []), ...LANGUAGE_SUGGESTIONS])]} value={languages}
          onChange={l => set({ languages: l })} addPlaceholder="Another language" />
      </div>

      <div>
        <FieldLabel hint="How your customers sign in. Each provider brings its own rules (Google and Apple, for example, require in-app account deletion).">Sign-in</FieldLabel>
        <MultiChips options={SIGN_IN_OPTIONS} value={value.signIn ?? []} onChange={s => set({ signIn: s })} />
      </div>

      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-[12px] font-semibold text-foreground">
          <input type="checkbox" checked={!!brand.hasBrand} onChange={e => set({ brand: e.target.checked ? { ...brand, hasBrand: true } : undefined })}
            className="h-4 w-4 accent-[var(--brand)]" />
          We already have a brand (colours, logo, domain)
        </label>
        {brand.hasBrand && (
          <div className="grid gap-4 rounded-lg border border-border bg-background p-4 sm:grid-cols-2">
            <div>
              <FieldLabel hint="Hex codes; the first becomes the primary colour.">Brand colours</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                {[0, 1, 2].map(i => (
                  <div key={i} className="flex items-center gap-1.5">
                    <span aria-hidden className="h-6 w-6 rounded border border-border" style={{ background: /^#[0-9a-f]{6}$/i.test(colors[i] ?? "") ? colors[i] : "transparent" }} />
                    <Input value={colors[i] ?? ""} placeholder={i === 0 ? "#1F6FEB" : "optional"} maxLength={7}
                      onChange={e => { const next = [...colors]; next[i] = e.target.value.trim(); set({ brand: { ...brand, colors: next.filter(Boolean) } }) }}
                      className="h-8 w-[96px] font-mono text-[12px]" aria-label={`Brand colour ${i + 1}`} />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <div>
                <FieldLabel>Domain</FieldLabel>
                <Input value={brand.domain ?? ""} placeholder="e.g. glowbook.pl" onChange={e => set({ brand: { ...brand, domain: e.target.value } })} className="h-9 text-[13px]" />
              </div>
              <div>
                <FieldLabel>Logo URL</FieldLabel>
                <Input value={brand.logoUrl ?? ""} placeholder="https://…" onChange={e => set({ brand: { ...brand, logoUrl: e.target.value } })} className="h-9 text-[13px]" />
              </div>
            </div>
            <div className="sm:col-span-2">
              <FieldLabel>Anything else about the brand</FieldLabel>
              <Textarea value={brand.notes ?? ""} rows={2} placeholder="e.g. calm, premium; never use red"
                onChange={e => set({ brand: { ...brand, notes: e.target.value } })} className="text-[13px]" />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
