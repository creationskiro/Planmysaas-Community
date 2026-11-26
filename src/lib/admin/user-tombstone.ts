/**
 * lib/admin/user-tombstone.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * "Deleting" a user in the admin panel does not remove the row — User is in
 * HARD_DELETE_BLOCKED (src/lib/safety/soft-delete-extension.ts) because every
 * workspace, invoice, ledger entry and audit row FK-references the id. Delete
 * is implemented as a TOMBSTONE instead: the PII is overwritten, the account
 * is locked, and the row stays as an anchor.
 *
 * The problem this module fixes: nothing recorded that a row WAS a tombstone.
 * `User` has no `deletedAt` column, so the only trace is the rewritten email.
 * The admin drawer therefore kept every action button live on deleted users —
 * "Force Password Reset" would mail `deleted-…@deleted.local` (a guaranteed
 * hard bounce that costs real sender reputation), "Impersonate" would open a
 * session as a corpse, and "Delete" would re-tombstone an already-dead row.
 *
 * Until a `deletedAt` column exists, the tombstone email is the contract.
 * Keeping the shape in ONE place means the writer (the delete route) and every
 * reader (list API, drawer, guards) cannot drift apart.
 */

/** Domain the delete route rewrites a tombstoned user's email to. */
export const TOMBSTONE_EMAIL_DOMAIN = "@deleted.local"

/** Display name a tombstoned user's `name` is overwritten with. */
export const TOMBSTONE_NAME = "[deleted user]"

/** Build the tombstone email for a user id. Single source of truth. */
export function tombstoneEmailFor(userId: string): string {
  return `deleted-${userId}${TOMBSTONE_EMAIL_DOMAIN}`
}

/**
 * True when this row has already been through the delete flow.
 *
 * Case-insensitive: Postgres `citext` is not in play here and an operator
 * editing a row by hand could easily produce `@Deleted.Local`.
 */
export function isTombstoned(user: { email?: string | null } | null | undefined): boolean {
  const email = user?.email
  if (!email) return false
  return email.toLowerCase().endsWith(TOMBSTONE_EMAIL_DOMAIN)
}
