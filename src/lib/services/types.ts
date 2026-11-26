/**
 * What a third-party service's own documentation obliges an app to do.
 * Always read from the documents — every obligation carries its source.
 */

export type ObligationKind =
  /** A capability the app must have (in-app account deletion, a data-deletion callback). */
  | "required_feature"
  /** A security control (webhook signature verification, no secret in the browser). */
  | "security"
  /** A review, verification or registration step with lead time (OAuth verification, app review, A2P 10DLC). */
  | "review"
  /** How user data may be stored, used, retained or deleted. */
  | "data_policy"
  /** Branding / UI rules (sign-in button design, attribution). */
  | "ui_rule"
  /** Quotas, rate limits and usage caps that shape the design. */
  | "limit"

export interface ServiceObligation {
  /** Stable id, "<serviceKey>/<slug>" — what a feature spec cites when it satisfies it. */
  id:          string
  serviceKey:  string
  kind:        ObligationKind
  severity:    "must" | "should"
  title:       string
  requirement: string
  /** When it applies, if not always ("only when requesting the gmail.readonly scope"). */
  appliesWhen?: string
  /** For review steps: typical lead time, as the docs state it. */
  leadTime?:   string
  sourceUrl:   string
  /** Verbatim from the source, so a reader can check it. */
  quote:       string
}

export interface ServiceDigest {
  serviceKey:  string
  serviceName: string
  obligations: ServiceObligation[]
  sources:     Array<{ url: string; ok: boolean }>
  refreshedAt: Date
}
