/**
 * Own-AI replay ("script") mode for multi-call generators.
 * ───────────────────────────────────────────────────────────────────────────
 * The blueprint stages (product definition, architecture, feature specs, …)
 * make several model calls each — a draft, consistency-driven refines, one
 * call per module. Rather than re-implementing each stage for the founder's
 * own AI, the stage's own generator is run inside a script: every
 * `generate()` call is answered from the answers the founder's AI has written
 * so far, keyed by a hash of the exact prompt. The first call with no answer
 * stops the run with `ByoNeedsAnswer`, carrying that prompt; the founder's AI
 * writes the answer and the stage is run again from the top. When every call
 * is answered, the generator returns normally and the stage saves exactly as
 * it does on our models — same prompts, same consistency gates, same rows.
 *
 * Inside a script nothing calls a model of ours: `safeParseJSON` does not
 * repair (an unparseable answer is handed back as `ByoBadAnswer`), and the
 * optional critic pass is skipped (lib/ai/tasks/critique-refine.ts) — only
 * the deterministic must-fix refines run, and those are prompts too.
 *
 * Generators that swallow errors must let these two through:
 * `rethrowByoSignal(err)` at the top of the catch.
 */

import { AsyncLocalStorage } from "node:async_hooks"
import { createHash } from "node:crypto"

export interface ByoPrompt {
  key: string
  systemPrompt: string
  userPrompt: string
  /** The caller's output budget — a hint of how long the answer may be. */
  maxTokens: number | null
  jsonMode: boolean
}

export class ByoNeedsAnswer extends Error {
  constructor(public readonly prompt: ByoPrompt) {
    super("Waiting for the founder's AI to answer a prompt")
    this.name = "ByoNeedsAnswer"
  }
}

export class ByoBadAnswer extends Error {
  constructor(public readonly key: string, public readonly problem: string) {
    super(`The answer to prompt ${key} could not be used: ${problem}`)
    this.name = "ByoBadAnswer"
  }
}

interface Script {
  answers: Record<string, string>
  /** Answer text → the prompt it answered, so a parse failure names its prompt. */
  answered: Map<string, string>
  /** Prompts reached with no answer, in call order. */
  pending: ByoPrompt[]
  /** Prompts answered during this run, in call order. */
  used: string[]
  /** The first answer that could not be used, even if a caller swallowed it. */
  bad?: { key: string; problem: string }
}

const store = new AsyncLocalStorage<Script>()

export function promptKey(systemPrompt: string, userPrompt: string): string {
  return createHash("sha256").update(systemPrompt).update("\u0000").update(userPrompt).digest("hex").slice(0, 24)
}

export interface ScriptRun<T> {
  /** The generator's result, when every call it made was answered. */
  result?: T
  /** The first unanswered prompt, when the run stopped on one. */
  next?: ByoPrompt
  /** Every prompt reached with no answer (parallel calls reach several). */
  pending: ByoPrompt[]
  /** An answer that could not be used, when the run stopped on one. */
  bad?: { key: string; problem: string }
  /** The answers this run actually used — the stage's real step count. */
  used: string[]
}

/**
 * Runs `fn` with every model call answered from `answers`. Never throws a
 * script signal: the run's outcome comes back as `next` or `bad`. Any other
 * error is the generator's own and is rethrown.
 */
export async function runScript<T>(answers: Record<string, string>, fn: () => Promise<T>): Promise<ScriptRun<T>> {
  const script: Script = {
    answers,
    answered: new Map(Object.entries(answers).map(([k, v]) => [v, k])),
    pending: [],
    used: [],
  }
  try {
    const result = await store.run(script, fn)
    // A generator that swallowed a signal (and kept going without that
    // answer) must not be taken as finished.
    if (script.bad) return { bad: script.bad, pending: script.pending, used: script.used }
    if (script.pending.length) return { next: script.pending[0], pending: script.pending, used: script.used }
    return { result, pending: [], used: script.used }
  } catch (err) {
    if (err instanceof ByoBadAnswer || script.bad) {
      const bad = script.bad ?? { key: (err as ByoBadAnswer).key, problem: (err as ByoBadAnswer).problem }
      return { bad, pending: script.pending, used: script.used }
    }
    if (err instanceof ByoNeedsAnswer || script.pending.length) {
      return { next: script.pending[0] ?? (err as ByoNeedsAnswer).prompt, pending: script.pending, used: script.used }
    }
    throw err
  }
}

/** True while a script is answering this async context's model calls. */
export function inByoScript(): boolean {
  return store.getStore() != null
}

/**
 * Called by `generate()`: the scripted answer to this prompt, or a stop.
 * Returns null outside a script.
 */
export function scriptedAnswer(opts: { systemPrompt?: string; userPrompt: string; maxTokens?: number; jsonMode?: boolean }): string | null {
  const script = store.getStore()
  if (!script) return null
  const systemPrompt = opts.systemPrompt ?? ""
  const key = promptKey(systemPrompt, opts.userPrompt)
  const answer = script.answers[key]
  if (answer != null) {
    if (!script.used.includes(key)) script.used.push(key)
    return answer
  }
  const prompt: ByoPrompt = {
    key, systemPrompt, userPrompt: opts.userPrompt,
    maxTokens: opts.maxTokens ?? null, jsonMode: !!opts.jsonMode,
  }
  if (!script.pending.some(p => p.key === key)) script.pending.push(prompt)
  throw new ByoNeedsAnswer(prompt)
}

/**
 * Called by `safeParseJSON` when an answer does not parse: inside a script
 * the founder's AI fixes its own answer (no repair call to our models).
 */
export function rejectScriptedAnswer(raw: string, problem: string): void {
  const script = store.getStore()
  if (!script) return
  const key = script.answered.get(raw)
  if (key) {
    script.bad ??= { key, problem }
    throw new ByoBadAnswer(key, problem)
  }
  // Not one of the founder's answers verbatim — still never repair on ours.
  throw new Error(problem)
}

export function isByoSignal(err: unknown): boolean {
  return err instanceof ByoNeedsAnswer || err instanceof ByoBadAnswer
}

/** For catch blocks that swallow errors: let the script's signals through. */
export function rethrowByoSignal(err: unknown): void {
  if (isByoSignal(err)) throw err
}
