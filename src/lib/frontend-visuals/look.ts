/**
 * lib/frontend-visuals/look.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Where the rendered screens get their brand from: the blueprint's own design
 * system (stored on the version's `__meta__` page spec, dataNeeds[0]).
 *
 *   storedLook  — read-only. The picker uses it; a page render never generates.
 *   ensureLook  — used by the visuals run (backend). If the blueprint has no
 *                 design system, or still carries the PlanMySaaS palette the old
 *                 generator copied from its own prompt, it makes one for this
 *                 product and saves it on the blueprint, so the Design tab and
 *                 the screens agree.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"
import { generateDesignSystem, isPlanMySaasTemplate, withApplePlatforms } from "@/lib/frontend-blueprint/design-system"
import type { AppleTarget } from "@/lib/platforms/apple"
import { auditDesignSystem } from "@/lib/frontend-blueprint/contrast"
import { lookFromDesignSystem, type ProductLook } from "./art-directions"

async function metaRow(versionId: string) {
  return db.pageSpec.findFirst({
    where:  { frontendBlueprintVersionId: versionId, name: "__meta__" },
    select: { id: true, dataNeeds: true, notes: true },
  })
}

function storedDesignSystem(row: { dataNeeds: unknown } | null): unknown {
  return Array.isArray(row?.dataNeeds) ? (row.dataNeeds as unknown[])[0] ?? null : null
}

/** The product's look as stored — null when there is none worth using. */
export async function storedLook(versionId: string): Promise<ProductLook | null> {
  const ds = storedDesignSystem(await metaRow(versionId))
  if (!ds || isPlanMySaasTemplate(ds)) return null
  return lookFromDesignSystem(ds)
}

/** The product's look, making and saving a design system first if needed. */
export async function ensureLook(args: {
  versionId: string
  product: { name: string; category: string; audience: string; problem: string }
  /** Apple platforms the product ships on — the design system gets its
   *  Liquid Glass section (lib/platforms/apple.ts). */
  applePlatforms?: AppleTarget[]
  /** The founder's existing brand colours (project brief). */
  brandColors?: string[]
}): Promise<ProductLook | null> {
  const apple = args.applePlatforms ?? []
  const row = await metaRow(args.versionId)
  const existing = storedDesignSystem(row)
  if (existing && !isPlanMySaasTemplate(existing)) {
    // A design system made before the Apple rule, for a product that ships on
    // Apple platforms: add the section in place rather than regenerate a look
    // the founder may already have chosen.
    const stored = existing as Parameters<typeof withApplePlatforms>[0] & { apple?: unknown }
    if (row && apple.length && !stored.apple && stored.colors?.primary && Array.isArray(stored.componentTokens)) {
      const upgraded = withApplePlatforms(stored, apple)
      await db.pageSpec.update({ where: { id: row.id }, data: { dataNeeds: [upgraded as unknown as Prisma.InputJsonValue] } })
        .catch(err => console.warn("[visuals] could not add the Apple section:", (err as Error)?.message))
    }
    return lookFromDesignSystem(existing)
  }

  const ds = await generateDesignSystem({
    ctx: `Product: ${args.product.name}\nCategory: ${args.product.category}\nAudience: ${args.product.audience}\nProblem: ${args.product.problem || "N/A"}`,
    productName: args.product.name,
    timeoutMs: 120000,
    applePlatforms: apple,
    brandColors: args.brandColors,
  })
  if (!ds) return null

  const contrast = auditDesignSystem(ds)
  if (row) {
    let notes: Record<string, unknown> = {}
    try { notes = row.notes ? JSON.parse(row.notes) : {} } catch { /* keep going with fresh notes */ }
    await db.pageSpec.update({
      where: { id: row.id },
      data:  { dataNeeds: [ds as unknown as Prisma.InputJsonValue], notes: JSON.stringify({ ...notes, contrast }) },
    })
  } else {
    await db.pageSpec.create({
      data: {
        frontendBlueprintVersionId: args.versionId, name: "__meta__", route: "__meta__",
        purpose: "Blueprint metadata", components: [], dataNeeds: [ds as unknown as Prisma.InputJsonValue],
        notes: JSON.stringify({ contrast }),
      },
    })
  }
  return lookFromDesignSystem(ds)
}
