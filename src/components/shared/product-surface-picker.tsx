"use client"

/**
 * "What are you building?" — chips for the surfaces a product ships as, plus
 * the founder's own words. See lib/platforms/product-surfaces.ts for why the
 * answer matters (it decides which platform rules the plan follows).
 */

import { useState } from "react"
import { ChevronDown, Plus, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { ALL_SURFACES, PRIMARY_SURFACES, SURFACE_GROUPS, surfaceFromText } from "@/lib/platforms/product-surfaces"

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        "rounded-full border px-3 py-1.5 text-[12.5px] transition-colors " +
        (on
          ? "border-primary bg-primary/10 font-semibold text-primary"
          : "border-border bg-card text-foreground hover:border-primary/40")
      }
    >
      {label}
    </button>
  )
}

export function ProductSurfacePicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const [showAll, setShowAll] = useState(false)
  const [draft, setDraft] = useState("")

  const has = (s: string) => value.some(v => same(v, s))
  const toggle = (s: string) => onChange(has(s) ? value.filter(v => !same(v, s)) : [...value, s])
  const add = () => {
    const s = surfaceFromText(draft)
    if (s && !has(s)) onChange([...value, s])
    setDraft("")
  }

  const custom = value.filter(v => !ALL_SURFACES.some(o => same(o, v)))
  // Collapsed, a chosen option from outside the primary row still shows.
  const visible = [...PRIMARY_SURFACES, ...ALL_SURFACES.filter(o => !PRIMARY_SURFACES.includes(o) && has(o))]

  return (
    <div className="flex flex-col gap-3">
      {showAll ? (
        SURFACE_GROUPS.map(g => (
          <div key={g.group} className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{g.group}</span>
            <div className="flex flex-wrap gap-2">
              {g.options.map(o => <Chip key={o} label={o} on={has(o)} onClick={() => toggle(o)} />)}
            </div>
          </div>
        ))
      ) : (
        <div className="flex flex-wrap gap-2">
          {visible.map(o => <Chip key={o} label={o} on={has(o)} onClick={() => toggle(o)} />)}
        </div>
      )}

      {custom.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {custom.map(c => (
            <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-primary bg-primary/10 py-1.5 pl-3 pr-2 text-[12.5px] font-semibold text-primary">
              {c}
              <button type="button" aria-label={`Remove ${c}`} onClick={() => toggle(c)} className="rounded-full p-0.5 hover:bg-primary/15">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* On a phone the box takes its own line; the buttons sit under it. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add() } }}
          placeholder="Something else? e.g. Tally plugin, Smart TV app"
          aria-label="Add another product type"
          className="h-9 w-full text-[13px] sm:flex-1"
        />
        <div className="flex items-center gap-3">
        <button type="button" className="btn-std" onClick={add} disabled={!draft.trim()}>
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(v => !v)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {showAll ? "Fewer options" : "More options"}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAll ? "rotate-180" : ""}`} />
        </button>
        </div>
      </div>
    </div>
  )
}
