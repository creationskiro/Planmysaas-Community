/**
 * The engineering baseline — rate limits, debounce and throttle — that every
 * product Plan My SaaS designs follows (owner decision, 2026-10-08).
 *
 * These rules are the same for every product, so they are written once, here,
 * and added to the blueprint as they are: no model writes them, per project or
 * per run. That keeps them identical across plans, costs no tokens, and cannot
 * drift between one generation and the next. The export (markdown, PDF, JSON)
 * carries them with the technical design.
 *
 * Limits are defaults a team tunes once real traffic is known; the rules
 * around them (server-side, shared store, 429 + Retry-After) are not optional.
 *
 * Pure: no database, no model call.
 */

export interface RateLimitRule {
  /** Which endpoints. */
  endpoints: string
  /** Default limit. */
  limit: string
  /** What the counter is keyed on. */
  key: string
  /** What the caller gets when it is hit. */
  onLimit: string
  /** For a product without sign-in: null drops the row, an object changes it. */
  withoutLogin?: Partial<Omit<RateLimitRule, "withoutLogin">> | null
}

export interface ClientRule {
  /** Where the rule applies. */
  where: string
  /** What to do. */
  rule: string
}

export const ENGINEERING_BASELINE_TITLE = "Engineering Baseline — Rate Limits, Debounce & Throttle"

export const ENGINEERING_BASELINE_INTRO =
  "Fixed rules every product built from this blueprint follows. They are the same for every product, " +
  "so they are written once rather than generated: build them in from the first release."

export const RATE_LIMITS: RateLimitRule[] = [
  { endpoints: "Sign-in, sign-up, password reset, OTP / magic-link verify", limit: "5 per 15 minutes", key: "IP and account", onLimit: "429 with Retry-After; invalidate an OTP after 5 failed attempts", withoutLogin: null },
  { endpoints: "Public, signed-out forms and tools", limit: "5–10 per hour", key: "IP", onLimit: "429 with a message that invites the visitor to sign up", withoutLogin: { onLimit: "429 with Retry-After and a message a person can act on" } },
  { endpoints: "AI generation and other expensive jobs", limit: "10 per minute, plus a daily budget", key: "User and workspace", withoutLogin: { key: "IP, plus a global daily budget" }, onLimit: "429 before the job starts — never start work that will be cut off" },
  { endpoints: "Authenticated writes (create, update, delete)", limit: "60 per minute", key: "User", onLimit: "429 with Retry-After", withoutLogin: { endpoints: "Writes (create, update, delete)", key: "IP" } },
  { endpoints: "Reads, lists and search", limit: "120 per minute", key: "User", onLimit: "429 with Retry-After", withoutLogin: { key: "IP" } },
  { endpoints: "Outbound email, SMS and push", limit: "The provider's own send rate", key: "Workspace", onLimit: "Queue and send later — never drop a message", withoutLogin: { key: "The whole app" } },
  { endpoints: "Inbound webhooks", limit: "Not rate limited", key: "—", onLimit: "Verify the signature; process each event id once (idempotent)" },
]

export const RATE_LIMIT_RULES: string[] = [
  "Enforce limits on the server, in middleware or the route itself — never only in the UI.",
  "Keep counters in a store every instance shares (Redis, or the database), so limits hold across servers and restarts.",
  "Answer a limit with HTTP 429, a Retry-After header and a message a person can act on.",
  "Log every 429 with its key and endpoint, so abuse and limits set too tight both show up.",
  "Leave health checks and signed internal calls out of user limits.",
]

export const DEBOUNCE_RULES: ClientRule[] = [
  { where: "Search as you type", rule: "Send 250–400 ms after the last keystroke; cancel the previous request (AbortController); ignore queries shorter than 2 characters." },
  { where: "Autosave", rule: "Save 1–1.5 s after the last change, and on blur and before the page unloads; show \"Saving…\" then \"Saved\"." },
  { where: "Filters and sorting that refetch", rule: "Refetch 300 ms after the last change." },
  { where: "Server-side field checks (username, email, coupon)", rule: "Check 400 ms after the user stops typing." },
  { where: "Submit, pay and other one-shot buttons", rule: "Do not debounce — disable the button on the first click until the request settles, and make the endpoint idempotent so a repeat cannot charge or create twice." },
]

export const THROTTLE_RULES: ClientRule[] = [
  { where: "Scroll, resize and pointer-move handlers", rule: "Run at most once per animation frame (requestAnimationFrame); register scroll and touch listeners as passive." },
  { where: "Infinite scroll / load more", rule: "One request in flight at a time; ignore triggers until it returns." },
  { where: "Analytics and telemetry events", rule: "At most one per second per event type; batch the rest." },
  { where: "Presence and typing indicators", rule: "Send at most once every 2–3 seconds." },
]

export const SHARED_HELPER_RULE =
  "Implement debounce and throttle once — a shared debounce/throttle helper and a useDebounce hook — not a separate timer in every component."

/** The baseline as markdown lines, ready to append to an export. */
/** The rate-limit rows for this product: sign-in rows only when it has sign-in. */
export function rateLimitsFor(hasLogin = true): RateLimitRule[] {
  const out: RateLimitRule[] = []
  for (const { withoutLogin, ...row } of RATE_LIMITS) {
    if (hasLogin || withoutLogin === undefined) out.push(row)
    else if (withoutLogin !== null) out.push({ ...row, ...withoutLogin })
  }
  return out
}

export function engineeringBaselineMarkdown(hasLogin = true): string[] {
  const out: string[] = []
  out.push(`## ${ENGINEERING_BASELINE_TITLE}`, "", ENGINEERING_BASELINE_INTRO, "")
  out.push("### Rate limiting (server) — required", "")
  out.push("| Endpoints | Default limit | Keyed on | When the limit is hit |", "|---|---|---|---|")
  for (const r of rateLimitsFor(hasLogin)) out.push(`| ${r.endpoints} | ${r.limit} | ${r.key} | ${r.onLimit} |`)
  out.push("")
  for (const r of RATE_LIMIT_RULES) out.push(`- ${r}`)
  out.push("", "### Debounce (client) — wherever typing or editing triggers a request", "")
  for (const r of DEBOUNCE_RULES) out.push(`- **${r.where}:** ${r.rule}`)
  out.push("", "### Throttle (client) — high-frequency events", "")
  for (const r of THROTTLE_RULES) out.push(`- **${r.where}:** ${r.rule}`)
  out.push("", `_${SHARED_HELPER_RULE}_`, "")
  return out
}

/** The baseline as data, for the JSON export and for tools that read it. */
export function engineeringBaselineJson(hasLogin = true) {
  return {
    title: ENGINEERING_BASELINE_TITLE,
    intro: ENGINEERING_BASELINE_INTRO,
    rateLimits: { limits: rateLimitsFor(hasLogin), rules: RATE_LIMIT_RULES },
    debounce: DEBOUNCE_RULES,
    throttle: THROTTLE_RULES,
    sharedHelper: SHARED_HELPER_RULE,
  }
}
