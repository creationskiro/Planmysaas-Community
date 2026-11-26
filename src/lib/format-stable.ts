// ────────────────────────────────────────────────────────────────────────────
// Formatting that produces the same string on the server and in the browser.
//
// `toLocaleDateString()` / `toLocaleString()` with no locale use whatever the
// runtime's default is. On the server that is the container's locale; in the
// browser it is the visitor's. For a visitor in India that turns
//
//     Jul 5, 2026   (server)   into   5 Jul 2026    (client)
//     100,000       (server)   into   1,00,000      (client)
//
// which React reports as "Hydration failed because the server rendered text
// didn't match the client", and then throws away the server tree and re-renders
// the whole page on the client. That re-render is also what produced the
// "Encountered a script tag while rendering React component" warning: it is
// only reachable through a client render of the root layout.
//
// So: anything rendered during SSR formats through here with an explicit
// locale. Formatting for a value the visitor is meant to read in their own
// locale belongs in an effect or an event handler, never in render.
// ────────────────────────────────────────────────────────────────────────────

/** The one locale every server-rendered string is formatted in. */
export const RENDER_LOCALE = "en-US"

/** …and the one time zone. Without it the server (UTC) and a visitor in India
 *  disagree on the date for five and a half hours every night, which is the
 *  same hydration mismatch a locale causes. */
export const RENDER_TIME_ZONE = "UTC"

/** "Jul 5, 2026" — stable across server and browser. */
export function formatDate(value: Date | string | number): string {
  return new Date(value).toLocaleDateString(RENDER_LOCALE, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: RENDER_TIME_ZONE,
  })
}

/** "100,000" — grouped the same way everywhere (en-IN would say 1,00,000). */
export function formatNumber(value: number): string {
  return Number(value ?? 0).toLocaleString(RENDER_LOCALE)
}
