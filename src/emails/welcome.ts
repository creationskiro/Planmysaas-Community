// ────────────────────────────────────────────────────────────────────────────
// Welcome email — fires once, when a new account first signs in (email
// verified, or the first Google sign-in).
//
// Its job, in order: say why Plan My SaaS exists (the problem it solves),
// show what the account includes, give one clear first action in three
// steps, and point to the docs, guides and articles that teach the method.
// Docs, guides and articles link to the public site; every article and guide title
// is read from its own data, and a link is dropped if its page goes away.
// ────────────────────────────────────────────────────────────────────────────

import { APP_URL, proEmailShell } from "./_shared"
import { guidesIndex } from "@/data/guides-index"
import { posts } from "@/data/blogData"
import { CLOUD_URL, SUPPORT_EMAIL } from "@/lib/edition"

const ORANGE = "#FF7A00"
const INK = "#1a1a1f"
const BODY = "#48484f"
const MUTED = "#6b6b75"
const LINE = "#e5e5ea"

const WHY: { title: string; text: string }[] = [
  { title: "Know before you build.", text: "A validation report with a source on every claim and an honest verdict — build now, build with a pivot, reconsider, or don’t build." },
  { title: "One complete plan, not scattered notes.", text: "Research, product definition, architecture, feature specs, data models, screens and build phases. Each stage reads the decisions of the ones before it, so nothing contradicts." },
  { title: "Build with AI — correctly.", text: "Ordered build prompts for Cursor, Claude Code and Lovable, written from your real specs instead of a blank chat." },
  { title: "Documents people can act on.", text: "A PRD, a technical specification and a developer handoff guide to brief a developer, an agency or an investor." },
]

const STEPS: { title: string; text: string }[] = [
  { title: "Describe your idea.", text: "One box, then a few follow-up questions. Say who it is for and where you sell — the more specific you are, the better the research." },
  { title: "Read your validation report.", text: "Check the sources, the competitors and the honest roast. It appears section by section and keeps running if you close the tab; we email you when it is ready." },
  { title: "Build it into a project.", text: "Everything the report found carries into the blueprint — architecture, specs, data, screens, phases and the prompts to build it." },
]

type Reading = { kind: string; title: string; text: string; href: string }

/** Reading list: docs first, then the guide and the articles, by slug. */
function readingList(): Reading[] {
  const items: Reading[] = [
    { kind: "Docs", title: "Quick start", text: "Your first idea and your first project, step by step.", href: `${CLOUD_URL}/docs/getting-started/quick-start` },
    { kind: "Docs", title: "How validation works", text: "The sections, where the sources come from, and how the verdict is reached.", href: `${CLOUD_URL}/docs/validation/how-it-works` },
  ]
  const guide = guidesIndex.find((g) => g.slug === "how-to-validate-a-saas-idea")
  if (guide) items.push({ kind: "Guide", title: guide.title, text: "The sequence of cheap tests that tries to kill an idea, in the order that kills it fastest.", href: `${CLOUD_URL}/guides/${guide.slug}` })
  const articles: [string, string][] = [
    ["i-have-an-idea-what-to-do-next", "From an idea in your head to a product people use: research, MVP scope and a blueprint."],
    ["how-to-validate-a-business-idea", "Nine steps from problem to decision, with the evidence that actually counts."],
  ]
  for (const [slug, text] of articles) {
    const post = posts.find((p) => p.slug === slug)
    if (post) items.push({ kind: "Article", title: post.title, text, href: `${CLOUD_URL}/blogs/${post.slug}` })
  }
  return items
}

/** Numbered or bulleted rows: a small orange marker beside a bold lead-in. */
function rows(items: { title: string; text: string }[], numbered: boolean): string {
  return `<table width="100%" cellpadding="0" cellspacing="0" role="presentation">
    ${items.map((it, i) => `
    <tr>
      <td valign="top" style="width:30px;padding:${i === 0 ? 0 : 12}px 0 0;">
        ${numbered
          ? `<div style="width:22px;height:22px;line-height:22px;border-radius:50%;background:#FFF1E5;border:1px solid #FFD2AD;color:#9A4A00;font-size:11px;font-weight:700;text-align:center;">${i + 1}</div>`
          : `<div style="width:8px;height:8px;margin-top:6px;border-radius:50%;background:${ORANGE};"></div>`}
      </td>
      <td valign="top" style="padding:${i === 0 ? 0 : 12}px 0 0;font-size:13px;color:${BODY};line-height:1.65;">
        <strong style="color:${INK};font-weight:600;">${it.title}</strong> ${it.text}
      </td>
    </tr>`).join("")}
  </table>`
}

function resourceList(): string {
  const items = readingList()
  return `<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border:1px solid ${LINE};border-radius:6px;">
    ${items.map((r, i) => `
    <tr>
      <td style="padding:12px 16px;${i < items.length - 1 ? `border-bottom:1px solid ${LINE};` : ""}">
        <div style="font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${MUTED};margin:0 0 3px;">${r.kind}</div>
        <a href="${r.href}" style="font-size:13.5px;font-weight:600;color:${INK};text-decoration:none;line-height:1.45;">${r.title} <span style="color:${ORANGE};">&rarr;</span></a>
        <div style="font-size:12.5px;color:${MUTED};line-height:1.55;margin-top:2px;">${r.text}</div>
      </td>
    </tr>`).join("")}
  </table>
  <p style="margin:12px 0 0;font-size:12.5px;color:${MUTED};">
    More: <a href="${CLOUD_URL}/docs" style="color:${ORANGE};text-decoration:none;font-weight:500;">all docs</a>
    &nbsp;·&nbsp; <a href="${CLOUD_URL}/guides" style="color:${ORANGE};text-decoration:none;font-weight:500;">founder guides</a>
    &nbsp;·&nbsp; <a href="${CLOUD_URL}/blogs" style="color:${ORANGE};text-decoration:none;font-weight:500;">the blog</a>
    &nbsp;·&nbsp; <a href="${CLOUD_URL}/features" style="color:${ORANGE};text-decoration:none;font-weight:500;">every feature</a>
  </p>`
}

export function welcomeEmail(name: string): string {
  const fullName = name?.trim() || "there"

  return proEmailShell({
    title:        "Welcome to Plan My SaaS",
    preheader:    `Find out if your idea is worth building, then get a complete plan to build it.`,
    greetingName: fullName,

    leadHtml: `Your account is ready. <strong>Plan My SaaS helps you decide what to build — and then plans it properly.</strong> It checks your idea against the real market first, then turns it into one complete, consistent blueprint that your developers or your AI coding tool can build from.`,

    introSections: [
      {
        heading: "Why founders use Plan My SaaS",
        bodyHtml: `<p style="margin:0 0 14px;">Most software doesn’t fail because the code was bad. It fails because it solved the wrong problem, or was built without a plan — and both are expensive to discover after months of development.</p>
                   ${rows(WHY, false)}`,
      },
    ],

    knowSection: {
      heading: "Your account",
      facts: [
        { label: "Edition",  value: "Community (self-hosted)" },
        { label: "Projects", value: "Unlimited" },
        { label: "AI usage", value: "Runs on this server's AI key, or your own key under Settings, AI key" },
      ],
    },

    doHeading: "Get started in three steps",
    doSection: {
      bodyHtml: rows(STEPS, true),
      primaryCta:   { label: "Validate your first idea", href: `${APP_URL}/app/ideas/new` },
      secondaryCta: { label: "Start a project directly", href: `${APP_URL}/app/projects/new` },
    },

    extraSection: {
      heading: "Learn the method",
      bodyHtml: `<p style="margin:0 0 12px;">Short reads that make your first report and plan more useful:</p>${resourceList()}`,
    },

    helpText: `Not sure where to start, or stuck on something? Write to <a href="mailto:${SUPPORT_EMAIL}" style="color:${ORANGE};text-decoration:none;font-weight:500;">${SUPPORT_EMAIL}</a> and we will help you get your first plan right.`,

    legalFooter: `You are receiving this email because an account was created on Plan My SaaS using this email address. If you did not create this account, please contact ${SUPPORT_EMAIL}.`,
  })
}
