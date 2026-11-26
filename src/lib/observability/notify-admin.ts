// ────────────────────────────────────────────────────────────────────────────
// Email an admin when a NEW error fingerprint appears.
// Every fresh error pings — no throttling — per user request that "solid
// errors should come for all, no rate-limit".
// ────────────────────────────────────────────────────────────────────────────

import { sendMail } from "@/lib/email/mailer"
import { APP_URL, SUPPORT_EMAIL } from "@/lib/edition"

export interface AdminErrorEmail {
  id: string
  level: string
  kind: string
  message: string
  name: string
  stack: string | null
  route: string | null
  url: string | null
  method: string | null
  statusCode: number | null
  userId: string | null
  workspaceId: string | null
  projectId: string | null
}

/** Comma-separated admin emails from env, with a sensible fallback. */
function adminRecipients(): string[] {
  const raw = process.env.ADMIN_ERROR_EMAILS || process.env.ADMIN_ALERT_EMAIL || ""
  const list = raw.split(",").map(s => s.trim()).filter(Boolean)
  if (list.length) return list
  // Safe default for the PlanMySaaS owner — easy to override via env.
  return [SUPPORT_EMAIL]
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m] as string)
}

function baseUrl(): string {
  return APP_URL
}

export async function notifyAdminOfError(e: AdminErrorEmail) {
  const list = adminRecipients()
  if (!list.length) return
  // Mailer expects a single string; send one email per recipient.
  const toList = list.slice(0, 5) // cap to 5 to avoid fanout bugs

  const adminLink = `${baseUrl()}/admin/errors/${e.id}`
  const levelColor =
    e.level === "error" ? "#dc2626"
    : e.level === "warn" ? "#ca8a04"
    : "#2563eb"

  // 🚨 Fix — Prisma (and other) error messages routinely contain a raw
  // newline within their first 100 characters ("Invalid
  // `prisma.x.y()` invocation:\n\n..."). Email headers can't contain a bare
  // \r/\n — that's header-injection protection, not a Resend/SMTP quirk —
  // so any error whose message started with one silently killed the ENTIRE
  // admin alert for that incident (confirmed in /admin/failed-emails: "The
  // `\n` is not allowed in the `subject` field"). Collapse whitespace
  // before it ever reaches a header.
  const subjectSafe = (s: string) => s.replace(/[\r\n\t]+/g, " ").trim()
  const subject = `[PlanMySaaS ${e.level.toUpperCase()}] ${subjectSafe(e.name)}: ${subjectSafe(e.message).slice(0, 100)}`

  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif;color:#111">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 0">
    <tr><td align="center">
      <table width="620" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e5e5;border-radius:12px;overflow:hidden">
        <tr><td style="padding:18px 22px;border-bottom:1px solid #eee">
          <div style="display:inline-block;padding:3px 9px;border-radius:999px;background:${levelColor};color:#fff;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase">${escapeHtml(e.level)} · ${escapeHtml(e.kind)}</div>
          <div style="margin-top:10px;font-size:16px;font-weight:700;color:#111;word-break:break-word">${escapeHtml(e.name)}: ${escapeHtml(e.message)}</div>
        </td></tr>
        <tr><td style="padding:18px 22px">
          <table cellpadding="0" cellspacing="0" style="font-size:13px;color:#404040;line-height:1.65">
            ${e.route    ? `<tr><td width="110" style="color:#737373">Route</td><td style="font-family:ui-monospace,SFMono-Regular,monospace">${escapeHtml(e.route)}</td></tr>` : ""}
            ${e.url      ? `<tr><td width="110" style="color:#737373">URL</td><td style="word-break:break-all"><a href="${escapeHtml(e.url)}" style="color:#FF7A00">${escapeHtml(e.url)}</a></td></tr>` : ""}
            ${e.method   ? `<tr><td width="110" style="color:#737373">Method</td><td style="font-family:ui-monospace,SFMono-Regular,monospace">${escapeHtml(e.method)}</td></tr>` : ""}
            ${e.statusCode ? `<tr><td width="110" style="color:#737373">Status</td><td>${e.statusCode}</td></tr>` : ""}
            ${e.userId ? `<tr><td width="110" style="color:#737373">User</td><td>${escapeHtml(e.userId)}</td></tr>` : ""}
            ${e.workspaceId ? `<tr><td width="110" style="color:#737373">Workspace</td><td>${escapeHtml(e.workspaceId)}</td></tr>` : ""}
            ${e.projectId ? `<tr><td width="110" style="color:#737373">Project</td><td>${escapeHtml(e.projectId)}</td></tr>` : ""}
          </table>
          ${e.stack ? `<pre style="margin-top:14px;padding:12px;background:#0a0a0a;color:#fafafa;border-radius:8px;font-size:11.5px;line-height:1.55;overflow-x:auto;white-space:pre-wrap;word-break:break-word">${escapeHtml(e.stack.slice(0, 2500))}</pre>` : ""}
          <div style="margin-top:18px">
            <a href="${adminLink}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:linear-gradient(135deg,#FF7A00,#E86E00);color:#fff;font-size:13px;font-weight:600;text-decoration:none">Open in admin</a>
          </div>
        </td></tr>
        <tr><td style="padding:12px 22px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#737373">
          You're receiving this because you're listed in <code>ADMIN_ERROR_EMAILS</code>. PlanMySaaS observability.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`

  const text = [
    `[${e.level.toUpperCase()} · ${e.kind}] ${e.name}: ${e.message}`,
    e.route ? `Route: ${e.route}` : null,
    e.url ? `URL: ${e.url}` : null,
    e.method ? `Method: ${e.method}` : null,
    e.statusCode ? `Status: ${e.statusCode}` : null,
    e.userId ? `User: ${e.userId}` : null,
    e.workspaceId ? `Workspace: ${e.workspaceId}` : null,
    "",
    e.stack ? e.stack.slice(0, 2500) : null,
    "",
    `Open: ${adminLink}`,
  ].filter(Boolean).join("\n")

  // MailOptions is { to, subject, html } — we fold plaintext fallback into
  // the HTML body (mailer converts for us).
  void text
  await Promise.all(
    toList.map(to =>
      // The category is what decides which server carries this. Without one
      // it can never match the relay's allowlist, and the admin error alert
      // was the one error email still leaving through Resend.
      // "admin-alert" is taken: that is new-user registration mail.
      sendMail({ to, subject, html, category: "error-admin-alert" }).catch(err => {
        // eslint-disable-next-line no-console
        console.error("[observability] email send failed:", err?.message)
      })
    )
  )
}
