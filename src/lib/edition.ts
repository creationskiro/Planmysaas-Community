// ────────────────────────────────────────────────────────────────────────────
// PlanMySaaS Community Edition — the one place that names this install and
// points at the hosted product.
//
// A self-hosted install is the operator's own: links, emails and page titles
// read APP_URL / APP_NAME from the environment instead of planmysaas.com.
// Features that live only on PlanMySaaS Cloud (Sabha, Growth) link out to
// CLOUD_URL rather than being shipped here.
// ────────────────────────────────────────────────────────────────────────────

export const EDITION = "community" as const

/** What this install calls itself. */
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "PlanMySaaS"

/** The public URL of this install, without a trailing slash. */
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")

/** The hosted product, for features this edition does not include. */
export const CLOUD_URL = "https://www.planmysaas.com"

/** Source code and docs. */
export const REPO_URL = "https://github.com/creationskiro/planmysaas-community"

/** Where people on this install write for help. Set SUPPORT_EMAIL. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || process.env.SUPPORT_EMAIL || "admin@localhost"

/** User-Agent for the public-data checks validation makes (Reddit, HN, USPTO…). */
export const BOT_USER_AGENT = `Mozilla/5.0 (compatible; PlanMySaaS-Community/1.0; +${REPO_URL})`

/** ALLOW_SIGNUPS=false closes new accounts (email and Google) once the team is in. */
export function signupsOpen(): boolean {
  return process.env.ALLOW_SIGNUPS !== "false"
}

/** Community Edition release, reported by the opt-in install ping. */
export const CE_VERSION = "1.0.0"

/** Anonymous usage telemetry is on unless the operator sets CE_TELEMETRY=false.
 *  What it sends is built in src/lib/telemetry/ping.ts. */
export function telemetryEnabled(): boolean {
  return process.env.CE_TELEMETRY !== "false"
}
