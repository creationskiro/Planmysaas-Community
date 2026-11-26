// Retry wrapper for OpenAI / Anthropic calls.
// Retries on transient failures (429, 5xx, network) with exponential backoff.
// Does NOT retry on 4xx client errors other than 429 (bad request stays bad).

const TRANSIENT_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504])

export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { max?: number; baseMs?: number; label?: string } = {}
): Promise<T> {
  const max = opts.max ?? 3
  const baseMs = opts.baseMs ?? 1000
  const label = opts.label ?? "ai-call"

  let lastErr: any
  for (let attempt = 0; attempt <= max; attempt++) {
    try {
      return await fn()
    } catch (err: any) {
      lastErr = err
      const status = err?.status ?? err?.response?.status
      const isTransient = !status || TRANSIENT_STATUSES.has(status)
      if (!isTransient || attempt === max) {
        console.error(`[${label}] giving up after ${attempt + 1} attempt(s):`, err?.message ?? err)
        throw err
      }
      const wait = baseMs * Math.pow(2, attempt) + Math.floor(Math.random() * 250)
      console.warn(`[${label}] attempt ${attempt + 1} failed (${status ?? "network"}), retrying in ${wait}ms`)
      await new Promise((r) => setTimeout(r, wait))
    }
  }
  throw lastErr
}
