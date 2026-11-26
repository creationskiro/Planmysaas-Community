// Security audit 2026-10-14: JSON.stringify inside <script type="application/ld+json">
// lets a user/DB-supplied "</script>" break out (stored XSS). Escape the
// characters that can terminate or confuse the script element.
export function jsonLdString(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(new RegExp("\u2028", "g"), "\\u2028")
    .replace(new RegExp("\u2029", "g"), "\\u2029")
}
