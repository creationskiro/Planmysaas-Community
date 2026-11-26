/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Community Edition mailer.
 *
 * Order: SMTP (when SMTP_HOST is set) → Resend (when RESEND_API_KEY is set) →
 * the server log. With neither configured, every mail is printed to the
 * server log instead of being sent, so a fresh install can still verify an
 * account or reset a password by copying the link from `docker compose logs`.
 *
 * Env:  EMAIL_FROM            "Name <address>" used as the sender
 *       SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS
 *       RESEND_API_KEY        optional alternative to SMTP
 * ─────────────────────────────────────────────────────────────────────────────
 */

import nodemailer from "nodemailer"
import { Resend } from "resend"
import { APP_NAME } from "@/lib/edition"

export interface MailAttachment {
  filename:     string
  content:      Buffer | string
  contentType?: string
}

interface MailOptions {
  to:           string
  subject:      string
  html:         string
  from?:        string
  category?:    string
  userId?:      string
  attachments?: MailAttachment[]
}

export async function getFrom(): Promise<string> {
  return process.env.EMAIL_FROM || `${APP_NAME} <no-reply@localhost>`
}

export async function getTransporter() {
  const host = process.env.SMTP_HOST
  if (!host) return null
  const port = parseInt(process.env.SMTP_PORT || "587", 10)
  const secure = port === 465
  return nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure && process.env.SMTP_REQUIRE_TLS !== "false",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
    connectionTimeout: 8000,
    greetingTimeout:   8000,
  })
}

function textOf(html: string): string {
  return html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
}

export async function sendMail(opts: MailOptions): Promise<{ ok: boolean; provider: string }> {
  // A raw \r/\n in a subject is header injection; both providers reject it.
  const subject = opts.subject.replace(/[\r\n\t]+/g, " ").trim()
  const from = opts.from ?? (await getFrom())

  const smtp = await getTransporter()
  if (smtp) {
    try {
      await smtp.sendMail({ from, to: opts.to, subject, html: opts.html, attachments: opts.attachments })
      return { ok: true, provider: "smtp" }
    } catch (e) {
      console.error("[email] SMTP send failed:", (e as Error).message)
      return { ok: false, provider: "smtp" }
    }
  }

  if (process.env.RESEND_API_KEY) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY)
      const { error } = await resend.emails.send({
        from, to: opts.to, subject, html: opts.html,
        attachments: opts.attachments?.map(a => ({ filename: a.filename, content: a.content })),
      })
      if (error) throw new Error(error.message)
      return { ok: true, provider: "resend" }
    } catch (e) {
      console.error("[email] Resend send failed:", (e as Error).message)
      return { ok: false, provider: "resend" }
    }
  }

  // No mail provider: print it, links included, so the operator can act on it.
  const links = Array.from(new Set(opts.html.match(/https?:\/\/[^\s"'<>]+/g) ?? []))
  console.log(
    `[email] (not sent — set SMTP_HOST or RESEND_API_KEY to send mail)\n` +
    `  to:      ${opts.to}\n  subject: ${subject}\n` +
    (links.length ? `  links:\n${links.map(l => `    ${l}`).join("\n")}\n` : "") +
    `  text:    ${textOf(opts.html).slice(0, 400)}`,
  )
  return { ok: true, provider: "log" }
}
