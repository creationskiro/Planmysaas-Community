// Lightweight typo suggester for common email domains. No external dep —
// we Levenshtein-compare the user's domain to a short popular list and
// return a suggestion when the distance is 1 or 2 (close typo, not a
// completely different domain). Keeps bundle size minimal.
//
// Added in the 2026-04-19 userflow audit (P1-8) to reduce "verify-email
// never arrived because I typed gmail.con" support tickets.

const POPULAR_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "yahoo.in",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "rediffmail.com",
  "zoho.com",
  "aol.com",
]

/** Returns a corrected email when the domain looks like a close typo of a
 *  popular domain, otherwise null. Case-insensitive on input, preserves the
 *  user's local part (before @) exactly. */
export function suggestEmail(raw: string): string | null {
  if (!raw || typeof raw !== "string") return null
  const trimmed = raw.trim()
  const at = trimmed.lastIndexOf("@")
  if (at < 1 || at === trimmed.length - 1) return null

  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1).toLowerCase()
  if (!domain.includes(".")) return null

  // Already matches a known-good domain → no suggestion
  if (POPULAR_DOMAINS.includes(domain)) return null

  let best: { d: string; dist: number } | null = null
  for (const candidate of POPULAR_DOMAINS) {
    const dist = levenshtein(domain, candidate)
    if (dist > 0 && dist <= 2 && (!best || dist < best.dist)) {
      best = { d: candidate, dist }
    }
  }
  if (!best) return null
  return `${local}@${best.d}`
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  // Single-row DP — O(a.length) memory.
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(
        curr[j - 1] + 1,       // insertion
        prev[j] + 1,           // deletion
        prev[j - 1] + cost,    // substitution
      )
    }
    prev = curr
  }
  return prev[b.length]
}
