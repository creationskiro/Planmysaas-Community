/**
 * AI JSON → database columns.
 *
 * A prompt asks for a string and the model returns a list — "alternatives
 * considered" came back as three bullet strings on every ADR of a real run, a
 * text column refused it, and the whole Decisions stage failed after three
 * retries (2026-10-03). Every generator that writes model output into text
 * columns goes through these: a list becomes one item per line, an object
 * becomes its fields, nothing is dropped and nothing throws.
 *
 * Pure.
 */

const OPTION_KEYS = ["option", "name", "title", "alternative", "choice", "label"]
const REASON_KEYS = ["reason", "why", "rejected", "rationale", "because", "tradeoff", "detail", "description"]

function inline(v: unknown): string {
  if (v === null || v === undefined) return ""
  if (typeof v === "string") return v.trim()
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  if (Array.isArray(v)) return v.map(inline).filter(Boolean).join("; ")
  if (typeof v === "object") {
    const o = v as Record<string, unknown>
    const head = OPTION_KEYS.map(k => o[k]).find(x => typeof x === "string" && x.trim()) as string | undefined
    const why = REASON_KEYS.map(k => o[k]).find(x => typeof x === "string" && x.trim()) as string | undefined
    if (head) return why ? `${head.trim()} — ${why.trim()}` : head.trim()
    return Object.entries(o).map(([k, x]) => `${k}: ${inline(x)}`).filter(s => !s.endsWith(": ")).join("; ")
  }
  return ""
}

/** Any model value as text for a nullable text column; null when empty. */
export function asText(v: unknown, max = 20_000): string | null {
  let out: string
  if (Array.isArray(v)) {
    out = v.map(inline).filter(Boolean).map(s => `- ${s}`).join("\n")
  } else if (v && typeof v === "object") {
    out = Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => [k, Array.isArray(x) ? x.map(inline).filter(Boolean).join("; ") : inline(x)] as const)
      .filter(([, x]) => x)
      .map(([k, x]) => `${k.charAt(0).toUpperCase()}${k.slice(1)}: ${x}`)
      .join("\n")
  } else {
    out = inline(v)
  }
  out = out.trim()
  return out ? out.slice(0, max) : null
}

/** Text for a required column, with a fallback when the model left it out. */
export function asTextOr(v: unknown, fallback: string, max = 500): string {
  return (asText(v, max) ?? fallback).replace(/\s*\n\s*/g, " ")
}

/** A list of short strings for a Json tags column. */
export function asStringList(v: unknown, maxItems = 20): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\n]/) : []
  return raw.map(inline).map(s => s.slice(0, 80)).filter(Boolean).slice(0, maxItems)
}

/**
 * The one line worth keeping from a failed stage's HTTP body — for the build
 * event and the error report. Prisma's validation errors print the whole
 * record before the line that says what was wrong; cutting at 200 characters
 * kept the record and lost the reason.
 */
export function failureReason(body: string, max = 400): string {
  let text = body
  try {
    const j = JSON.parse(body) as { error?: unknown; message?: unknown }
    const e = typeof j?.error === "string" ? j.error : typeof j?.message === "string" ? j.message : null
    if (e) text = e
  } catch { /* not JSON */ }
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean)
  const key = lines.filter(l => /^(Argument `|Unknown argument|Unknown field|Invalid value|Null constraint|.*is missing\.)/.test(l))
  const call = lines.find(l => /^Invalid `prisma\./.test(l))
  const picked = key.length ? [call, ...key].filter(Boolean).join(" ") : (lines[0] ?? text)
  return picked.slice(0, max)
}
