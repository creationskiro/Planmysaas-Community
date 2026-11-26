"use client"

/**
 * The whole project brief — every decision the blueprint is built on that a
 * validation report does not answer. Used by Project setup (when a validated
 * idea becomes a project) and by the Project brief page afterwards.
 */

import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProductSurfacePicker } from "@/components/shared/product-surface-picker"
import type { BriefFormValue } from "@/lib/project-brief/form"
import { BuildContextFields, FieldLabel, ListEditor } from "./fields"

/** One group of the form. Exported so pages that host the editor (Build this
 *  idea) lay their own groups out the same way. */
export function BriefCard({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h2 className="text-[13.5px] font-bold text-foreground">{title}</h2>
        {hint && <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

export const SURFACE_HINT = "Pick everything it ships as, or type your own. This decides the platform rules the plan follows — Apple's design for iOS and Mac apps, popup screens for extensions, Shopify's rules for Shopify apps."

export function ProjectBriefEditor({ value, onChange, busy, showIdentity = true }: {
  value: BriefFormValue
  onChange: (next: BriefFormValue) => void
  /** Fields still being read from the founder's idea text. */
  busy?: boolean
  /** The "What are you building?" group. A host that asks it alongside its own
   *  project fields (Build this idea) turns it off, so it is never asked twice. */
  showIdentity?: boolean
}) {
  const set = <K extends keyof BriefFormValue>(k: K, v: BriefFormValue[K]) => onChange({ ...value, [k]: v })
  const reading = busy ? " Reading your idea…" : ""

  return (
    <div className="flex flex-col gap-4">
      {showIdentity && (
        <BriefCard title="What are you building?" hint={SURFACE_HINT}>
          <ProductSurfacePicker value={value.targetPlatform} onChange={v => set("targetPlatform", v)} />
          <div>
            <FieldLabel>One-line summary</FieldLabel>
            <Input value={value.oneLineSummary} maxLength={300} onChange={e => set("oneLineSummary", e.target.value)}
              placeholder="What it is and who it is for, in one sentence" className="h-9 text-[13px]" />
          </div>
        </BriefCard>
      )}

      <BriefCard title="Features" hint={`Everything you want it to do. The plan covers all of them — must-haves ship first, the rest in later releases.${reading}`}>
        <div>
          <FieldLabel>Must-have</FieldLabel>
          <ListEditor value={value.keyFeatures} onChange={v => set("keyFeatures", v)} placeholder="Add a feature (Enter)"
            emptyNote={busy ? "Reading your idea…" : "None yet — add the features you want, one per line."} />
        </div>
        <div>
          <FieldLabel>Later / nice to have</FieldLabel>
          <ListEditor value={value.advancedFeatures} onChange={v => set("advancedFeatures", v)} placeholder="Add a later feature (Enter)" />
        </div>
      </BriefCard>

      <BriefCard title="Customers and market" hint="Who pays, how, and where. The market sets the currency, the payment provider and the data-protection law the plan follows.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel>Primary audience</FieldLabel>
            <Textarea value={value.targetAudience} rows={2} onChange={e => set("targetAudience", e.target.value)} className="text-[13px]" />
          </div>
          <div>
            <FieldLabel>Business model</FieldLabel>
            <Textarea value={value.businessModel} rows={2} onChange={e => set("businessModel", e.target.value)} className="text-[13px]" />
          </div>
        </div>
        <div>
          <FieldLabel hint="The first place it sells; add where it expands next, e.g. “Poland, later Central and Eastern Europe”.">Primary market</FieldLabel>
          <Input value={value.geoMarket} onChange={e => set("geoMarket", e.target.value)} placeholder="e.g. Global, United States, Germany" className="h-9 text-[13px]" />
        </div>
      </BriefCard>

      <BriefCard title="How it gets built" hint="Team, budget, timeline, languages, sign-in and brand — the plan sizes itself to these instead of assuming.">
        <BuildContextFields value={value.brief} onChange={v => set("brief", v)} market={value.geoMarket} />
      </BriefCard>

      <BriefCard title="Connections and what you already have" hint="Named tools the app must connect to get their official rules read and followed.">
        <div>
          <FieldLabel>Must integrate with</FieldLabel>
          <ListEditor value={value.integrations} onChange={v => set("integrations", v)} placeholder="e.g. Google Calendar, WhatsApp, Stripe" />
        </div>
        <div>
          <FieldLabel>Already have</FieldLabel>
          <Textarea value={value.existingAssets} rows={2} onChange={e => set("existingAssets", e.target.value)}
            placeholder="An audience, customers to migrate, data to import, existing code…" className="text-[13px]" />
        </div>
      </BriefCard>

      <BriefCard title="Your rules and goal" hint="Founder rules override every default in the plan; never-do items are kept out of it.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel>Founder rules</FieldLabel>
            <Textarea value={value.founderRules} rows={3} onChange={e => set("founderRules", e.target.value)}
              placeholder="One per line, e.g. Bookings must work offline" className="text-[13px]" />
          </div>
          <div>
            <FieldLabel>Never do</FieldLabel>
            <Textarea value={value.antiGoals} rows={3} onChange={e => set("antiGoals", e.target.value)}
              placeholder="One per line, e.g. No marketplace of clinics" className="text-[13px]" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel>Goal</FieldLabel>
            <Input value={value.productGoal} onChange={e => set("productGoal", e.target.value)} placeholder="e.g. 10 paying clinics in 90 days" className="h-9 text-[13px]" />
          </div>
          <div>
            <FieldLabel>Success looks like</FieldLabel>
            <Textarea value={value.successCriteria} rows={2} onChange={e => set("successCriteria", e.target.value)} placeholder="e.g. 70% of bookings made online" className="text-[13px]" />
          </div>
        </div>
      </BriefCard>
    </div>
  )
}
