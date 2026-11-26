// ────────────────────────────────────────────────────────────────────────────
// First-research-completed — fires once per workspace the first time a
// research run finishes successfully.
//
// Tone: enterprise service announcement. Confirms the milestone and
// indicates the next available stage in the pipeline.
// ────────────────────────────────────────────────────────────────────────────

import { APP_URL, proEmailShell } from "./_shared"

export function firstResearchEmail(opts: {
  name:         string
  projectName:  string
  projectId:    string
  balanceAfter: number
}): string {
  const fullName = opts.name?.trim() || "there"
  const projectUrl  = `${APP_URL}/app/projects/${opts.projectId}`
  const featuresUrl = `${APP_URL}/app/projects/${opts.projectId}/features`

  return proEmailShell({
    title:        "Research stage completed for your Plan My SaaS project",
    preheader:    `Research has been generated for "${opts.projectName}". The next available stage is the feature specification.`,
    greetingName: fullName,

    leadHtml: `We are writing to confirm that the research stage for your project, <strong style="font-weight:600;">${opts.projectName}</strong>, has been generated successfully. This is the first research run completed on your workspace, and the output is now available for review.`,

    knowSection: {
      facts: [
        { label: "Project",                 value: opts.projectName },
        { label: "Stage completed",         value: "Research" },
        { label: "Next available stage",    value: "Feature specification" },
      ],
    },

    doSection: {
      bodyHtml: `<p style="margin:0;">To continue building the full blueprint, you may run the feature specification stage. Subsequent stages — architecture, technical design, phased implementation plan, and prompt pack — will become available as each prerequisite stage is completed.</p>`,
      primaryCta:   { label: "Generate feature spec", href: featuresUrl },
      secondaryCta: { label: "Open project",          href: projectUrl },
    },

    legalFooter: "You are receiving this notification because the first research run on your Plan My SaaS workspace has been completed successfully. We send this notice once per workspace as a record of the milestone.",
  })
}
