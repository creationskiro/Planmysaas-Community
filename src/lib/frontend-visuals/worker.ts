// ────────────────────────────────────────────────────────────────────────────
// The visuals run, in two phases with the founder's decision in between.
//
//   probeDirections()   work out what this product actually ships and which of
//                       its screens carry weight, write the copy deck for them,
//                       then render ONE screen — the most important one — in
//                       each of the three art directions.
//                       → status "awaiting-choice"
//
//   renderAllScreens()  render the screens the founder kept, in the direction
//                       they chose, most important first.
//                       → status "complete"
//
// Splitting it this way is what makes the decision cheap: three images to settle
// the look and the screen list, not sixty.
//
// Why the founder sees the list before it renders: the run used to draw a fixed
// twenty screens whatever the product was, so a browser extension got four
// settings pages and no popup. Now the planner proposes, the founder trims, and
// only what survives is paid for. Rendering the wrong screen beautifully is the
// most expensive thing this pipeline can do.
//
// Each page is a fresh generation, NOT an edit of the chosen probe. That was
// the first design and it was wrong: the editing endpoint holds so closely to
// its input that a settings page came back as the deals table with a different
// title — twenty screens that were one screen. The art direction's spec is
// concrete enough (exact hexes, exact pixel sizes, exact type scale) that a
// fresh generation lands on the same visual language anyway, while being free
// to draw a genuinely different layout. Consistency comes from the spec; the
// reference image only cost us variety.
//
// Failure policy, following the tutorial worker: a failed phase is fatal and
// refunds; a single screen that fails inside a successful phase is not — it is
// recorded with its error and the founder still gets the rest, and can retry
// that one screen on its own.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { storage } from "@/lib/storage"
import { billRunQuietly, refund } from "@/lib/credits/ledger"
import { CREDIT_COSTS } from "@/lib/credits/plans"
import { generateImage, IMAGE_MODELS, imageGenerationConfigured, type ImageQuality } from "@/lib/ai/image"
import { directionsFor, findDirection } from "./art-directions"
import { ensureLook, storedLook } from "./look"
import { loadBlueprintContext } from "@/lib/blueprint/context"
import { detectApplePlatforms, type AppleTarget } from "@/lib/platforms/apple"
import { buildScreenPrompt, buildDirectionProbePrompt, type ProductContext } from "./prompt"
import { planSurfaces, byImportance } from "./surface-plan"
import { planScreenCopy } from "./screen-copy"
import { deviceSpec } from "./devices"
import { readVisuals, writeVisuals, patchJob, mirrorToPageSpec, type RenderedScreen } from "./store"
import type { ScreenCopy, VisualVariant } from "./types"
import { currentUsageContext, inRun } from "@/lib/ai/usage-context"

/** The most screens a run will render. The planner is allowed — and told — to
 *  return fewer when fewer is honest, which is where the saving comes from. */
export const MAX_SCREENS = 20

/** Images in flight at once. Three keeps a run near three minutes without
 *  walking into the images rate limit on a busy workspace. */
const CONCURRENCY = 3

/**
 * Quality per screen.
 *
 * `high` is the floor for anything with readable text — OpenAI's guide names
 * quality as the setting that decides whether small UI labels come out legible,
 * so nothing here drops below it. The hero tier is a dial rather than a literal
 * because a higher tier has never been exercised on this account: set
 * OPENAI_IMAGE_HERO_QUALITY=xhigh to spend more on the screens that carry the
 * product, and the rest of the run is unaffected.
 */
const HERO_QUALITY = (process.env.OPENAI_IMAGE_HERO_QUALITY ?? "high") as ImageQuality
const BASE_QUALITY: ImageQuality = "high"
const HERO_FROM_IMPORTANCE = 9

function qualityFor(importance: number): ImageQuality {
  return importance >= HERO_FROM_IMPORTANCE ? HERO_QUALITY : BASE_QUALITY
}

function slugify(route: string, fallback: string): string {
  const base = route.replace(/^\//, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "")
  return (base || fallback.toLowerCase().replace(/[^a-z0-9]+/g, "-")).slice(0, 60) || "screen"
}

async function upload(projectId: string, versionId: string, name: string, bytes: Buffer, mime: string): Promise<string> {
  if (!storage.configured()) throw new Error("object storage is not configured — cannot keep rendered screens")
  const ext = mime === "image/webp" ? "webp" : mime === "image/jpeg" ? "jpg" : "png"
  const put = await storage.put({
    path: `projects/${projectId}/ui-visuals/${versionId}/${name}.${ext}`,
    data: bytes,
    contentType: mime,
  })
  if (!put) throw new Error("storage refused the upload")
  return put.url
}

async function loadProduct(projectId: string): Promise<{
  ctx: ProductContext; problem: string; currency: string; models: string[]
  platforms: string[]; apple: AppleTarget[]; brandColors: string[]
}> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      idea: true,
      technicalDesignVersions: { orderBy: { createdAt: "desc" }, take: 1, include: { dataModels: true } },
    },
  })
  if (!project) throw new Error("project not found")
  const audience = project.idea?.targetAudience ?? "software teams"
  const declared = [project.targetPlatform, project.idea?.targetPlatform]
    .flatMap(v => (Array.isArray(v) ? v : []))
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
  // The same reading the blueprint spine makes, so the screens and the plan
  // agree on which Apple platforms exist.
  const { spine } = await loadBlueprintContext(projectId).catch(() => ({ spine: null }))
  const apple = spine?.applePlatforms ?? detectApplePlatforms({
    targetPlatform: [declared, project.projectType ?? ""],
    tech: [project.techStack, project.idea?.techPrefs ?? ""],
  })
  return {
    platforms: [...new Set(declared)],
    apple,
    brandColors: spine?.brief.brief.brand?.colors ?? [],
    ctx: { name: project.name, category: project.category || "software", audience },
    problem: project.idea?.problemStatement ?? "",
    // The project brief's currency (set by the founder or by their market); a
    // product in the right currency reads as real. Text hints only as a
    // fallback, and USD when nothing says otherwise.
    currency: spine?.brief.currency
      || (/india|bharat|indian|inr|₹/i.test(`${audience} ${project.idea?.problemStatement ?? ""}`) ? "INR (₹)" : "USD ($)"),
    models: project.technicalDesignVersions?.[0]?.dataModels?.map(m => m.name) ?? [],
  }
}

/** Phase 1 — decide the screens, write the copy, render one screen per direction. */
export async function probeDirections(args: {
  versionId: string
  projectId: string
  workspaceId: string
  userId: string
}): Promise<void> {
  return inRun(
    { action: "frontend-visuals", workspaceId: args.workspaceId, userId: args.userId, projectId: args.projectId, purposePrefix: "visuals" },
    () => probeDirectionsInner(args),
  )
}

async function probeDirectionsInner(args: {
  versionId: string
  projectId: string
  workspaceId: string
  userId: string
}): Promise<void> {
  const { versionId, projectId } = args
  try {
    if (!imageGenerationConfigured()) throw new Error("OPENAI_API_KEY is not set")
    await patchJob(versionId, { status: "directions", progress: 4, startedAt: new Date().toISOString(), error: undefined })

    const product = await loadProduct(projectId)
    // The screens wear THIS product's brand, from its own design system — made
    // now if the blueprint has none, or only the palette the old generator
    // copied from PlanMySaaS.
    const look = await ensureLook({ versionId, product: { ...product.ctx, problem: product.problem }, applePlatforms: product.apple, brandColors: product.brandColors })
    const directions = directionsFor(look)
    const pages = await db.pageSpec.findMany({
      where: { frontendBlueprintVersionId: versionId, NOT: { name: "__meta__" } },
      select: { name: true, route: true, purpose: true },
    })

    // What does this thing actually ship, and which screens matter?
    const plan = await planSurfaces({
      productName: product.ctx.name,
      category: product.ctx.category,
      audience: product.ctx.audience,
      problem: product.problem,
      pages,
      dataModels: product.models,
      platforms: product.platforms,
      applePlatforms: product.apple.map(a => a.platform),
      max: MAX_SCREENS,
    })
    await patchJob(versionId, { progress: 12, plan })

    const deck = await planScreenCopy({
      productName: product.ctx.name,
      category: product.ctx.category,
      audience: product.ctx.audience,
      problem: product.problem,
      currency: product.currency,
      productKind: plan.productKind,
      screens: plan.screens,
    })
    await writeVisuals(versionId, { screens: deck as RenderedScreen[], job: { progress: 20 } as any })

    // The probe is the most important screen in the plan. It used to be the
    // dashboard unconditionally, which settled the look on a screen some
    // products do not have — and drew three identical dashboards for a product
    // whose homepage was the thing being judged.
    const probeCopy: ScreenCopy = byImportance(deck)[0] ?? deck[0]
    const probeDevice = deviceSpec(probeCopy.device)

    const variants: VisualVariant[] = []
    let costUsd = 0
    for (const direction of directions) {
      const image = await generateImage({
        prompt: buildDirectionProbePrompt({ product: product.ctx, copy: probeCopy, direction }),
        model: IMAGE_MODELS.fast,
        quality: qualityFor(probeCopy.importance),
        size: probeDevice.size,
        label: `visuals.probe.${direction.id}`,
      })
      const url = await upload(projectId, versionId, `direction-${direction.id}`, image.bytes, image.mime)
      costUsd += image.costUsd
      variants.push({ directionId: direction.id, url, model: image.model, createdAt: new Date().toISOString(), costUsd: image.costUsd })
      await patchJob(versionId, { progress: 20 + Math.round((variants.length / directions.length) * 60), directions: variants, costUsd })
    }

    await patchJob(versionId, { status: "awaiting-choice", progress: 100, directions: variants, costUsd })
  } catch (err: any) {
    console.error("[visuals.probe] failed:", err?.message ?? err)
    await patchJob(versionId, { status: "failed", error: String(err?.message ?? err).slice(0, 300) }).catch(() => {})
    await refund({
      workspaceId: args.workspaceId,
      amount: CREDIT_COSTS["frontend-visuals"],
      projectId,
      userId: args.userId,
      reason: "UI visuals run failed before any screen was rendered",
    }).catch(() => {})
  }
}

/** Phase 2 — render the kept screens against the chosen direction. */
export async function renderAllScreens(args: {
  versionId: string
  projectId: string
  directionId: string
  /** Routes the founder kept. Absent means every planned screen. */
  selectedRoutes?: string[]
}): Promise<void> {
  const { versionId, projectId, directionId } = args
  try {
    const state = await readVisuals(versionId)
    const product = await loadProduct(projectId)
    const look = (await storedLook(versionId)) ?? (await ensureLook({ versionId, product: { ...product.ctx, problem: product.problem }, applePlatforms: product.apple, brandColors: product.brandColors }))
    const direction = findDirection(directionId, look)
    if (!direction) throw new Error(`unknown art direction "${directionId}"`)
    if (state.screens.length === 0) throw new Error("no copy deck to render")

    const keep = args.selectedRoutes?.length
      ? new Set(args.selectedRoutes.map(r => r.toLowerCase()))
      : null

    // The deck is stored in plan order and kept that way, so the gallery reads
    // as a product rather than as a leaderboard. Only the render ORDER is by
    // importance, so the screens that matter exist first — which is what makes
    // a run that dies halfway still useful.
    const results: RenderedScreen[] = [...state.screens]
    const queue = byImportance(
      state.screens
        .map((s, index) => ({ ...s, index }))
        .filter(s => !keep || keep.has(s.route.toLowerCase())),
    )
    if (queue.length === 0) throw new Error("no screens were selected to render")

    await patchJob(versionId, {
      status: "rendering", progress: 0, directionId,
      selectedRoutes: queue.map(q => q.route),
      renderedCount: 0, totalCount: queue.length, error: undefined,
    })

    let done = 0
    let costUsd = state.job.costUsd ?? 0

    const renderOne = async (item: (typeof queue)[number]) => {
      const copy = state.screens[item.index]
      try {
        const image = await generateImage({
          prompt: buildScreenPrompt({ product: product.ctx, copy, direction, withReference: false }),
          model: IMAGE_MODELS.fast,
          quality: qualityFor(copy.importance),
          size: deviceSpec(copy.device).size,
          label: `visuals.screen.${copy.route}`,
        })
        const url = await upload(projectId, versionId, slugify(copy.route, copy.name), image.bytes, image.mime)
        results[item.index] = { ...copy, url, model: image.model, costUsd: image.costUsd, error: undefined }
        costUsd += image.costUsd
        await mirrorToPageSpec(versionId, copy.route, url).catch(() => {})
      } catch (err: any) {
        // Non-fatal: the rest of the deck plus a named failure beats nothing.
        console.error(`[visuals.screen] ${copy.route} failed:`, err?.message ?? err)
        results[item.index] = { ...copy, error: String(err?.message ?? err).slice(0, 200) }
      } finally {
        done++
        await writeVisuals(versionId, {
          screens: results,
          job: { progress: Math.round((done / queue.length) * 100), renderedCount: done, costUsd } as any,
        }).catch(() => {})
      }
    }

    // Fixed-size worker pool over the queue.
    let cursor = 0
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        while (cursor < queue.length) await renderOne(queue[cursor++])
      }),
    )

    const failed = queue.filter(q => results[q.index]?.error).length
    await writeVisuals(versionId, {
      screens: results,
      job: {
        status: "complete", progress: 100, directionId,
        renderedCount: queue.length - failed, totalCount: queue.length,
        costUsd, finishedAt: new Date().toISOString(),
        error: failed ? `${failed} screen${failed > 1 ? "s" : ""} could not be rendered — retry them individually` : undefined,
      } as any,
    })
    // Metered credits: the screens are the costly part of visuals — bill them
    // once any rendered (a no-op on fixed credits, where the probe paid).
    const who = currentUsageContext()
    if (who?.workspaceId && queue.length - failed > 0) {
      await billRunQuietly({ workspaceId: who.workspaceId, action: "frontend-visuals.render", userId: who.userId, projectId })
    }
  } catch (err: any) {
    console.error("[visuals.render] failed:", err?.message ?? err)
    await patchJob(versionId, { status: "failed", error: String(err?.message ?? err).slice(0, 300) }).catch(() => {})
  }
}

/** Re-render one screen in the run's chosen direction. */
export async function renderSingleScreen(args: {
  versionId: string
  projectId: string
  route: string
}): Promise<void> {
  const state = await readVisuals(args.versionId)
  const direction = findDirection(state.job.directionId, await storedLook(args.versionId))
  if (!direction) throw new Error("this blueprint has no chosen art direction yet")

  const index = state.screens.findIndex(s => s.route === args.route)
  if (index === -1) throw new Error(`no screen for route ${args.route}`)

  const product = await loadProduct(args.projectId)
  const copy = state.screens[index]
  const image = await generateImage({
    prompt: buildScreenPrompt({ product: product.ctx, copy, direction, withReference: false }),
    model: IMAGE_MODELS.fast,
    quality: qualityFor(copy.importance),
    size: deviceSpec(copy.device).size,
    label: `visuals.retry.${copy.route}`,
  })
  const url = await upload(args.projectId, args.versionId, slugify(copy.route, copy.name), image.bytes, image.mime)

  const screens = [...state.screens]
  screens[index] = { ...copy, url, model: image.model, costUsd: image.costUsd, error: undefined }
  await writeVisuals(args.versionId, {
    screens,
    job: { costUsd: (state.job.costUsd ?? 0) + image.costUsd } as any,
  })
  await mirrorToPageSpec(args.versionId, copy.route, url).catch(() => {})
}
