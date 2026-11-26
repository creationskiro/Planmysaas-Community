// Upgrade Mode credential encryption — AES-256-GCM.
//
// We persist GitHub App installation tokens + Vercel access tokens so a
// scan can be triggered any time without forcing the user back through
// OAuth. Storing those tokens in plaintext is a non-starter — a DB leak
// would compromise every connected repo + Vercel project.
//
// Mirror of /lib/outreach/crypto.ts, intentionally split into its OWN
// master key (UPGRADE_ENC_KEY) so blast radius of a compromised key
// stays scoped to one credential class. Falls back to OUTREACH_ENC_KEY
// in dev environments where ops hasn't provisioned the second key.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

const ALGO    = "aes-256-gcm"
const IV_LEN  = 12
const TAG_LEN = 16
const KEY_LEN = 32

function loadKey(): Buffer {
  const raw = process.env.UPGRADE_ENC_KEY ?? process.env.OUTREACH_ENC_KEY
  if (!raw) {
    throw new Error(
      "UPGRADE_ENC_KEY missing (and OUTREACH_ENC_KEY fallback is also unset). " +
      "Generate with: openssl rand -base64 32 — then add to .env.local. " +
      "Without it, provider credentials cannot be encrypted at rest."
    )
  }
  const buf = raw.length === 64 ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64")
  if (buf.length !== KEY_LEN) {
    throw new Error(
      `UPGRADE_ENC_KEY must decode to ${KEY_LEN} bytes (got ${buf.length}). ` +
      `Regenerate with: openssl rand -base64 32`
    )
  }
  return buf
}

let _cachedKey: Buffer | null = null
function getKey(): Buffer {
  if (!_cachedKey) _cachedKey = loadKey()
  return _cachedKey
}

export function encryptJson(payload: unknown): string {
  const key = getKey()
  const iv = randomBytes(IV_LEN)
  const cipher = createCipheriv(ALGO, key, iv)
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8")
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, ciphertext]).toString("base64")
}

export function decryptJson<T = unknown>(encoded: string): T {
  const key = getKey()
  const blob = Buffer.from(encoded, "base64")
  if (blob.length < IV_LEN + TAG_LEN + 1) {
    throw new Error("decryptJson: input too short to contain IV + tag + ciphertext")
  }
  const iv = blob.subarray(0, IV_LEN)
  const tag = blob.subarray(IV_LEN, IV_LEN + TAG_LEN)
  const ciphertext = blob.subarray(IV_LEN + TAG_LEN)
  const decipher = createDecipheriv(ALGO, key, iv)
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return JSON.parse(plaintext.toString("utf8")) as T
}
