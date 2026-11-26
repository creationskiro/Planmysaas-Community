/**
 * The palette the old blueprint generator copied from its own prompt:
 * PlanMySaaS's orange #FF7A00 on our near-black. A design system carrying it
 * was never designed for its product. Client-safe (no AI imports) so the
 * blueprint page can flag it.
 */
export function isPlanMySaasTemplate(input: unknown): boolean {
  const ds = input as { brief?: unknown; colors?: { primary?: Record<string, unknown>; background?: unknown } } | null | undefined
  const p500 = String(ds?.colors?.primary?.["500"] ?? "").toUpperCase()
  const bg = String(ds?.colors?.background ?? "").toLowerCase()
  return !ds?.brief && p500 === "#FF7A00" && (bg === "#111113" || bg === "#0b0b0d" || bg === "")
}
