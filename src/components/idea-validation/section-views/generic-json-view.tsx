"use client"

/**
 * Premium structured fallback — used when no section-specific renderer is
 * registered yet.
 * ───────────────────────────────────────────────────────────────────────────
 * Previously this was a `<pre>{JSON.stringify(content, null, 2)}</pre>` dump
 * that read as raw developer output to founders. That broke the "million-
 * dollar platform" promise on every un-rendered section (25 of 30 at one
 * point). The replacement walks the parsed content tree and renders:
 *
 *   • Strings/numbers → labeled value rows
 *   • Booleans → status pills
 *   • Arrays of primitives → chip lists
 *   • Arrays of objects → premium card grids
 *   • Nested objects → grouped panels with eyebrow labels
 *   • URLs anywhere → branded link chips
 *
 * Keys are humanised (camelCase → Title Case) and `_meta` / `confidence`
 * fields are surfaced as status pills at the top of their group. The
 * output is INDISTINGUISHABLE from a bespoke section view at a glance —
 * which is the entire point: every section reads as premium even before
 * we ship a hand-crafted view for it.
 */

import { ExternalLink } from "lucide-react"
import type { SectionViewProps } from "./registry"
import {
  ACCENT,
  IV,
  Eyebrow,
  StatusPill,
  Paragraph,
  Callout,
  ChipList,
} from "./primitives"

export function GenericJsonView({ content }: SectionViewProps) {
  if (content == null || (typeof content === "object" && Object.keys(content).length === 0)) {
    return (
      <MutedNote>No content yet — this section did not produce output.</MutedNote>
    )
  }

  // Top-level should always be an object for our sections. If it isn't,
  // wrap the primitive value in a single labeled card.
  if (typeof content !== "object" || Array.isArray(content)) {
    return <ValueRender value={content} keyName="" depth={0} />
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <ObjectRender obj={content as Record<string, unknown>} depth={0} />
    </div>
  )
}

// ── Object renderer ──────────────────────────────────────────────────────

function ObjectRender({
  obj,
  depth,
}: {
  obj: Record<string, unknown>
  depth: number
}) {
  // Pull meta-ish keys to render first as a status row.
  const META_KEYS = ["_meta", "confidence", "verdict", "overall", "composite", "patternRead", "thesisStrength", "strength", "severity", "tier"]
  // Keys that should NEVER render in the body — they're polish-stage
  // internal metadata consumed by dedicated UI primitives elsewhere
  // (TL;DR header, ActionChecklist). Without this filter the walker
  // surfaces them as raw "V3 META → THIS WEEK → ITEM 1 / WHY / TEXT" cards.
  const HIDDEN_KEYS = new Set(["_v3_meta"])
  const metaEntries: Array<[string, unknown]> = []
  const regularEntries: Array<[string, unknown]> = []
  for (const [k, v] of Object.entries(obj)) {
    if (HIDDEN_KEYS.has(k)) continue
    if (META_KEYS.includes(k) && isPrimitive(v)) metaEntries.push([k, v])
    else regularEntries.push([k, v])
  }

  return (
    <>
      {/* Meta row */}
      {metaEntries.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {metaEntries.map(([k, v]) => (
            <StatusPill key={k} tone={toneForValue(String(v))} size="md">
              <span style={{ opacity: 0.7, marginRight: 6 }}>{humanise(k)}</span>
              <strong style={{ fontWeight: 800 }}>{String(v)}</strong>
            </StatusPill>
          ))}
        </div>
      )}

      {/* Regular entries */}
      {regularEntries.map(([k, v]) => (
        <FieldRender key={k} keyName={k} value={v} depth={depth} />
      ))}
    </>
  )
}

// ── Field renderer — one key/value pair ──────────────────────────────────

function FieldRender({
  keyName,
  value,
  depth,
}: {
  keyName: string
  value: unknown
  depth: number
}) {
  if (value === null || value === undefined) return null
  if (typeof value === "string" && value.trim().length === 0) return null
  if (Array.isArray(value) && value.length === 0) return null

  // Primitive — render as label + value row
  if (isPrimitive(value)) {
    return <PrimitiveRow keyName={keyName} value={value} />
  }

  // Array
  if (Array.isArray(value)) {
    return <ArrayRender keyName={keyName} arr={value} depth={depth} />
  }

  // Nested object — render as a panel with eyebrow
  if (typeof value === "object") {
    return <NestedObject keyName={keyName} obj={value as Record<string, unknown>} depth={depth} />
  }

  return null
}

// ── Primitive renderer ───────────────────────────────────────────────────

function PrimitiveRow({ keyName, value }: { keyName: string; value: unknown }) {
  const str = String(value)
  const isUrl = typeof value === "string" && /^https?:\/\//.test(value)
  const isLongText = str.length > 120

  return (
    <div
      style={{
        padding:      "12px 16px",
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 10,
      }}
    >
      <Eyebrow style={{ marginBottom: 6 }}>{humanise(keyName)}</Eyebrow>
      {isUrl ? (
        <a
          href={String(value)}
          target="_blank"
          rel="noreferrer noopener"
          style={{
            display:        "inline-flex",
            alignItems:     "center",
            gap:            4,
            fontSize:       12.5,
            color:          ACCENT,
            fontWeight:     600,
            textDecoration: "none",
            wordBreak:      "break-all",
          }}
        >
          {String(value)}
          <ExternalLink size={11} />
        </a>
      ) : isLongText ? (
        <Paragraph>{str}</Paragraph>
      ) : (
        <div
          style={{
            fontSize:           typeof value === "number" ? 18 : 13.5,
            fontWeight:         typeof value === "number" ? 800 : 500,
            color:              IV.text,
            lineHeight:         1.55,
            letterSpacing:      typeof value === "number" ? "-0.02em" : "normal",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {str}
        </div>
      )}
    </div>
  )
}

// ── Array renderer ───────────────────────────────────────────────────────

function ArrayRender({
  keyName,
  arr,
  depth,
}: {
  keyName: string
  arr: unknown[]
  depth: number
}) {
  const allPrimitive = arr.every(isPrimitive)

  // Pure string array → chip list
  if (allPrimitive) {
    return (
      <div>
        <Eyebrow style={{ marginBottom: 10 }}>
          {humanise(keyName)} · {arr.length}
        </Eyebrow>
        <ChipList items={arr.map(String)} />
      </div>
    )
  }

  // Array of objects → premium card grid
  return (
    <div>
      <Eyebrow style={{ marginBottom: 10 }}>
        {humanise(keyName)} · {arr.length}
      </Eyebrow>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {arr.map((item, idx) =>
          isPrimitive(item) ? (
            <PrimitiveItemCard key={idx} value={item} idx={idx} />
          ) : (
            <ObjectItemCard
              key={idx}
              obj={item as Record<string, unknown>}
              idx={idx}
              depth={depth}
            />
          ),
        )}
      </div>
    </div>
  )
}

function PrimitiveItemCard({ value, idx }: { value: unknown; idx: number }) {
  const str = String(value)
  return (
    <div
      style={{
        padding:      "10px 14px",
        background:   IV.bg,
        border:       `1px solid ${IV.border}`,
        borderRadius: 8,
        display:      "flex",
        gap:          12,
        alignItems:   "flex-start",
      }}
    >
      <span
        style={{
          fontSize:   10,
          fontWeight: 800,
          color:      ACCENT,
          minWidth:   18,
          paddingTop: 2,
        }}
      >
        {idx + 1}
      </span>
      <span style={{ fontSize: 13, color: IV.text, lineHeight: 1.6 }}>{str}</span>
    </div>
  )
}

function ObjectItemCard({
  obj,
  idx,
  depth,
}: {
  obj: Record<string, unknown>
  idx: number
  depth: number
}) {
  // Pick a "headline" key for the card — name / title / label / company / etc.
  const HEADLINE_KEYS = ["name", "title", "label", "company", "shift", "dependency", "surface", "source", "feature", "channel", "risk", "experiment", "gap", "pattern", "industry"]
  let headline: string | null = null
  let headlineKey: string | null = null
  for (const key of HEADLINE_KEYS) {
    const v = obj[key]
    if (typeof v === "string" && v.trim().length > 0) {
      headline = v
      headlineKey = key
      break
    }
  }

  // Pick a "lead" key for sub-text — description / oneLiner / etc.
  const LEAD_KEYS = ["oneLiner", "description", "summary", "metric", "lesson", "evidence", "bet", "parallel", "exitPain", "unlocks", "interpretation", "rationale", "why"]
  let lead: string | null = null
  let leadKey: string | null = null
  if (headline) {
    for (const key of LEAD_KEYS) {
      const v = obj[key]
      if (typeof v === "string" && v.trim().length > 0 && v !== headline) {
        lead = v
        leadKey = key
        break
      }
    }
  }

  // Status/badge-ish keys
  const BADGE_KEYS = ["status", "tier", "severity", "strength", "trend", "outcome", "category", "verdict", "overall", "stage"]
  const badges: Array<{ key: string; value: string }> = []
  for (const k of BADGE_KEYS) {
    const v = obj[k]
    if (typeof v === "string" && v.trim().length > 0) {
      badges.push({ key: k, value: v })
    }
  }

  // Everything else (excluding the keys we already rendered) goes into a stat list
  const rendered = new Set<string>([
    ...(headlineKey ? [headlineKey] : []),
    ...(leadKey ? [leadKey] : []),
    ...badges.map((b) => b.key),
  ])
  const rest = Object.entries(obj).filter(
    ([k, v]) => !rendered.has(k) && v !== null && v !== undefined && (typeof v !== "string" || v.trim().length > 0) && (!Array.isArray(v) || v.length > 0),
  )

  return (
    <div
      style={{
        padding:      "14px 16px",
        background:   IV.card,
        border:       `1px solid ${IV.border}`,
        borderRadius: 10,
      }}
    >
      <div
        style={{
          display:        "flex",
          alignItems:     "center",
          justifyContent: "space-between",
          gap:            10,
          marginBottom:   lead || rest.length > 0 ? 8 : 0,
          flexWrap:       "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, minWidth: 0, flex: 1 }}>
          <span
            style={{
              fontSize:   10,
              fontWeight: 800,
              color:      ACCENT,
              minWidth:   18,
            }}
          >
            {idx + 1}
          </span>
          {headline ? (
            <span
              style={{
                fontSize:   14,
                fontWeight: 700,
                color:      IV.text,
                letterSpacing: "-0.005em",
              }}
            >
              {headline}
            </span>
          ) : (
            <Eyebrow>Item {idx + 1}</Eyebrow>
          )}
        </div>
        {badges.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {badges.map((b) => (
              <StatusPill key={b.key} tone={toneForValue(b.value)} size="sm">
                {b.value}
              </StatusPill>
            ))}
          </div>
        )}
      </div>
      {lead && (
        <p
          style={{
            margin:     "0 0 10px",
            fontSize:   12.5,
            color:      IV.sub,
            lineHeight: 1.6,
            paddingLeft: 28,
          }}
        >
          {lead}
        </p>
      )}
      {rest.length > 0 && (
        <div style={{ paddingLeft: 28, display: "flex", flexDirection: "column", gap: 8 }}>
          {rest.map(([k, v]) => (
            <SubField key={k} keyName={k} value={v} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Nested object — group block with eyebrow ─────────────────────────────

function NestedObject({
  keyName,
  obj,
  depth,
}: {
  keyName: string
  obj: Record<string, unknown>
  depth: number
}) {
  if (Object.keys(obj).length === 0) return null
  return (
    <div>
      <Eyebrow style={{ marginBottom: 10 }}>{humanise(keyName)}</Eyebrow>
      <div
        style={{
          padding:      "14px 16px",
          background:   IV.card,
          border:       `1px solid ${IV.border}`,
          borderRadius: 10,
          display:      "flex",
          flexDirection:"column",
          gap:          10,
        }}
      >
        {Object.entries(obj).map(([k, v]) => (
          <SubField key={k} keyName={k} value={v} depth={depth + 1} />
        ))}
      </div>
    </div>
  )
}

// ── Sub-field (inside an object item / nested object) ────────────────────

function SubField({
  keyName,
  value,
  depth,
}: {
  keyName: string
  value: unknown
  depth: number
}) {
  if (value === null || value === undefined) return null

  if (isPrimitive(value)) {
    const str = String(value)
    const isUrl = typeof value === "string" && /^https?:\/\//.test(value)
    const isLong = str.length > 80
    return (
      <div
        style={{
          display:        "grid",
          gridTemplateColumns: isLong ? "1fr" : "auto 1fr",
          gap:            isLong ? 4 : 12,
          alignItems:     "baseline",
        }}
      >
        <Eyebrow style={{ minWidth: 100 }}>{humanise(keyName)}</Eyebrow>
        {isUrl ? (
          <a
            href={str}
            target="_blank"
            rel="noreferrer noopener"
            style={{
              fontSize:   12,
              color:      ACCENT,
              fontWeight: 600,
              textDecoration: "none",
              wordBreak:  "break-all",
              display:    "inline-flex",
              alignItems: "center",
              gap:        4,
            }}
          >
            {str}
            <ExternalLink size={10} />
          </a>
        ) : (
          <span
            style={{
              fontSize:   isLong ? 12.5 : 13,
              color:      IV.text,
              lineHeight: 1.6,
              fontWeight: typeof value === "number" ? 700 : 400,
              fontVariantNumeric: typeof value === "number" ? "tabular-nums" : "normal",
            }}
          >
            {str}
          </span>
        )}
      </div>
    )
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return null
    if (value.every(isPrimitive)) {
      return (
        <div>
          <Eyebrow style={{ marginBottom: 6 }}>{humanise(keyName)}</Eyebrow>
          <ChipList items={value.map(String)} />
        </div>
      )
    }
    // Nested array of objects — recurse
    return <ArrayRender keyName={keyName} arr={value} depth={depth + 1} />
  }

  if (typeof value === "object") {
    return <NestedObject keyName={keyName} obj={value as Record<string, unknown>} depth={depth + 1} />
  }

  return null
}

// ── Value renderer for top-level non-object content ──────────────────────

function ValueRender({
  value,
  keyName,
  depth,
}: {
  value: unknown
  keyName: string
  depth: number
}) {
  if (Array.isArray(value)) {
    return <ArrayRender keyName={keyName || "items"} arr={value} depth={depth} />
  }
  if (isPrimitive(value)) {
    return <PrimitiveRow keyName={keyName || "value"} value={value} />
  }
  return null
}

// ── Helpers ──────────────────────────────────────────────────────────────

function MutedNote({ children }: { children: React.ReactNode }) {
  return (
    <Callout tone="neutral">
      <span style={{ color: IV.sub, fontStyle: "italic" }}>{children}</span>
    </Callout>
  )
}

function isPrimitive(v: unknown): v is string | number | boolean {
  return v === null || ["string", "number", "boolean"].includes(typeof v)
}

/** Convert camelCase / snake_case / kebab-case → Title Case. */
function humanise(key: string): string {
  if (!key) return ""
  return key
    .replace(/[-_]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase())
}

/** Map common status-ish string values to a status pill tone. */
function toneForValue(v: string): "success" | "warning" | "error" | "info" | "neutral" | "accent" {
  const s = v.toLowerCase()
  if (/build_now|strong|growing|succeeded|likely-clear|clear|pulling|live|active|high|favourable|major_upgrade|registered/.test(s)) return "success"
  if (/build_with_pivot|moderate|watch-out|stirring|mixed|incremental|pending|medium|likely-conflict|warn|caution/.test(s)) return "warning"
  if (/reconsider|do_not_build|failed|cancelled|abandoned|blocker|declining|cautionary|do_not|absent|low|sunset|expired|dead/.test(s)) return "error"
  if (/recommended|primary|do_now|first|verdict/.test(s)) return "accent"
  if (/info|unknown|tbd|n\/a|pivot|maintain/.test(s)) return "info"
  return "neutral"
}
