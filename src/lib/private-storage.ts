// ────────────────────────────────────────────────────────────────────────────
// What a founder writes stays theirs, even in a shared browser.
//
// Some private things live only in the browser: Nova's conversations, Growth's
// brand voice and keywords. They were stored under one key per browser, so
// whoever signed in next — a teammate on a shared laptop, a second account,
// an admin impersonating — was shown the previous person's chats.
//
// Now every private key carries the signed-in user's id, the unscoped keys
// from before are deleted (their contents mix accounts and can't be given
// back to an owner), and signing out removes all of it.
// ────────────────────────────────────────────────────────────────────────────

/** Browser keys that hold a founder's private content. */
export const PRIVATE_STORAGE_KEYS = [
  "nova_conversations",
  "pms_growth_settings",
  "pms-wizard-draft-v1",
] as const

export type PrivateStorageKey = (typeof PRIVATE_STORAGE_KEYS)[number]

/** The key for this user's copy, or null when nobody is signed in — then
 *  nothing private is written at all. */
export function userStorageKey(base: PrivateStorageKey, userId: string | null | undefined): string | null {
  return userId ? `${base}:${userId}` : null
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    return null
  }
}

/** Delete the unscoped keys written before keys carried a user id. */
export function forgetSharedPrivateStorage(): void {
  const s = storage()
  if (!s) return
  for (const base of PRIVATE_STORAGE_KEYS) {
    try { s.removeItem(base) } catch { /* blocked storage */ }
  }
}

/** Delete every user's private content in this browser — on sign-out. */
export function clearPrivateStorage(): void {
  const s = storage()
  if (!s) return
  try {
    const doomed: string[] = []
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k && PRIVATE_STORAGE_KEYS.some(base => k === base || k.startsWith(`${base}:`))) doomed.push(k)
    }
    for (const k of doomed) s.removeItem(k)
  } catch { /* blocked storage */ }
}
