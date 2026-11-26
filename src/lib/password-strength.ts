// Lightweight password-strength scorer (userflow audit F22).
// No external dep — zxcvbn-ts is ~300KB. We score on composition + length,
// which isn't as rigorous as entropy-based libraries but is industry-
// standard for signup UX and good enough to catch weak passwords ("12345678",
// "password", "qwertyui") that a user would otherwise regret picking.
//
// Returns a 0-4 score matching zxcvbn's output so the UI can share color
// + label logic with a future upgrade to zxcvbn-ts if we decide the extra
// rigor is worth the bundle cost.

export type PasswordStrength = 0 | 1 | 2 | 3 | 4

const COMMON = new Set([
  "password", "12345678", "qwertyui", "letmein1", "abc12345",
  "password1", "admin123", "welcome1", "iloveyou", "monkey12",
  "football", "starwars", "dragon12", "master12", "sunshine",
])

export interface StrengthResult {
  score: PasswordStrength
  label: string
  color: string
  tips: string[]
}

export function scorePassword(pw: string): StrengthResult {
  if (!pw) return { score: 0, label: "Empty", color: "var(--muted-fg)", tips: ["Start typing a password"] }

  const tips: string[] = []
  let points = 0

  // Length — each 4 chars past 8 adds a point, caps at 3.
  if (pw.length >= 8)  points += 1
  if (pw.length >= 12) points += 1
  if (pw.length >= 16) points += 1
  if (pw.length < 8)   tips.push("Use at least 8 characters")

  // Composition
  const hasLower = /[a-z]/.test(pw)
  const hasUpper = /[A-Z]/.test(pw)
  const hasDigit = /\d/.test(pw)
  const hasSym   = /[^A-Za-z0-9]/.test(pw)
  const classes  = [hasLower, hasUpper, hasDigit, hasSym].filter(Boolean).length
  if (classes >= 3) points += 1
  if (classes === 4) points += 1

  if (!hasUpper) tips.push("Mix in uppercase letters")
  if (!hasDigit) tips.push("Add a number")
  if (!hasSym)   tips.push("Add a symbol (!@#$…)")

  // Penalise common patterns
  const lower = pw.toLowerCase()
  if (COMMON.has(lower)) {
    points = Math.min(points, 1)
    tips.unshift("Too common — try something unique")
  }
  // All-same character
  if (/^(.)\1+$/.test(pw)) {
    points = 0
    tips.unshift("Don't repeat a single character")
  }
  // Sequential digits / letters like 12345 / abcdef
  if (/01234|12345|23456|34567|45678|56789|abcde|bcdef|cdefg/i.test(pw)) {
    points = Math.min(points, 1)
    tips.unshift("Avoid predictable sequences")
  }

  // Clamp 0-4 and pick label/color.
  const score = Math.max(0, Math.min(4, points)) as PasswordStrength
  const palette: { label: string; color: string }[] = [
    { label: "Very weak", color: "#ef4444" },
    { label: "Weak",      color: "#f59e0b" },
    { label: "Fair",      color: "#eab308" },
    { label: "Strong",    color: "#22c55e" },
    { label: "Excellent", color: "#16a34a" },
  ]
  return { score, ...palette[score], tips: tips.slice(0, 2) }
}
