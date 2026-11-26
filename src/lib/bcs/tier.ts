/**
 * Public reward tiers — who is listed on /featured and who earns the Premium
 * Idea Certificate.
 *
 * Both gates need BOTH scores. Plan Completeness alone can be pushed up by
 * filling in stages and ticking checklist items; it says nothing about
 * whether the idea is any good. Idea Strength alone says nothing about
 * whether there is a plan to show. A project with no Idea Strength yet (no
 * validation verdict, or research/analysis not run) qualifies for neither.
 *
 * The single source for these thresholds: the server gates (publish route,
 * /featured, /plan/[slug], OG image) and the in-app copy all read from here.
 */

export const TIER_RULES = {
  featured: { plan: 80, idea: 65 },
  premium:  { plan: 90, idea: 80 },
} as const

export type PublicTier = "premium" | "featured" | null

export function publicTier(
  planScore: number | null | undefined,
  ideaScore: number | null | undefined,
): PublicTier {
  if (typeof planScore !== "number" || typeof ideaScore !== "number") return null
  if (planScore >= TIER_RULES.premium.plan && ideaScore >= TIER_RULES.premium.idea) return "premium"
  if (planScore >= TIER_RULES.featured.plan && ideaScore >= TIER_RULES.featured.idea) return "featured"
  return null
}

/** What stands between the project and the next tier, for the in-app nudge. */
export interface NextTierGap {
  tier: "featured" | "premium"
  /** Which score is short. "idea-missing" = no Idea Strength has been computed yet. */
  metric: "plan" | "idea" | "idea-missing"
  current: number
  target: number
}

export function nextTierGap(
  planScore: number,
  ideaScore: number | null | undefined,
): NextTierGap | null {
  const current = publicTier(planScore, ideaScore)
  if (current === "premium") return null
  const tier = current === "featured" ? "premium" : "featured"
  const rule = TIER_RULES[tier]
  if (planScore < rule.plan) return { tier, metric: "plan", current: planScore, target: rule.plan }
  if (typeof ideaScore !== "number") return { tier, metric: "idea-missing", current: 0, target: rule.idea }
  return { tier, metric: "idea", current: ideaScore, target: rule.idea }
}
