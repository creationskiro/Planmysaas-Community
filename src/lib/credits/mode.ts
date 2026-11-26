// ────────────────────────────────────────────────────────────────────────────
// Which credit system is in force — one switch for the whole app.
//
//   "fixed"    every action costs its CREDIT_COSTS entry (lib/credits/plans.ts)
//   "metered"  1 credit = $0.01; every piece of work costs what its model calls
//              cost us × 2.5 (lib/credits/metered.ts)
//
// Plan allowances, signup and referral credits, pricing copy, preflight,
// charging and the Developer's rate all read this, so the app is never half
// one system and half the other.
//
// Flipping it is the owner's decision and moves money: balances are converted
// to the new unit (lib/credits/convert.ts) and plans are re-based. The steps
// are in ARCHITECTURE.md §11, "Metered credits, step 3".
// ────────────────────────────────────────────────────────────────────────────

export type CreditsMode = "fixed" | "metered"

/** The system in force. Changed only with the owner's go-ahead. */
// Community Edition: nothing is billed; "fixed" keeps usage metering off.
const DEFAULT_MODE: CreditsMode = "fixed"

// Tests run the metered system in a process of their own by setting this
// global before importing anything that reads the mode.
const override = (globalThis as { __PMS_CREDITS_MODE__?: unknown }).__PMS_CREDITS_MODE__

export const CREDITS_MODE: CreditsMode = override === "metered" || override === "fixed" ? override : DEFAULT_MODE

export const IS_METERED = CREDITS_MODE === "metered"
