import { db } from "@/lib/db"
import { getProjectValidationContext } from "./get-validation-context"
import { formatProjectValidationForPrompt } from "./format-for-prompt"
import { readValidationContext, formatValidationContextForPrompt } from "@/lib/idea-validation/promotion-context"

/**
 * ONE source for the "here's what validation actually found" prompt block that
 * grounds a build studio in the real validation data — verdict, personas,
 * TAM/SAM/SOM, real competitors, willingness-to-pay, primary channel, risks.
 *
 * Every studio should inject this so the whole plan (UI/UX, layout, SEO,
 * tech, phases, docs) is built ON the validation, not re-guessed — so the
 * founder's validation work is never wasted.
 *
 * Prefers the deep, live validation context; falls back to the promoted
 * snapshot for older projects. Returns "" when a project has no validation
 * (e.g. manually-created projects) so callers can inject unconditionally.
 */
export async function getValidationPromptBlock(projectId: string): Promise<string> {
  // 1. Deep, section-level context (richest — same source the grounded
  //    generators already use).
  try {
    const deep = formatProjectValidationForPrompt(await getProjectValidationContext(projectId))
    if (deep && deep.trim()) return deep
  } catch {
    /* fall through to the snapshot */
  }
  // 2. Promoted snapshot fallback.
  try {
    const proj = await db.project.findUnique({
      where:  { id: projectId },
      select: { validationContextJson: true },
    })
    const snap = readValidationContext(proj?.validationContextJson)
    return snap ? formatValidationContextForPrompt(snap) : ""
  } catch {
    return ""
  }
}
