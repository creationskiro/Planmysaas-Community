/**
 * The security baseline every product Plan My SaaS designs, and every Sabha
 * agent that builds one, follows (owner, 2026-10-14: "jo security system
 * hamne aahan build kiya a project ke blueprint me bhi hona chahiye sath me
 * sabha ke agents bhi es tarah se soche or kaam kare").
 *
 * The rules come from the audit of Plan My SaaS itself on 2026-10-14 (see
 * ARCHITECTURE.md §11): each is a hole we actually found, such as user code
 * run in node:vm, a server fetching any URL, inbound email rendered as HTML,
 * a delete by bare id, a payment receipt that could be replayed or a
 * hardcoded secret. They are written once, here, like the engineering
 * baseline. Three readers use them:
 *   - the blueprint shows and exports them as a fixed section (no tokens);
 *   - every blueprint generator gets the short form, so each plan's modules,
 *     APIs and features carry their own concrete security rules;
 *   - Sabha agents and the developer agent get them as hard rules.
 *
 * Pure: no database, no model call.
 */

export interface SecurityRule {
  /** The rule, as an instruction. */
  rule: string
  /** How to check it was followed (what a reviewer or test looks for). */
  check: string
  /** Only applies when the product has sign-in (accounts, sessions). */
  needsLogin?: boolean
}

export interface SecurityArea {
  id: string
  title: string
  rules: SecurityRule[]
  /** The whole area only applies when the product has sign-in. */
  needsLogin?: boolean
}

export const SECURITY_BASELINE_TITLE = "Security Baseline — Built In From Day One"

export const SECURITY_BASELINE_INTRO =
  "Fixed rules every product built from this blueprint follows. Each one closes a hole that real SaaS apps ship with, " +
  "so they are written once rather than generated. Build them into the first release, and review every change against them."

export const SECURITY_AREAS: SecurityArea[] = [
  {
    id: "authz",
    title: "Access control on every request",
    rules: [
      { rule: "Check sign-in and the caller's role on the server, in every route handler, for reads as well as writes. Hiding a button is not a permission.", check: "Every handler starts with an auth + role check; a viewer calling a write endpoint gets 403.", needsLogin: true },
      { rule: "Scope every lookup, update and delete by the caller's tenant (workspace/org) as well as the record id: `where: { id, workspaceId }`, never `where: { id }`.", check: "Changing an id in the URL or body to another tenant's record returns 404.", needsLogin: true },
      { rule: "Build create/update data field by field from an allowlist. Never spread the request body into the database (mass assignment of role, plan, credits, ownerId).", check: "Sending extra fields like role or plan changes nothing." },
      { rule: "Never return secrets or credentials in lists: invite tokens, API key hashes, reset tokens, other users' emails.", check: "List responses use an explicit select without token or secret fields.", needsLogin: true },
      { rule: "Admin and staff areas use a per-role permission matrix enforced on the server, including on read endpoints; the most powerful tools (SQL, impersonation, config) are owner-only and audited.", check: "A support-role account cannot read billing or run admin tools." },
    ],
  },
  {
    id: "input",
    title: "Input validation and output encoding",
    rules: [
      { rule: "Validate every input on the server with a schema: type, length cap, format and enum. Cap free text that reaches an AI model or the database.", check: "A 5 MB string or an unknown status value is refused with 400." },
      { rule: "Never render user- or email-supplied HTML with innerHTML/dangerouslySetInnerHTML. Use text, a vetted sanitizer (DOMPurify), or a sandboxed iframe with no scripts.", check: "A <script> or onerror= payload in any field shows as text." },
      { rule: "Allow only http(s), mailto: or same-origin paths in links built from data. Refuse javascript: and data: URLs.", check: "A javascript: link saved anywhere renders as plain text." },
      { rule: "Escape JSON placed inside <script> tags (JSON-LD, bootstrapped state): replace <, > and & with unicode escapes.", check: "A name containing </script> does not break out of the tag." },
      { rule: "Escape every user value placed into email HTML, including subjects and table cells.", check: "A name with HTML shows literally in the email." },
      { rule: "Redirect only to same-origin paths (after sign-in, from tracking links, from ?next=); signed links for anything else.", check: "?next=https://evil.com lands on the home page." },
      { rule: "Names and other short text that end up in emails (full name, workspace name, inviter) hold no links, web addresses, emails or line breaks, and are capped. Mail apps turn a bare domain into a link, so 'site moved to evil.com' in a name becomes a phishing line in your own reset or invite email.", check: "Signing up with a name containing a URL or domain gets 400; old rows fall back to a neutral greeting." },
      { rule: "Use parameterised queries only; no SQL built by string concatenation with user input.", check: "No raw-unsafe query takes request data." },
      { rule: "Check type and length before any regex or parsing, and cap the request body size. A pattern with nested or overlapping repeats (e.g. an email check) can take minutes on one long crafted input and freeze the server for everyone.", check: "A 1 MB email or name is refused instantly with 400; no regex runs on unbounded input." },
    ],
  },
  {
    id: "uploads",
    title: "File uploads",
    rules: [
      { rule: "Allow a short list of file types and check the file's real bytes (magic number), not the name or the browser's claimed type. Refuse SVG, HTML and XML as images: they can carry scripts.", check: "An SVG renamed to .png is refused." },
      { rule: "Cap size per file and per tenant; generate storage names server-side (UUID), never from the uploaded filename.", check: "Oversized files get 413; a filename with ../ cannot change the path." },
      { rule: "Serve uploads from private storage through an authorised route, with nosniff and Content-Disposition: attachment for anything that isn't a safe image or PDF.", check: "Another tenant cannot fetch the file by id; HTML files download rather than open." },
      { rule: "Never let a client choose the URL of an attachment. The server builds or validates it.", check: "Posting an attachment object with an outside URL is refused." },
    ],
  },
  {
    id: "outbound",
    title: "Server-side requests (SSRF)",
    rules: [
      { rule: "Whenever the server fetches an address a user gave (website scan, webhook, import from URL, integrations), allow https only, resolve the host and refuse private, loopback, link-local and metadata addresses.", check: "http://169.254.169.254/ and http://localhost/ are refused." },
      { rule: "Follow redirects by hand and re-check every hop; cap response size and time.", check: "A public URL that redirects to an internal address is refused." },
    ],
  },
  {
    id: "code",
    title: "Running code",
    rules: [
      { rule: "Never run user- or AI-written code inside the app process (eval, new Function, Node vm). Use an isolated sandbox with no secrets and no network (separate container, isolated-vm, a hosted sandbox).", check: "There is no eval/vm on any path a user or model can reach." },
    ],
  },
  {
    id: "auth",
    title: "Sign-in, sessions and tokens",
    needsLogin: true,
    rules: [
      { rule: "Session cookies are httpOnly, Secure and SameSite; sessions can be revoked (token version) on password change, reset and suspension.", check: "After a password reset, old sessions stop working." },
      { rule: "One account per email: social sign-in links to the existing account only when the provider has verified the email; an unverified password is dropped when the owner proves the address.", check: "Signing in with Google and with email reach the same projects." },
      { rule: "Reset, verify, invite and OTP tokens are random (crypto, ≥128 bits), single-use, expire, are stored hashed and compared in constant time.", check: "A used or expired link fails; the database holds no usable tokens." },
      { rule: "Rate limit sign-in, reset and OTP per IP and per account; lock after repeated failures.", check: "The 6th wrong password in 15 minutes gets 429." },
    ],
  },
  {
    id: "money",
    title: "Payments and credits",
    rules: [
      { rule: "Take prices and amounts from the server, verify every payment and webhook signature, and bind the payment to the account that started it.", check: "Another user's receipt cannot be claimed." },
      { rule: "Make activation idempotent per payment id and webhook event id, so a replay or retry can never grant twice.", check: "Posting the same receipt twice grants once." },
      { rule: "Spend credits in a transaction with a lock, checking the balance before starting paid work.", check: "Two parallel requests cannot overspend." },
    ],
  },
  {
    id: "secrets",
    title: "Secrets and configuration",
    rules: [
      { rule: "Secrets live in environment or a secret store, never in code, logs, URLs or responses. No fallback values: if a secret is missing, fail closed.", check: "Grep finds no hardcoded keys; a missing secret stops the feature, not its security." },
      { rule: "Webhooks and cron endpoints require a signature or secret header, compared in constant time; unsigned calls are refused.", check: "A call without the signature gets 401." },
      { rule: "Remove test and debug routes from production builds.", check: "No /test or /debug route answers in production." },
    ],
  },
  {
    id: "abuse",
    title: "Abuse, cross-site requests and audit",
    rules: [
      { rule: "Public forms have rate limits, a honeypot or captcha, and never send user-written text to an unverified address.", check: "A form can't be used to spam strangers from your domain." },
      { rule: "Block cross-site writes: compare the request's Origin to the allowed origins exactly (parsed scheme + host + port), never with startsWith or contains.", check: "A POST with Origin https://yourapp.com.evil.com gets 403." },
      { rule: "Take the client IP for rate limits only from a header your own proxy sets and overwrites; never trust a client-sent X-Forwarded-For or X-Real-IP.", check: "Rotating a fake X-Real-IP does not get around a rate limit." },
      { rule: "Log every sensitive write (who, what, before/after, IP) and every permission refusal, without logging secrets.", check: "Admin actions appear in the audit log." },
    ],
  },
]

/** Short form for blueprint generators: what every plan must carry. */
export const SECURITY_PLAN_RULES = `
══════════════════════════════════════════════════════════════
SECURITY BY DESIGN — APPLY TO EVERYTHING YOU PLAN
══════════════════════════════════════════════════════════════
The product follows a fixed Security Baseline (shown with the blueprint). Do not restate it; make it concrete for THIS product:
- For every module, API and feature, name who may call it (roles), what tenant scope it reads/writes (e.g. "workspaceId of the caller"), and what it refuses.
- Every input field has a type, a length cap (checked before any regex) and allowed values; rich text and anything rendered as HTML says how it is sanitised.
- Every upload names its allowed types, size cap, where it is stored and who may download it. No SVG/HTML as images.
- Anything the server fetches from a user-given URL (webhooks, imports, scans, integrations) is SSRF-guarded: https only, public hosts only, redirects re-checked.
- Never plan running user- or AI-written code in the app process; plan an isolated sandbox if the product needs it.
- Payments and credits are idempotent per payment/event id and bound to the paying account; webhooks verify signatures.
- Cross-site writes are blocked by an exact Origin match; rate limits key on an IP your own proxy sets.
- If the product has sign-in: methods share one account per verified email; tokens are random, single-use, expiring and stored hashed. If it has no sign-in, do not plan accounts, sessions or login screens for it.
- Admin/staff tools use a server-side role matrix; the most powerful are owner-only and audited.
- Name the abuse limits (rate limits, captcha) for every public or expensive endpoint.
`.trim()

/** Short form for agents that build, review or operate the product. */
export const SECURITY_AGENT_RULES = `
## Security rules — every change you make or approve follows them
- If the product has sign-in: server-side auth and role check in every handler, every query scoped by the caller's tenant, never by bare id. Always: no request-body spreading into the database. Do not add sign-in to a product designed without it.
- Validate and cap every input, checking type and length BEFORE any regex (unbounded input + a backtracking regex freezes the server); never render user or email HTML unsanitised; only http(s)/mailto/same-origin links; escape JSON in <script> and user values in email HTML.
- Uploads: allowlisted types checked by real bytes, no SVG/HTML as images, size caps, server-made storage names, private storage behind an authorised route.
- Server fetches of user URLs: https, public hosts only, redirects re-checked (no localhost, 10.x, 169.254.x).
- Never run user- or AI-written code in the app process (no eval / new Function / vm).
- Payments and credits: verify signatures, bind to the paying account, idempotent per payment/event id.
- Secrets never in code, logs, URLs or responses; no fallback secrets; webhooks and crons verify a signature in constant time.
- Tokens random, single-use, expiring, stored hashed; redirects same-origin only.
- CSRF: compare Origin exactly (parsed origin, never startsWith); rate-limit IPs come only from your own proxy's header.
- Test, staging and previews are never indexed: robots.txt disallows everything, every response sends X-Robots-Tag: noindex, every page has a noindex robots meta tag, no sitemap is offered. Decide it from the environment (and host), never by hand, so Live stays indexable; never remove it from Test.
- If a task would break one of these rules, stop and say so instead of doing it. When reviewing, a broken rule blocks approval.
`.trim()

export interface SecurityScope {
  /** Does the product have sign-in? Unknown → true (show every rule). */
  hasLogin: boolean
}

const ALL: SecurityScope = { hasLogin: true }

export const NO_LOGIN_NOTE =
  "This product has no sign-in, so the rules for accounts, sessions and per-user access are left out. They come back if the design adds sign-in."

/** The areas and rules that apply to this product. Areas left empty are dropped. */
export function securityAreasFor(scope: SecurityScope = ALL): SecurityArea[] {
  return SECURITY_AREAS
    .filter(a => scope.hasLogin || !a.needsLogin)
    .map(a => ({ ...a, rules: a.rules.filter(r => scope.hasLogin || !r.needsLogin) }))
    .filter(a => a.rules.length > 0)
}

const LOGIN_PATH_RE = /(^|\/)(auth|login|logout|sign-?in|sign-?up|sign-?out|register|session|sessions|oauth|password|otp|magic-?link|me)(\/|$|\?)/i
const LOGIN_MODEL_RE = /^(user|users|account|accounts|session|sessions|member|members|profile|profiles|auth\w*)$/i

/**
 * Whether a technical design describes a product with sign-in: an auth-ish
 * endpoint (/auth, /login, /signup, /me…) or a User/Account/Session model.
 * With no design yet we cannot tell, so we say yes and show every rule.
 */
export function detectHasLogin(tech: {
  dataModels?: { name?: string | null }[] | null
  apiGroups?: { endpoints?: { path?: string | null }[] | null }[] | null
} | null | undefined): boolean {
  if (!tech) return true
  const models = tech.dataModels ?? []
  const endpoints = (tech.apiGroups ?? []).flatMap(g => g.endpoints ?? [])
  if (models.length === 0 && endpoints.length === 0) return true
  if (models.some(m => LOGIN_MODEL_RE.test((m.name ?? "").trim()))) return true
  return endpoints.some(e => LOGIN_PATH_RE.test(e.path ?? ""))
}

/** The baseline as markdown lines, ready to append to an export. */
export function securityBaselineMarkdown(scope: SecurityScope = ALL): string[] {
  const out: string[] = []
  out.push(`## ${SECURITY_BASELINE_TITLE}`, "", SECURITY_BASELINE_INTRO, "")
  if (!scope.hasLogin) out.push(`_${NO_LOGIN_NOTE}_`, "")
  for (const area of securityAreasFor(scope)) {
    out.push(`### ${area.title}`, "")
    for (const r of area.rules) out.push(`- ${r.rule}`, `  - _Check:_ ${r.check}`)
    out.push("")
  }
  return out
}

/** The baseline as data, for the JSON export and for tools that read it. */
export function securityBaselineJson(scope: SecurityScope = ALL) {
  return { title: SECURITY_BASELINE_TITLE, intro: SECURITY_BASELINE_INTRO, hasLogin: scope.hasLogin, areas: securityAreasFor(scope) }
}
