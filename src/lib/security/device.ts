// ────────────────────────────────────────────────────────────────────────────
// Device recognition — one bit: have we seen this user on this device before?
// Used only to decide whether to fire the security-notification email. This is
// NOT a device trust system.
//
// The fingerprint was sha256(ip + userAgent), which made a new IP look like a
// new device. On mobile data, CGNAT or any dynamic-IP connection that is most
// logins, and the numbers showed it: one account had 111 device records across
// four distinct browsers, so it had been told about a "new device" roughly a
// hundred times for four. An alert that fires on ordinary behaviour is an
// alert people learn to ignore, which costs more security than it buys.
//
// It is sha256(userAgent) now, so "new device" means what the email says it
// means — a browser and OS this account has not signed in from. The honest
// trade: someone using the same browser and OS from another country no longer
// triggers it. Country would be the right second factor, but this deployment
// sits behind Coolify with no CDN, so no geo header ever arrives (see
// src/lib/geo.ts) and there is nothing to compare.
// ────────────────────────────────────────────────────────────────────────────

import { createHash } from "crypto"
import { db } from "@/lib/db"
import { sendNewDeviceLoginEmail, sendLoginNotificationEmail } from "@/lib/email/send"

export function fingerprint(_ip: string | undefined, userAgent: string | undefined): string {
  // `_ip` is kept in the signature so every caller stays valid, and ignored on
  // purpose — see the note above. Passing it again would quietly restore the
  // behaviour this exists to remove.
  return createHash("sha256")
    .update(`${userAgent ?? ""}`)
    .digest("hex")
}

/** Very small UA → friendly label summary for the email. */
export function summariseDevice(userAgent: string | undefined): string {
  if (!userAgent) return "Unknown device"
  const ua = userAgent.toLowerCase()
  const browser =
    ua.includes("edg/")       ? "Edge" :
    ua.includes("chrome/")    ? "Chrome" :
    ua.includes("safari/") && !ua.includes("chrome/") ? "Safari" :
    ua.includes("firefox/")   ? "Firefox" :
    "Browser"
  const os =
    ua.includes("iphone")     ? "iPhone" :
    ua.includes("ipad")       ? "iPad" :
    ua.includes("android")    ? "Android" :
    ua.includes("mac os x")   ? "Mac" :
    ua.includes("windows")    ? "Windows" :
    ua.includes("linux")      ? "Linux" :
    "Device"
  return `${browser} · ${os}`
}

/**
 * Called at the end of a successful login. If we've never seen this
 * (userId, ip+ua) combo, records it and fires the new-device email.
 * Idempotent + fire-and-forget safe: call with await for correctness but
 * failures are logged, not thrown.
 */
export async function noticeLoginAndMaybeNotify(opts: {
  userId:     string
  email:      string
  name:       string | null
  ip?:        string
  userAgent?: string
  method:     "password" | "google"
}): Promise<void> {
  try {
    const hash = fingerprint(opts.ip, opts.userAgent)
    const existing = await db.knownDevice.findUnique({
      where: { userId_hash: { userId: opts.userId, hash } },
    })
    const label = summariseDevice(opts.userAgent)
    const isNewDevice = !existing

    // Two things have to be known before the receipt can be written honestly,
    // and both are cheap counts.
    const [knownCount, sameLabelSeen] = await Promise.all([
      db.knownDevice.count({ where: { userId: opts.userId } }),
      db.knownDevice.count({ where: { userId: opts.userId, label, hash: { not: hash } } }),
    ])

    // The receipt goes out for EVERY sign-in, known device or not, so the
    // account always has a trail — EXCEPT the first one. Signing up and
    // immediately being told "here is a record of a sign-in" is noise at the
    // one moment a new account is forming an opinion of us, and the reader
    // has no trail to compare it against yet. The new-device alert below has
    // always skipped this case for the same reason.
    const firstEverSignIn = knownCount === 0

    // Whether a second email is actually coming. The receipt tells the reader
    // "a separate security notice is on its way", and the alert below is
    // suppressed both on a first sign-in and when this browser is already
    // known under an older fingerprint — so passing raw isNewDevice made the
    // receipt promise an email that was never going to arrive. Every new
    // account hit that path.
    const alertWillFollow = isNewDevice && !firstEverSignIn && sameLabelSeen === 0

    // Sent without await and with its own catch — a mail provider having a bad
    // minute must never be the reason a sign-in appears to fail.
    if (!firstEverSignIn) {
      void sendLoginNotificationEmail(opts.email, {
        name:        opts.name ?? "there",
        ip:          opts.ip,
        userAgent:   opts.userAgent,
        deviceLabel: label,
        loggedInAt:  new Date(),
        method:      opts.method,
        isNewDevice: alertWillFollow,
      }).catch((e: any) => console.error("[security/device] sign-in receipt failed:", e?.message))
    }

    if (existing) {
      // Known device — just bump lastSeen, no security alert.
      await db.knownDevice.update({
        where: { id: existing.id },
        data:  { lastSeen: new Date() },
      })
      return
    }

    await db.knownDevice.create({
      data: { userId: opts.userId, hash, label },
    })

    // Only send the notification if the user has at least one other known
    // device — suppresses the noisy FIRST-ever login right after signup,
    // where every login is from a "new" device by definition.
    const otherCount = await db.knownDevice.count({
      where: { userId: opts.userId, hash: { not: hash } },
    })
    if (otherCount === 0) return

    // Already know this browser and OS under an older fingerprint? Then this
    // is not a new device, it is the same one arriving under the new scheme.
    //
    // Every row written before this change hashed the IP as well, so without
    // this check the switch would hand all 148 accounts one more "new device"
    // email for hardware they have been using all along. Going forward the
    // label is derived from the same user agent the hash is, so a matching
    // label and a new hash can only mean exactly this case.
    if (sameLabelSeen > 0) {
      console.log(`[security/device] ${opts.userId}: "${label}" already known under an older fingerprint — no email.`)
      return
    }

    await sendNewDeviceLoginEmail(opts.email, {
      name:        opts.name ?? "there",
      ip:          opts.ip,
      userAgent:   opts.userAgent,
      deviceLabel: label,
      loggedInAt:  new Date(),
      method:      opts.method,
    })
  } catch (err: any) {
    console.error("[security/device] notify failed:", err?.message)
  }
}
