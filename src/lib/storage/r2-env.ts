// ────────────────────────────────────────────────────────────────────────────
// Which R2 variables this deployment actually has.
//
// The app grew two spellings for the bucket. `R2_BUCKET` is what the storage
// backend reads; `R2_BUCKET_NAME` is the backup module's historical name, and
// that module's resolver accepts either (src/lib/safety/r2.ts). The storage
// backend accepted only the first.
//
// So a deployment that spells it `R2_BUCKET_NAME` backs the database up every
// night — visibly, in CronJobRun — while every feature that writes a file
// reports "object storage is not configured". That is exactly how UI Screens
// stayed broken: one R2 client working nightly was read as proof the whole of
// R2 was fine, and the health page said nothing about object storage at all.
//
// Two things fix that class of bug, and both live here: one resolver that
// knows every accepted spelling, and a report that names which variable is
// actually set rather than only that something is missing.
// ────────────────────────────────────────────────────────────────────────────

/** Accepted spellings for the bucket, in precedence order. Both are in use in
 *  the wild; neither is worth a migration that breaks a running deployment. */
export const BUCKET_ENV_NAMES = ["R2_BUCKET", "R2_BUCKET_NAME"] as const

/** One thing the deployment must supply, and every name that can supply it. */
interface Requirement {
  /** How the requirement is referred to in messages — the preferred spelling. */
  label: string
  names: readonly string[]
}

const REQUIREMENTS: Requirement[] = [
  { label: "R2_ACCOUNT_ID",        names: ["R2_ACCOUNT_ID"] },
  { label: "R2_ACCESS_KEY_ID",     names: ["R2_ACCESS_KEY_ID"] },
  { label: "R2_SECRET_ACCESS_KEY", names: ["R2_SECRET_ACCESS_KEY"] },
  { label: "R2_BUCKET",            names: BUCKET_ENV_NAMES },
  // The odd one out: the other four let us write an object, this one lets a
  // browser read it back. A deployment can write to R2 for months and still
  // fail the moment a feature needs a public URL.
  { label: "R2_PUBLIC_URL",        names: ["R2_PUBLIC_URL"] },
]

/** First of `names` with a non-empty value, and which name it was. A variable
 *  present but set to "" counts as absent — that is what the operator means. */
function firstSet(names: readonly string[]): { value: string; name: string } | null {
  for (const name of names) {
    const value = process.env[name]
    if (value) return { value, name }
  }
  return null
}

/** The bucket, under whichever spelling this deployment uses. */
export function r2Bucket(): string {
  return firstSet(BUCKET_ENV_NAMES)?.value ?? ""
}

export interface R2EnvRow {
  /** The preferred name, so a missing row tells the operator what to set. */
  key: string
  present: boolean
  /** Set when an alias satisfied the requirement — "you have it, spelled this
   *  other way" is a different situation from "you have it", and the one an
   *  operator staring at a working backup needs to be told. */
  satisfiedBy?: string
  /** Every name that would satisfy this, for a missing row. */
  alternatives?: string[]
}

/**
 * Names only, never values. Safe to show an operator looking at their own
 * deployment, and the difference between a useful error and another evening
 * spent re-reading a settings page that was right all along.
 */
export function r2EnvReport(): R2EnvRow[] {
  return REQUIREMENTS.map(req => {
    const hit = firstSet(req.names)
    if (!hit) {
      return req.names.length > 1
        ? { key: req.label, present: false, alternatives: [...req.names] }
        : { key: req.label, present: false }
    }
    return hit.name === req.label
      ? { key: req.label, present: true }
      : { key: req.label, present: true, satisfiedBy: hit.name }
  })
}

/** Requirements this deployment does not meet, written the way an operator
 *  would set them — `R2_BUCKET (or R2_BUCKET_NAME)` rather than a bare name
 *  that hides the spelling they may already have. */
export function missingR2Requirements(): string[] {
  return r2EnvReport()
    .filter(row => !row.present)
    .map(row => (row.alternatives ? `${row.key} (or ${row.alternatives.slice(1).join(", ")})` : row.key))
}

/** True when every requirement is met. */
export function r2Configured(): boolean {
  return missingR2Requirements().length === 0
}
