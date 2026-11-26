// ────────────────────────────────────────────────────────────────────────────
// The founder's own provider key, carried for the length of one piece of work.
//
// A run on the founder's own key (the "own API key" route, ARCHITECTURE §11
// 2026-10-14) opens this once; the model calls inside read it at the provider
// boundary instead of process.env. Ambient for the same reason as
// usage-context.ts: the validation pipeline goes through six stage functions
// before a provider call, and threading a key through every signature is how
// one stage ends up quietly calling on ours.
//
// Inside it, a call must never fall back to a platform key or provider: the
// founder chose to pay for this work with their key, and a silent fallback
// would put it on our bill at their flat-fee price.
// ────────────────────────────────────────────────────────────────────────────

import { AsyncLocalStorage } from "node:async_hooks"

interface OwnKeys {
  anthropic: string
}

const storage = new AsyncLocalStorage<OwnKeys>()

/** Run `fn` with every Anthropic call inside it on the founder's key. */
export function withOwnAnthropicKey<T>(key: string, fn: () => Promise<T>): Promise<T> {
  return storage.run({ anthropic: key }, fn)
}

/** The founder's Anthropic key for the work in progress, if it runs on one. */
export function ownAnthropicKey(): string | null {
  return storage.getStore()?.anthropic ?? null
}
