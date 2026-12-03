"use client"

/**
 * Smart intake client
 * ───────────────────────────────────────────────────────────────────────────
 * Server has already run the AI analyzer (intake-analyzer.ts) and passed
 * mustAsk/niceToHave + an idea recap. This client renders only the
 * questions the analyzer flagged — if it flagged none, the user sees a
 * clean "Validate now" CTA instead of a forced 5-step form.
 *
 * Tone target: feels like ChatGPT understood the idea AND only asks when
 * something is genuinely unclear.
 */

import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft, ArrowRight, Loader2, Sparkles, ChevronDown, ChevronRight,
} from "lucide-react"
import type {
  IntakeAnswers,
  IntakeBudget,
  IntakeGeography,
  IntakeStepKey,
  IntakeTargetUserType,
  IntakeTimeline,
} from "@/lib/idea-validation/types"

const ACCENT = "#FF7A00"
const ACCENT_DARK = "#E86E00"

interface Props {
  ideaId: string
  rawInput: string
  initialAnswers: IntakeAnswers
  initialStatus: string
  ideaRecap: string
  mustAsk: IntakeStepKey[]
  niceToHave: IntakeStepKey[]
}

export function IntakeClient({
  ideaId,
  rawInput,
  initialAnswers,
  ideaRecap,
  mustAsk,
  niceToHave,
}: Props) {
  const router = useRouter()
  const [answers, setAnswers] = useState<IntakeAnswers>(initialAnswers)
  const [optionalOpen, setOptionalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The set of step keys actually rendered in the form. mustAsk renders
  // at the top, niceToHave inside a collapsible "Add more context".
  const askingNothing = mustAsk.length === 0

  // Required-fill check — for mustAsk steps, the user has to provide
  // SOMETHING (or explicitly skip via the dedicated skip link). The button
  // never blocks though — UX: confirm before validate if user truly skipped.
  const allMustAskAnswered = useMemo(() => {
    return mustAsk.every((step) => isStepAnswered(step, answers))
  }, [mustAsk, answers])

  async function persistAndContinue(skip: boolean) {
    setError(null)
    setSaving(true)
    try {
      // 1. Save current answers (or skip → empty patch). Server merges with
      //    existing intake. ?finalize=true advances status to "intake_complete".
      const body: Partial<IntakeAnswers> = skip ? {} : pickAnsweredFields(answers, [...mustAsk, ...niceToHave])
      const res = await fetch(`/api/ideas/${ideaId}/intake?finalize=true`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setError(j?.error ?? "Couldn't save — try again.")
        setSaving(false)
        return
      }

      // 2. Auto-fire the validation run. User clicked "Validate idea" —
      //    they don't want a second "Run" button on the next page. If this
      //    POST fails (insufficient credits, daily limit, etc.) we still
      //    navigate but the report viewer will show the pre-run CTA as a
      //    fallback so the founder isn't stuck.
      // The run is NOT started here any more. It used to fire the moment intake
      // was saved, which meant the founder paid for thirty sections before
      // anyone had checked that we had read the idea correctly — and a
      // misreading is not visible until the verdict, because every section is
      // internally consistent with the same mistake. The understanding step
      // starts the run once the founder confirms the reading.
      router.push(`/app/ideas/${ideaId}/understanding`)
    } catch {
      setError("Network error — try again.")
      setSaving(false)
    }
  }

  return (
    // app-page-body owns scroll — parent app shell is overflow:hidden so
    // intake forms (especially with optional sections expanded) need their
    // own scroll context.
    <div className="app-page-body" style={{ height: "100%" }}>
    <div
      style={{
        maxWidth: 720,
        margin: "0 auto",
        padding: "32px 20px 80px",
        width: "100%",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 20,
        }}
      >
        <Link
          href="/app/ideas"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontSize: 12,
            color: "var(--muted-fg)",
            textDecoration: "none",
            fontWeight: 500,
          }}
        >
          <ArrowLeft style={{ width: 13, height: 13 }} />
          Back to Ideas
        </Link>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--muted-fg)",
            letterSpacing: "0.05em",
            textTransform: "uppercase",
          }}
        >
          {askingNothing
            ? "Ready to validate"
            : `${mustAsk.length} quick ${mustAsk.length === 1 ? "question" : "questions"}`}
        </div>
      </div>

      {/* Idea recap card — what the AI understood */}
      <div
        style={{
          padding: "16px 20px",
          background: `linear-gradient(135deg, rgba(255,122,0,0.06), rgba(255,154,53,0.03))`,
          border: `1px solid ${ACCENT}30`,
          borderRadius: 12,
          marginBottom: 22,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 10,
            fontWeight: 700,
            color: ACCENT,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            marginBottom: 8,
          }}
        >
          <Sparkles style={{ width: 12, height: 12 }} />
          {ideaRecap ? "Got it" : "Your idea"}
        </div>
        <p
          style={{
            fontSize: 14.5,
            color: "var(--fg)",
            lineHeight: 1.6,
            margin: 0,
            fontWeight: ideaRecap ? 500 : 400,
          }}
        >
          {ideaRecap || (rawInput.length > 220 ? rawInput.slice(0, 220) + "…" : rawInput)}
        </p>
        {ideaRecap && (
          <p
            style={{
              fontSize: 12,
              color: "var(--muted-fg)",
              lineHeight: 1.5,
              margin: "8px 0 0",
              fontStyle: "italic",
            }}
          >
            {rawInput.length > 220 ? rawInput.slice(0, 220) + "…" : rawInput}
          </p>
        )}
      </div>

      {/* Either: clean "validate now" view, OR the question forms */}
      {askingNothing ? (
        <NothingToAskView
          saving={saving}
          onContinue={() => persistAndContinue(false)}
          onAddOptional={() => setOptionalOpen(true)}
          niceToHaveCount={niceToHave.length}
        />
      ) : (
        <>
          <h1
            style={{
              fontSize: 18,
              fontWeight: 700,
              color: "var(--fg)",
              letterSpacing: "-0.015em",
              marginBottom: 6,
            }}
          >
            Just need a bit more context
          </h1>
          <p
            style={{
              fontSize: 12.5,
              color: "var(--muted-fg)",
              lineHeight: 1.55,
              marginBottom: 18,
            }}
          >
            These help the report be specific to your situation. Skip any if
            you&apos;re not sure — we&apos;ll mark confidence accordingly.
          </p>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
              marginBottom: 18,
            }}
          >
            {mustAsk.map((step) => (
              <StepBlock
                key={step}
                step={step}
                answers={answers}
                setAnswers={setAnswers}
              />
            ))}
          </div>
        </>
      )}

      {/* Optional context — collapsible */}
      {niceToHave.length > 0 && (askingNothing ? optionalOpen : true) && (
        <OptionalSection
          open={askingNothing ? true : optionalOpen}
          onToggle={() => setOptionalOpen((o) => !o)}
          steps={niceToHave}
          answers={answers}
          setAnswers={setAnswers}
        />
      )}
      {!askingNothing && niceToHave.length > 0 && !optionalOpen && (
        <button
          type="button"
          onClick={() => setOptionalOpen(true)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "none",
            border: "none",
            color: "var(--muted-fg)",
            fontSize: 12.5,
            cursor: "pointer",
            padding: "8px 0 12px",
          }}
        >
          <ChevronRight style={{ width: 13, height: 13 }} />
          Add more context (optional, +{niceToHave.length})
        </button>
      )}

      {error && (
        <p
          style={{
            fontSize: 12,
            color: "#ef4444",
            fontWeight: 500,
            marginBottom: 12,
          }}
        >
          {error}
        </p>
      )}

      {/* Action — only show outside the askingNothing path because that path
          owns its own primary CTA */}
      {!askingNothing && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginTop: 16,
          }}
        >
          <button
            type="button"
            onClick={() => persistAndContinue(true)}
            disabled={saving}
            style={{
              padding: "10px 14px",
              borderRadius: 9,
              border: `1px solid var(--border)`,
              background: "transparent",
              color: "var(--muted-fg)",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            Skip and validate
          </button>
          <button className="btn-std"
            type="button"
            onClick={() => persistAndContinue(false)}
            disabled={saving || !allMustAskAnswered}
            style={{
              padding: "11px 20px",
              fontSize: 13,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 7 }}
          >
            {saving ? (
              <>
                <Loader2
                  style={{ width: 13, height: 13, animation: "spin 1s linear infinite" }}
                />
                Saving…
              </>
            ) : (
              <>
                Save &amp; validate
                <ArrowRight style={{ width: 13, height: 13 }} />
              </>
            )}
          </button>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
    </div>
  )
}

// ── "Nothing to ask" view — primary CTA when AI inferred everything ─────

function NothingToAskView({
  saving,
  onContinue,
  onAddOptional,
  niceToHaveCount,
}: {
  saving: boolean
  onContinue: () => void
  onAddOptional: () => void
  niceToHaveCount: number
}) {
  return (
    <div
      style={{
        padding: "26px 28px",
        borderRadius: 14,
        background: "var(--card)",
        border: "1px solid var(--border)",
        marginBottom: 18,
      }}
    >
      <h1
        style={{
          fontSize: 18,
          fontWeight: 700,
          color: "var(--fg)",
          letterSpacing: "-0.015em",
          marginBottom: 6,
        }}
      >
        We have what we need
      </h1>
      <p
        style={{
          fontSize: 13,
          color: "var(--muted-fg)",
          lineHeight: 1.55,
          marginBottom: 18,
        }}
      >
        Your idea has enough context for the validation report. Skip the
        questions and run the report now.
      </p>
      <div
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={onContinue}
          disabled={saving}
          style={{
            padding: "11px 22px",
            borderRadius: 999,
            background: saving ? "rgba(255,122,0,0.05)" : "transparent",
            color: ACCENT,
            border: `1px solid rgba(255,122,0,${saving ? 0.20 : 0.40})`,
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: "-0.005em",
            cursor: saving ? "not-allowed" : "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            transition: "background-color 200ms, border-color 200ms",
          }}
          onMouseEnter={(e) => {
            if (!saving) {
              e.currentTarget.style.background = "rgba(255,122,0,0.12)"
              e.currentTarget.style.borderColor = "rgba(255,122,0,0.55)"
            }
          }}
          onMouseLeave={(e) => {
            if (!saving) {
              e.currentTarget.style.background = "transparent"
              e.currentTarget.style.borderColor = "rgba(255,122,0,0.40)"
            }
          }}
        >
          {saving ? (
            <>
              <Loader2
                style={{ width: 13, height: 13, animation: "spin 1s linear infinite" }}
              />
              Continuing…
            </>
          ) : (
            <>
              Validate idea
              <ArrowRight style={{ width: 13, height: 13 }} />
            </>
          )}
        </button>
        {niceToHaveCount > 0 && (
          <button
            type="button"
            onClick={onAddOptional}
            style={{
              padding: "11px 16px",
              borderRadius: 9,
              border: `1px solid var(--border)`,
              background: "transparent",
              color: "var(--muted-fg)",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Add more context (optional)
          </button>
        )}
      </div>
    </div>
  )
}

// ── Optional collapsible section for niceToHave steps ────────────────────

function OptionalSection({
  open,
  onToggle,
  steps,
  answers,
  setAnswers,
}: {
  open: boolean
  onToggle: () => void
  steps: IntakeStepKey[]
  answers: IntakeAnswers
  setAnswers: (a: IntakeAnswers) => void
}) {
  return (
    <div style={{ marginTop: 4 }}>
      <button
        type="button"
        onClick={onToggle}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          background: "none",
          border: "none",
          color: "var(--muted-fg)",
          fontSize: 12.5,
          cursor: "pointer",
          padding: "8px 0",
          fontWeight: 600,
        }}
      >
        {open
          ? <ChevronDown style={{ width: 13, height: 13 }} />
          : <ChevronRight style={{ width: 13, height: 13 }} />}
        {open ? "Optional context" : `Add more context (optional, +${steps.length})`}
      </button>
      {open && (
        <div
          style={{
            padding: "14px 18px",
            background: "var(--card)",
            border: "1px dashed var(--border)",
            borderRadius: 12,
            display: "flex",
            flexDirection: "column",
            gap: 14,
            marginTop: 6,
            marginBottom: 14,
          }}
        >
          {steps.map((step) => (
            <StepBlock
              key={step}
              step={step}
              answers={answers}
              setAnswers={setAnswers}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Single step renderer ─────────────────────────────────────────────────

function StepBlock({
  step,
  answers,
  setAnswers,
}: {
  step: IntakeStepKey
  answers: IntakeAnswers
  setAnswers: (a: IntakeAnswers) => void
}) {
  switch (step) {
    case "targetUser":      return <TargetUserStep   answers={answers} setAnswers={setAnswers} />
    case "geography":       return <GeographyStep    answers={answers} setAnswers={setAnswers} />
    case "founderAdvantage":return <FounderAdvStep   answers={answers} setAnswers={setAnswers} />
    case "budgetTimeline":  return <BudgetTimelineStep answers={answers} setAnswers={setAnswers} />
    case "competitorWatch": return <CompetitorStep   answers={answers} setAnswers={setAnswers} />
  }
}

// ── Step components ──────────────────────────────────────────────────────

function TargetUserStep({
  answers,
  setAnswers,
}: {
  answers: IntakeAnswers
  setAnswers: (a: IntakeAnswers) => void
}) {
  const tu = answers.targetUser ?? { type: "B2B" as IntakeTargetUserType }
  const update = (patch: Partial<NonNullable<IntakeAnswers["targetUser"]>>) =>
    setAnswers({ ...answers, targetUser: { ...tu, ...patch } })
  return (
    <Block label="Who's the target user?">
      <RadioRow
        value={tu.type}
        options={[
          { value: "B2B", label: "B2B", hint: "selling to companies" },
          { value: "B2C", label: "B2C", hint: "selling to individuals" },
          { value: "B2B2C", label: "B2B2C", hint: "via companies, used by individuals" },
        ]}
        onChange={(v) => update({ type: v as IntakeTargetUserType })}
      />
      <FieldGap />
      <SubLabel>Their role (optional)</SubLabel>
      <input
        type="text"
        value={tu.role ?? ""}
        onChange={(e) => update({ role: e.target.value })}
        placeholder="e.g. Marketing Manager, freelance designer, founder"
        style={inputStyle}
        maxLength={120}
      />
      <FieldGap />
      <SubLabel>Their industry (optional)</SubLabel>
      <input
        type="text"
        value={tu.industry ?? ""}
        onChange={(e) => update({ industry: e.target.value })}
        placeholder="e.g. fintech, education, e-commerce"
        style={inputStyle}
        maxLength={120}
      />
    </Block>
  )
}

function GeographyStep({
  answers,
  setAnswers,
}: {
  answers: IntakeAnswers
  setAnswers: (a: IntakeAnswers) => void
}) {
  const geo = answers.geography ?? "global"
  const isCustom = geo === "custom"
  return (
    <Block label="Primary geography?">
      <RadioRow
        value={geo}
        options={[
          { value: "global", label: "Global" },
          { value: "us", label: "US" },
          { value: "eu", label: "EU" },
          { value: "india", label: "India" },
          { value: "sea", label: "South-East Asia" },
          { value: "latam", label: "LatAm" },
          { value: "africa", label: "Africa" },
          { value: "custom", label: "Custom" },
        ]}
        onChange={(v) =>
          setAnswers({
            ...answers,
            geography: v as IntakeGeography,
            ...(v !== "custom" ? { geographyCustom: undefined } : {}),
          })
        }
      />
      {isCustom && (
        <>
          <FieldGap />
          <SubLabel>Specify market</SubLabel>
          <input
            type="text"
            value={answers.geographyCustom ?? ""}
            onChange={(e) =>
              setAnswers({ ...answers, geographyCustom: e.target.value })
            }
            placeholder="e.g. Germany, UAE, Brazil's largest cities"
            style={inputStyle}
            maxLength={120}
          />
        </>
      )}
    </Block>
  )
}

function FounderAdvStep({
  answers,
  setAnswers,
}: {
  answers: IntakeAnswers
  setAnswers: (a: IntakeAnswers) => void
}) {
  return (
    <Block
      label="Your unfair advantage in this space?"
      hint="Networks, expertise, prior wins. Honest is better than impressive."
    >
      <textarea
        value={answers.founderAdvantage ?? ""}
        onChange={(e) =>
          setAnswers({ ...answers, founderAdvantage: e.target.value })
        }
        placeholder="e.g. I worked 5 years as a recruiter at Big-4 consulting and have 200+ warm contacts in the talent-ops space."
        rows={4}
        style={{ ...inputStyle, minHeight: 90, resize: "vertical" }}
        maxLength={2000}
      />
    </Block>
  )
}

function BudgetTimelineStep({
  answers,
  setAnswers,
}: {
  answers: IntakeAnswers
  setAnswers: (a: IntakeAnswers) => void
}) {
  return (
    <Block label="Budget &amp; timeline (optional)">
      <SubLabel>Year-1 budget</SubLabel>
      <RadioRow
        value={answers.budget ?? ""}
        options={[
          { value: "<5k", label: "Under $5k" },
          { value: "5-25k", label: "$5k–25k" },
          { value: "25-100k", label: "$25k–100k" },
          { value: "100k+", label: "$100k+" },
        ]}
        onChange={(v) => setAnswers({ ...answers, budget: v as IntakeBudget })}
      />
      <FieldGap />
      <SubLabel>Target launch timeline</SubLabel>
      <RadioRow
        value={answers.timeline ?? ""}
        options={[
          { value: "this-month", label: "This month" },
          { value: "3mo", label: "~3 months" },
          { value: "6mo", label: "~6 months" },
          { value: "flexible", label: "No deadline" },
        ]}
        onChange={(v) => setAnswers({ ...answers, timeline: v as IntakeTimeline })}
      />
    </Block>
  )
}

function CompetitorStep({
  answers,
  setAnswers,
}: {
  answers: IntakeAnswers
  setAnswers: (a: IntakeAnswers) => void
}) {
  return (
    <Block
      label="Any specific competitor you're worried about?"
      hint="Type the name of one. Or 'none'."
    >
      <input
        type="text"
        value={answers.competitorWatch ?? ""}
        onChange={(e) =>
          setAnswers({ ...answers, competitorWatch: e.target.value })
        }
        placeholder="e.g. Notion, Loom, ChatGPT, none"
        style={inputStyle}
        maxLength={120}
      />
    </Block>
  )
}

// ── Helpers ──────────────────────────────────────────────────────────────

function isStepAnswered(step: IntakeStepKey, a: IntakeAnswers): boolean {
  switch (step) {
    case "targetUser":      return !!a.targetUser?.type
    case "geography":       return !!a.geography && (a.geography !== "custom" || !!a.geographyCustom?.trim())
    case "founderAdvantage":return !!a.founderAdvantage?.trim()
    case "budgetTimeline":  return !!a.budget || !!a.timeline
    case "competitorWatch": return !!a.competitorWatch?.trim()
  }
}

function pickAnsweredFields(a: IntakeAnswers, steps: IntakeStepKey[]): Partial<IntakeAnswers> {
  const out: Partial<IntakeAnswers> = {}
  for (const step of steps) {
    if (!isStepAnswered(step, a)) continue
    switch (step) {
      case "targetUser":
        out.targetUser = a.targetUser
        break
      case "geography":
        out.geography = a.geography
        if (a.geography === "custom") out.geographyCustom = a.geographyCustom
        break
      case "founderAdvantage":
        out.founderAdvantage = a.founderAdvantage
        break
      case "budgetTimeline":
        if (a.budget) out.budget = a.budget
        if (a.timeline) out.timeline = a.timeline
        break
      case "competitorWatch":
        out.competitorWatch = a.competitorWatch
        break
    }
  }
  return out
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: 8,
  border: `1px solid var(--border)`,
  background: "var(--bg)",
  color: "var(--fg)",
  fontSize: 13.5,
  fontFamily: "inherit",
  outline: "none",
  boxSizing: "border-box",
}

function Block({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        padding: "16px 18px",
        background: "var(--card)",
        border: "1px solid var(--border)",
        borderRadius: 11,
      }}
    >
      <h3
        style={{
          fontSize: 14,
          fontWeight: 700,
          color: "var(--fg)",
          letterSpacing: "-0.005em",
          margin: "0 0 4px",
        }}
      >
        {label}
      </h3>
      {hint && (
        <p
          style={{
            fontSize: 11.5,
            color: "var(--muted-fg)",
            lineHeight: 1.5,
            margin: "0 0 10px",
          }}
        >
          {hint}
        </p>
      )}
      <div style={{ marginTop: hint ? 0 : 6 }}>{children}</div>
    </div>
  )
}

function SubLabel({ children }: { children: React.ReactNode }) {
  return (
    <label
      style={{
        display: "block",
        fontSize: 10.5,
        fontWeight: 700,
        color: "var(--muted-fg)",
        textTransform: "uppercase",
        letterSpacing: "0.06em",
        marginBottom: 6,
      }}
    >
      {children}
    </label>
  )
}

function FieldGap() {
  return <div style={{ height: 14 }} />
}

interface RadioOption { value: string; label: string; hint?: string }

function RadioRow({
  value,
  options,
  onChange,
}: {
  value: string
  options: RadioOption[]
  onChange: (v: string) => void
}) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map((opt) => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              border: active
                ? `1.5px solid ${ACCENT}`
                : `1px solid var(--border)`,
              background: active ? `${ACCENT}12` : "var(--bg)",
              color: active ? ACCENT : "var(--fg)",
              fontWeight: active ? 700 : 500,
              fontSize: 12.5,
              cursor: "pointer",
              transition: "all 0.12s",
              display: "inline-flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 1,
            }}
          >
            <span>{opt.label}</span>
            {opt.hint && (
              <span
                style={{
                  fontSize: 9.5,
                  color: active ? ACCENT : "var(--muted-fg)",
                  opacity: 0.85,
                  fontWeight: 500,
                }}
              >
                {opt.hint}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
