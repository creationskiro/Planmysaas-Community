/**
 * The platform baseline — what every product Plan My SaaS designs has, in
 * every version, whatever its scope.
 *
 * Scope discipline (spine.ts) keeps a plan to what the MVP needs. These four
 * are not optional features that scope can cut; they are what makes a product
 * operable and safe from its first paying user (owner decision, 2026-10-02):
 *
 *   Access & Permissions ... every role × resource × action decided, enforced
 *                            server-side, tenant-isolated
 *   Staff Console .......... the internal team signs in to a SEPARATE realm —
 *                            separate accounts, login, session, MFA — never a
 *                            flag on a customer account
 *   Activity & Audit Trail . every meaningful action of every user recorded,
 *                            sensitive changes with before/after
 *   Customer 360 ........... one internal page per user with everything about
 *                            them and every action staff can take on them
 *
 * The product definition is told about them; ensurePlatformBaseline() then
 * guarantees them in code, because a model that "forgot" one would leave a
 * plan without staff security or user visibility and nothing downstream would
 * notice. They become ordinary core modules, so architecture serves them,
 * feature specs spec them, phases schedule them and the consistency checks
 * hold every stage to them.
 *
 * Pure: no database.
 */

/** "Access and Permissions" / "access & permissions" → "access permissions". */
const canon = (n: string) => n.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\band\b/g, " ").replace(/\s+/g, " ").trim()

export interface BaselineModule {
  /** Canonical name — used verbatim by every stage. */
  name:        string
  /** Words that identify a model-written module covering the same ground.
   *  Deliberately narrow: "Early Access", "Order Tracking" or "Customer
   *  Insights" are product features, and absorbing one into the staff realm
   *  is worse than adding the baseline module beside it. */
  match:       RegExp
  description: string
  keyOutputs:  string[]
  /** Hard requirements, rendered into the spine and the module's specs. */
  requirements: string[]
}

export const BASELINE_MODULES: BaselineModule[] = [
  {
    name:  "Access & Permissions",
    match: /\b(access control|permissions?|rbac|role[- ]based access|roles? (and|&) permissions?|authori[sz]ation)\b/i,
    description:
      "Role-based access for every customer-facing role: a permission matrix of role × resource × action, enforced server-side on every request and every query, with tenant isolation so no account can read another's data. Invitations and role changes are audited.",
    keyOutputs: ["Permission matrix (role × resource × action)", "Server-side guard on every endpoint", "Audited role changes and invitations"],
    requirements: [
      "Every role has an explicit list of allowed actions per resource; anything not granted is denied (least privilege).",
      "Checks run on the server for every request and every data query — hiding a button is not access control.",
      "Every query is scoped to the caller's tenant/workspace; cross-tenant reads are impossible by construction.",
      "Role changes, invitations and ownership transfers are audited with who, when, before and after.",
    ],
  },
  {
    name:  "Staff Console",
    match: /\b(staff|internal|back[- ]?office|super ?admin|platform admin)( admin| ops| operations)? (console|panel|portal|dashboard|tool(s|ing)?)\b/i,
    description:
      "The internal team's own realm, separate from customers: separate staff accounts (never a flag on a customer account), a separate sign-in at its own URL, its own session cookie and secret, mandatory multi-factor authentication, short idle timeouts and staff roles of its own. Every staff action is audited; impersonating a customer needs a reason, is time-limited and is visible to that customer.",
    keyOutputs: ["Separate staff sign-in with MFA", "Staff roles and permissions", "Audited staff actions and impersonation"],
    requirements: [
      "Staff accounts live in their own table and authenticate through their own login URL — a customer account can never become staff, and a staff session can never be used on the customer app.",
      "Separate session cookie, signing secret and session lifetime for staff; MFA is mandatory; idle timeout of minutes, not days; optional IP allowlist.",
      "Staff roles (e.g. owner, support, finance) with their own permission matrix — support cannot touch billing settings, finance cannot impersonate.",
      "Every staff action is written to the audit trail with the staff member, the target, a reason where the action is sensitive, before and after.",
      "Impersonation requires a reason, expires automatically, is read-only by default and is recorded on the customer's own activity history.",
    ],
  },
  {
    name:  "Activity & Audit Trail",
    match: /\b(audit (log|trail)|activity (log|trail|tracking|history)|event (log|tracking)|user tracking|telemetry)\b/i,
    description:
      "Every meaningful action of every user and staff member is recorded as an append-only event — actor, action, target, metadata, IP, device, time — alongside sign-in and session history and product analytics events. Sensitive changes keep before/after values. Retention, consent and per-user export and deletion are defined.",
    keyOutputs: ["Append-only activity events for every user action", "Sign-in and session history", "Audit log with before/after for sensitive changes"],
    requirements: [
      "One append-only event store: actor (user or staff), action, target entity, metadata, IP, user agent, timestamp — written for every create, update, delete, sign-in, export, payment and permission change.",
      "Sign-in history (successes, failures, MFA, device, location) and active sessions per user, with remote sign-out.",
      "Sensitive changes (roles, billing, credentials, data exports, deletions) keep before and after values.",
      "Retention period, consent for analytics, and per-user export and erasure (GDPR) are designed in, not added later.",
      "Customers can export their data and delete their own account from inside the app, without contacting support — app stores and many sign-in providers require it for any app that creates accounts.",
    ],
  },
  {
    name:  "Customer 360",
    match: /\b(customer|user|client|account) ?360\b/i,
    description:
      "One internal page per user, inside the Staff Console, with everything about them and every action staff can take: profile, accounts and memberships with roles, plan, billing, invoices and payments, usage and limits, the full activity timeline, sessions and devices, support tickets, emails sent, flags, tags and notes — and the actions (suspend, reactivate, sign out everywhere, reset MFA or password, change role or plan or credits with a reason, refund, impersonate, export data, delete) each permission-checked and audited.",
    keyOutputs: ["Single per-user page with every related record", "Full activity timeline for the user", "Every staff action on the user, permission-checked and audited"],
    requirements: [
      "Shows: profile and status; accounts/workspaces and roles; plan, billing, invoices and payments; usage, credits and limits; the full activity timeline; sign-ins, sessions and devices; support tickets; emails sent; flags, tags and internal notes.",
      "Every action staff can take on a user is available from this page — suspend, reactivate, sign out everywhere, reset MFA/password, change role, change plan or credits, refund, impersonate, export data, delete — each gated by staff permission and written to the audit trail with a reason.",
      "Search and filters to reach any user in two steps (email, name, account, plan, status, last active).",
    ],
  },
]

/** Default staff roles when a plan names none — the realm needs at least an owner and support. */
export const DEFAULT_STAFF_ROLES = [
  { name: "Platform Owner", description: "Runs the business: every staff permission, including billing settings and staff management.", capabilities: ["Manage staff and their roles", "Change plans, credits and refunds with a reason", "Every Customer 360 action"] },
  { name: "Support Agent",  description: "Helps customers: reads Customer 360 and takes support actions; cannot touch billing settings or staff.", capabilities: ["Read Customer 360 and activity", "Sign a user out everywhere, reset MFA or password", "Impersonate read-only with a reason"] },
]

interface PdLike {
  coreModules:     Array<{ name: string; description: string; primaryActor?: string; keyOutputs?: string[] }>
  advancedModules: Array<{ name: string; description?: string; rationale?: string }>
  adminRoles:      Array<{ name: string; description: string; capabilities?: string[] }>
  userRoles:       Array<{ name: string }>
}

/**
 * Guarantee the baseline on a product definition. A model-written module that
 * already covers a baseline module (by name, or by the baseline's keywords)
 * is renamed to the canonical name and kept where it is in the list; one the
 * model put in a later release is pulled into the MVP; a missing one is added. A plan
 * with no staff roles gets the default owner + support pair.
 */
export function ensurePlatformBaseline<T extends PdLike>(pd: T, productName: string): { pd: T; changes: string[] } {
  const changes: string[] = []
  const core = [...pd.coreModules]
  let advanced = [...pd.advancedModules]
  const staffActor = pd.adminRoles[0]?.name ?? DEFAULT_STAFF_ROLES[0].name

  for (const b of BASELINE_MODULES) {
    const strip = (n: string) => n.replace(new RegExp(`^${productName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+`, "i"), "")
    const covers = (n: string) => canon(strip(n)) === canon(b.name) || b.match.test(strip(n))

    const inCore = core.findIndex(m => covers(m.name))
    if (inCore >= 0) {
      if (core[inCore].name !== b.name) changes.push(`core module "${core[inCore].name}" is the baseline "${b.name}"`)
      core[inCore] = {
        ...core[inCore],
        name:        b.name,
        description: `${core[inCore].description} ${b.description}`.trim(),
        keyOutputs:  Array.from(new Set([...(core[inCore].keyOutputs ?? []), ...b.keyOutputs])),
      }
      continue
    }
    const inAdvanced = advanced.findIndex(m => covers(m.name))
    if (inAdvanced >= 0) {
      changes.push(`later-release module "${advanced[inAdvanced].name}" moved into the MVP as baseline "${b.name}"`)
      advanced = advanced.filter((_, i) => i !== inAdvanced)
    } else {
      changes.push(`added baseline module "${b.name}"`)
    }
    const actor = b.name === "Access & Permissions" ? (pd.userRoles[0]?.name ?? staffActor) : staffActor
    core.push({ name: b.name, description: b.description, primaryActor: actor, keyOutputs: b.keyOutputs })
  }

  const adminRoles = pd.adminRoles.length ? pd.adminRoles : DEFAULT_STAFF_ROLES
  if (!pd.adminRoles.length) changes.push(`added staff roles ${DEFAULT_STAFF_ROLES.map(r => `"${r.name}"`).join(", ")}`)

  return { pd: { ...pd, coreModules: core, advancedModules: advanced, adminRoles }, changes }
}

/** The baseline as binding text for the spine. */
export function renderBaseline(): string {
  const lines = [
    "PLATFORM BASELINE — mandatory in every version, whatever the scope (these four modules are always MVP):",
  ]
  for (const b of BASELINE_MODULES) {
    lines.push(`  ■ ${b.name}`)
    b.requirements.forEach(r => lines.push(`      - ${r}`))
  }
  lines.push("  Customer roles and staff roles are two separate realms: a staff role never appears on a customer account, membership or customer route, and a customer role never grants staff access.")
  return lines.join("\n")
}
