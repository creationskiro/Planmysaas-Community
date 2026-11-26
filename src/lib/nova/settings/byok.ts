/**
 * Anthropic auth resolver — platform key only.
 *
 * BYOK (user / workspace Anthropic keys) was removed in 2026-04-30: we
 * don't want users wiring their own keys, since the credit model assumes
 * platform-billed Anthropic calls. This resolver remains as a stable
 * call-site for `chat`, `run-with-nova`, and the loop, but always
 * returns `process.env.ANTHROPIC_API_KEY` with `isUserOwned: false` —
 * which keeps credit debits flowing through the normal path.
 */

export interface ResolvedAnthropicAuth {
  apiKey:      string | undefined
  source:      "platform"
  /** Always false — we never run on a user-owned Anthropic key. */
  isUserOwned: false
}

export async function resolveAnthropicAuth(_args: {
  userId?:      string
  workspaceId?: string
}): Promise<ResolvedAnthropicAuth> {
  return {
    apiKey:      process.env.ANTHROPIC_API_KEY,
    source:      "platform",
    isUserOwned: false,
  }
}
