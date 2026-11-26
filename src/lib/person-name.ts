/**
 * Names people type (full name, workspace name) end up in emails we send,
 * sometimes to an address the typist does not own: a verify or reset mail to
 * "victim+1@gmail.com", a team invite. A "name" like "Site moved to
 * https://evil.com, sign in here" then reads as our own message, and mail
 * apps turn it into a link (reported 2026-10-14, "email hyperlink injection").
 *
 * So a name holds no links, domains, email addresses, markup or line breaks,
 * and is capped. `nameError` refuses one at input; `safeName` is the guard at
 * the email layer for rows saved before the check existed.
 *
 * Pure: no database.
 */

export const NAME_MAX = 80

const URL_RE = /(:\/\/|\bwww\.|\bhttps?\b|\bftp\b)/i
// a dot between letters followed by a TLD-like run: evil.com, x.io/path, bit.ly
const DOMAIN_RE = /[a-z0-9-]\.(?:[a-z]{2,24})(?:\b|\/)/i
const MARKUP_RE = /[<>@\\{}\[\]`|]/
const CONTROL_RE = /[\u0000-\u001f\u007f\u2028\u2029]/

/** null when the name is fine, else a message for the person who typed it. */
export function nameError(raw: unknown, label = "Name"): string | null {
  if (raw == null || raw === "") return null
  if (typeof raw !== "string") return `${label} must be text.`
  const v = raw.trim()
  if (v.length > NAME_MAX) return `${label} can be at most ${NAME_MAX} characters.`
  if (CONTROL_RE.test(v)) return `${label} cannot contain line breaks.`
  if (URL_RE.test(v) || DOMAIN_RE.test(v)) return `${label} cannot contain a link or web address.`
  if (MARKUP_RE.test(v)) return `${label} cannot contain symbols like < > @ { }.`
  return null
}

/** The name when it is safe to put in an email, else the fallback. */
export function safeName(raw: string | null | undefined, fallback = ""): string {
  if (!raw) return fallback
  const v = raw.trim()
  return v && nameError(v) === null ? v : fallback
}
