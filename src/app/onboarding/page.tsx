import { redirect } from "next/navigation"

// ─────────────────────────────────────────────────────────────────────────────
// /onboarding — RETIRED 2026-06-03
//
// The 2-step wizard (workspace setup + optional first idea) was killed in
// favour of dashboard-first activation. Signup + Google callback now set
// onboardingDone=true immediately and derive a sensible workspace name from
// the name or email local-part, and the dashboard's first-visit
// WelcomeModal handles the "100 free credits added — try the validation
// tool" callout that Step 2 used to surface.
//
// Reasons for the retire (per founder direction):
//   • Every field the wizard captured could be derived (name → User.name
//     from form/Google, workspaceName → deriveDefaultWorkspaceName, solo/
//     team had zero functional effect downstream).
//   • Drop-off at Step 1 was a real conversion leak.
//   • Faster time-to-first-value: signup → dashboard → 100 credits popup.
//
// This file stays as a safety net so any old email / bookmark / browser
// back-button hit on /onboarding lands on the dashboard cleanly instead
// of 404-ing. The 5-step v1 and the 2-step v3 wizards are preserved in
// _local-archive/ for reference.
// ─────────────────────────────────────────────────────────────────────────────

export const metadata = {
  title: "Plan My SaaS",
  robots: { index: false, follow: false },
}

export default function OnboardingPage() {
  redirect("/app/dashboard")
}
