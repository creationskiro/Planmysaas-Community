/**
 * Idea validation completion email notifier.
 * Dispatches a transactional email when a validation report completes.
 *
 * Designed per enterprise standards (GCP/Stripe quality, proEmailShell, no emoji).
 */

import { db } from "@/lib/db"
import { APP_URL } from "@/lib/edition"

export interface SendIdeaReadyEmailArgs {
  ideaId:            string
  verdict:           string
  verdictScore:      number | null
  verdictBlurb:      string | null
  tier:              string
  completedSections: number
  totalSections:     number
}

export async function sendIdeaReadyEmail(args: SendIdeaReadyEmailArgs): Promise<void> {
  // Load the user (recipient) + raw input (preview).
  const idea = await db.idea.findUnique({
    where:  { id: args.ideaId },
    select: {
      rawInput: true,
      user: {
        select: { email: true, name: true },
      },
    },
  })
  if (!idea?.user?.email) {
    // Anonymous flow or no email on file — silently no-op.
    return
  }

  // Build the absolute report URL — used as the email's primary CTA.
  const baseUrl = APP_URL
  const reportUrl = `${baseUrl}/app/ideas/${args.ideaId}`

  // Lazy imports so caller doesn't pay import cost on hot paths.
  const [{ ideaValidationReadyEmail }, { sendMail }] = await Promise.all([
    import("@/emails/idea-validation-ready"),
    import("@/lib/email/mailer"),
  ])

  const tierLabel =
    args.tier === "full"            ? "Full Report"
    : args.tier === "upgrade-quick" || args.tier === "upgrade" ? "Upgrade Analysis"
    : "Quick Check"
  const recipientName = idea.user.name?.split(" ")[0] ?? "there"

  const html = ideaValidationReadyEmail({
    recipientName,
    ideaSummary:        idea.rawInput,
    verdict:            args.verdict,
    verdictScore:       args.verdictScore,
    verdictBlurb:       args.verdictBlurb,
    tierLabel,
    completedSections:  args.completedSections,
    totalSections:      args.totalSections,
    reportUrl,
  })

  const verdictWord = args.verdict.replace(/_/g, " ").toLowerCase()
  await sendMail({
    to:       idea.user.email,
    subject:  `Validation report ready — ${verdictWord}`,
    html,
    category: "idea-validation-ready",
  })
}
