/**
 * lib/observability/noise.ts
 * ───────────────────────────────────────────────────────────────────────────
 * One list of "this is not a bug report" patterns, shared by every path that
 * can report a client error.
 *
 * WHY IT IS SHARED NOW
 * The list used to live inside GlobalErrorHook, which only sees window.onerror
 * and unhandledrejection. React render failures do not go through either — they
 * are caught by an error boundary, and all three boundaries (global, /app, and
 * the project route) POSTed straight to /api/errors with no filtering at all.
 *
 * So `Failed to execute 'removeChild'` was listed as known noise and still
 * paged the founder, because it arrived by the one route that never read the
 * list. Its sibling `insertBefore` was not listed anywhere. Both surfaced on
 * login, signup and the dashboard.
 *
 * WHAT IS FILTERED, AND WHY THAT IS HONEST
 * The DOM-mutation family below means "React tried to patch a node that is no
 * longer where it left it". Our own causes have been removed — components that
 * inserted themselves a tick after hydration, and portals that mounted straight
 * into <body> next to script tags that other software appends. What remains is
 * page translators and extensions re-parenting nodes, which no change on our
 * side can prevent and which the user recovers from by reloading.
 *
 * Filtering stops the report, never the recovery UI, and every filtered error
 * is still printed to the console. If these ever return in volume after a
 * deploy, delete the DOM_RACE block and they page again.
 */

const NOISE_PATTERNS: RegExp[] = [
  // ── Third-party extensions ──────────────────────────────────────────────
  /@context/,                                            // JSON-LD / schema validators
  /chrome-extension:\/\//i,
  /moz-extension:\/\//i,
  /safari-(web-)?extension:\/\//i,
  /Extension context invalidated/i,
  /ResizeObserver loop/i,

  // ── Framework internals ─────────────────────────────────────────────────
  /next-devtools/i,
  /_next\/static\/chunks\/node_modules_next/i,
  /react-dom_[0-9a-f]{3}-[a-z0-9~]+\.js/i,
  /commitDeletionEffectsOnFiber/,

  // ── DOM_RACE: React patching a tree something else has changed ──────────
  // These four are one failure wearing different names. Keep them together;
  // splitting them is how removeChild ended up filtered while insertBefore
  // paged a human at midnight.
  /Failed to execute 'removeChild' on 'Node'/i,
  /Failed to execute 'insertBefore' on 'Node'/i,
  /The node (to be removed|before which the new node is to be inserted) is not a child of this node/i,
  /Cannot read properties of null \(reading 'removeChild'\)/i,
  // WebKit's wording for the same NotFoundError. Chrome says "the node to be
  // removed is not a child of this node"; Safari says this. Three of these
  // arrived from one iPhone on /signup and /app/dashboard while the Chrome
  // phrasing was already being filtered.
  /The object can not be found here/i,

  // ── No information at all ────────────────────────────────────────────────
  // What browsers report for an error in a script from another origin
  // (Chrome on iOS injects its own): no file, no line, no stack. Nothing in it
  // can lead to a fix, and our own scripts are same-origin and report in full.
  /^Script error\.?\n?$/,

  // ── Transient runtime noise ─────────────────────────────────────────────
  /Loading chunk \d+ failed/i,
  /Loading CSS chunk \d+ failed/i,
  /Hydration failed because the initial UI/i,
]

/** True when this error is known not to be actionable. Tested against the
 *  message and the stack together, because the giveaway is sometimes in one
 *  and sometimes in the other. */
export function isNoiseError(message: string, stack?: string | null): boolean {
  const blob = `${message}\n${stack ?? ""}`
  return NOISE_PATTERNS.some(p => p.test(blob))
}

/** React recovered by itself: a Suspense boundary the server could not finish
 *  was rendered in the browser instead, and the visitor saw a working page.
 *  Worth a record (the cause is on the server, and arrives with the same digest
 *  through instrumentation.ts) but not an error that pages anyone. */
export function isRecoveredRenderError(message: string): boolean {
  return /Minified React error #419\b|could not finish this Suspense boundary/i.test(message)
}
