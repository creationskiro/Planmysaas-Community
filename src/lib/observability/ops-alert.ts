/**
 * ops-alert.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Critical-infrastructure alerting. When a generation fails for a reason that is
 * a PLATFORM-WIDE incident (AI provider out of credits, revoked API key, hard
 * rate-limit) — not a normal per-idea content failure — the workspace admin
 * gets an email immediately. Otherwise the founder only learns the platform is
 * down when a paying user's validation fails and they complain.
 *
 * De-duplicated: a 29-section validation that all fail on the same "credit
 * balance too low" error sends ONE email, not 29 (via the rate-limit backend,
 * once per kind per 30 min across the whole app).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { sendMail } from "@/lib/email/resend"
import { proEmailShell } from "@/emails/_shared"
import { rateLimit } from "@/lib/security"

interface CriticalPattern {
  re: RegExp
  kind: string
  human: string
  fix: string
  cta?: { label: string; href: string }
}

// Only PLATFORM-WIDE infra failures belong here. A section that fails to parse
// JSON, or a one-off timeout, is NOT a critical incident and must not alert.
const CRITICAL_PATTERNS: CriticalPattern[] = [
  {
    // Anthropic: "credit balance is too low". OpenAI: "insufficient_quota" /
    // "You exceeded your current quota, please check your plan and billing".
    re: /credit balance is too low|insufficient[_ ]?credit|insufficient_quota|exceeded your current quota|check your plan and billing|billing.*(low|exhausted)/i,
    kind: "llm_credits",
    human: "An AI provider account is out of credits — generations are failing.",
    fix: "The app uses TWO providers: Anthropic (idea validation + research) and OpenAI (the build blueprint — all 14 build studios). Top up whichever is out. A blueprint-only failure (research works, build studios all fail) = OpenAI. Anthropic: console.anthropic.com/settings/billing · OpenAI: platform.openai.com/settings/organization/billing.",
    cta: { label: "OpenAI Billing", href: "https://platform.openai.com/settings/organization/billing/overview" },
  },
  {
    re: /invalid x-api-key|authentication_error|api key.*(invalid|revoked)|incorrect api key|\b401\b|unauthorized/i,
    kind: "llm_auth",
    human: "An AI provider API key is invalid or revoked — generations are failing.",
    fix: "Check ANTHROPIC_API_KEY / OPENAI_API_KEY in the Coolify deployment env and rotate the key if it was revoked.",
  },
  {
    // Anthropic overload = 529. OpenAI rate limit = 429 / "Rate limit reached".
    re: /\boverloaded\b|\b529\b|\b429\b|quota.*exceeded|exceeded.*quota|rate[_ ]?limit/i,
    kind: "llm_capacity",
    human: "An AI provider is overloaded or hit a rate/quota limit — generations are failing.",
    fix: "Check the provider status page + account usage/rate limits (Anthropic or OpenAI). If it's a hard quota, top up billing; if a rate limit, retry once capacity recovers.",
  },
]

/**
 * If `errorMsg` matches a critical platform-wide failure, email the admin
 * (deduplicated). No-op for normal per-item failures or when ADMIN_EMAIL is
 * unset. Fire-and-forget: never throws, so it can't break the caller.
 */
export async function maybeAlertOpsCritical(source: string, errorMsg?: string | null): Promise<void> {
  try {
    if (!errorMsg) return
    const match = CRITICAL_PATTERNS.find((p) => p.re.test(errorMsg))
    if (!match) return

    const adminEmail = process.env.ADMIN_EMAIL
    if (!adminEmail) return

    // Dedup — one alert per kind per 30 min across the whole app.
    try {
      const rl = await rateLimit(`ops-alert:${match.kind}`, { limit: 1, windowMs: 30 * 60_000 })
      if (!rl.allowed) return
    } catch {
      /* if the rate-limit backend is down, still send — silence is worse */
    }

    const html = proEmailShell({
      title: "Critical platform alert",
      preheader: match.human,
      greetingName: "Admin",
      leadHtml: `A critical infrastructure failure is blocking generations on Plan My SaaS. <strong>${escapeHtml(match.human)}</strong>`,
      knowSection: {
        facts: [
          { label: "What", value: match.human },
          { label: "Source", value: source },
          { label: "Type", value: match.kind },
          { label: "Raw error", value: escapeHtml(errorMsg.slice(0, 240)) },
          { label: "Detected", value: new Date().toUTCString() },
        ],
      },
      doSection: {
        bodyHtml: escapeHtml(match.fix),
        ...(match.cta ? { primaryCta: match.cta } : {}),
      },
      helpText: "",
      legalFooter: "This is an automated operational alert sent to the Plan My SaaS workspace administrator.",
    })

    await sendMail({
      to: adminEmail,
      subject: `🔴 Plan My SaaS incident — ${match.human.slice(0, 64)}`,
      html,
    })
    console.warn(`[ops-alert] critical alert sent to admin (${match.kind}) from ${source}`)
  } catch (e) {
    console.error("[ops-alert] failed to send critical alert:", (e as Error)?.message)
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}
