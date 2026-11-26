// ────────────────────────────────────────────────────────────────────────────
// A founder's own AI provider keys (AiProviderKey) — save, read, remove.
//
// AES-256-GCM at rest, under its own master key (AI_KEYS_ENC_KEY) so a leak of
// another credential class's key doesn't open these; falls back to
// UPGRADE_ENC_KEY / OUTREACH_ENC_KEY where ops hasn't provisioned it yet. The
// plaintext is checked with the provider before it is saved, never returned to
// a client, and only decrypted on the server for a run.
// ────────────────────────────────────────────────────────────────────────────

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { db } from "@/lib/db"
import { ANTHROPIC_API_VERSION } from "@/lib/ai/router"

export type KeyProvider = "anthropic"

const ALGO = "aes-256-gcm"
const IV_LEN = 12
const TAG_LEN = 16

function masterKey(): Buffer {
  const raw = process.env.AI_KEYS_ENC_KEY ?? process.env.UPGRADE_ENC_KEY ?? process.env.OUTREACH_ENC_KEY
  if (!raw) throw new Error("AI_KEYS_ENC_KEY missing — generate with: openssl rand -base64 32")
  const buf = raw.length === 64 ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64")
  if (buf.length !== 32) throw new Error(`AI_KEYS_ENC_KEY must decode to 32 bytes (got ${buf.length}).`)
  return buf
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_LEN)
  const cipher = createCipheriv(ALGO, masterKey(), iv)
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")
}

export function decryptSecret(encoded: string): string {
  const blob = Buffer.from(encoded, "base64")
  if (blob.length < IV_LEN + TAG_LEN + 1) throw new Error("decryptSecret: input too short")
  const decipher = createDecipheriv(ALGO, masterKey(), blob.subarray(0, IV_LEN))
  decipher.setAuthTag(blob.subarray(IV_LEN, IV_LEN + TAG_LEN))
  return Buffer.concat([decipher.update(blob.subarray(IV_LEN + TAG_LEN)), decipher.final()]).toString("utf8")
}

export class KeyError extends Error {
  constructor(public code: "invalid_format" | "rejected" | "unreachable", message: string) {
    super(message)
  }
}

/** Anthropic keys look like sk-ant-…; anything else is a paste mistake. */
export function looksLikeAnthropicKey(raw: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(raw)
}

/** Ask Anthropic whether the key works — a free call (lists models). */
export async function checkAnthropicKey(raw: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  let res: Response
  try {
    res = await fetchImpl("https://api.anthropic.com/v1/models?limit=1", {
      headers: { "x-api-key": raw, "anthropic-version": ANTHROPIC_API_VERSION },
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new KeyError("unreachable", "Couldn't reach Anthropic to check the key. Try again in a minute.")
  }
  if (res.status === 401 || res.status === 403) {
    throw new KeyError("rejected", "Anthropic rejected this key. Check it in console.anthropic.com and paste it again.")
  }
  if (!res.ok) throw new KeyError("unreachable", `Anthropic answered ${res.status} while checking the key. Try again in a minute.`)
}

export interface KeyStatus {
  provider: KeyProvider
  last4: string
  useForRuns: boolean
  createdAt: string
  lastUsedAt: string | null
  lastError: string | null
}

export async function saveAnthropicKey(userId: string, raw: string, opts: { check?: typeof checkAnthropicKey } = {}): Promise<KeyStatus> {
  const key = raw.trim()
  if (!looksLikeAnthropicKey(key)) {
    throw new KeyError("invalid_format", "That doesn't look like an Anthropic API key (it starts with sk-ant-).")
  }
  await (opts.check ?? checkAnthropicKey)(key)
  const data = { ciphertext: encryptSecret(key), last4: key.slice(-4), lastError: null }
  const row = await db.aiProviderKey.upsert({
    where: { userId_provider: { userId, provider: "anthropic" } },
    create: { userId, provider: "anthropic", ...data },
    update: data,
  })
  return toStatus(row)
}

export async function getKeyStatus(userId: string): Promise<KeyStatus | null> {
  const row = await db.aiProviderKey.findUnique({ where: { userId_provider: { userId, provider: "anthropic" } } })
  return row ? toStatus(row) : null
}

/** The founder's decrypted Anthropic key, or null when none is saved. Server only. */
export async function loadAnthropicKey(userId: string): Promise<string | null> {
  const row = await db.aiProviderKey.findUnique({
    where: { userId_provider: { userId, provider: "anthropic" } },
    select: { ciphertext: true },
  })
  if (!row) return null
  try {
    return decryptSecret(row.ciphertext)
  } catch (e) {
    console.error(`[user-keys] could not decrypt the key of ${userId}:`, (e as Error)?.message)
    return null
  }
}

/** Turn running validations on the saved key on or off. */
export async function setUseForRuns(userId: string, on: boolean): Promise<KeyStatus | null> {
  await db.aiProviderKey.updateMany({ where: { userId, provider: "anthropic" }, data: { useForRuns: on } })
  return getKeyStatus(userId)
}

/** Removing a key deletes it: a secret is not soft-deleted. */
export async function removeAnthropicKey(userId: string): Promise<boolean> {
  const r = await db.aiProviderKey.deleteMany({ where: { userId, provider: "anthropic" } })
  return r.count > 0
}

/** Stamp a run's use of the key, and the provider's refusal if there was one. */
export async function noteKeyUse(userId: string, error: string | null): Promise<void> {
  await db.aiProviderKey.updateMany({
    where: { userId, provider: "anthropic" },
    data: { lastUsedAt: new Date(), lastError: error ? error.slice(0, 300) : null },
  }).catch(() => null)
}

function toStatus(row: { provider: string; last4: string; useForRuns: boolean; createdAt: Date; lastUsedAt: Date | null; lastError: string | null }): KeyStatus {
  return {
    provider: row.provider as KeyProvider,
    last4: row.last4,
    useForRuns: row.useForRuns,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    lastError: row.lastError,
  }
}
