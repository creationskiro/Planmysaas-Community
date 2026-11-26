// ────────────────────────────────────────────────────────────────────────────
// Deciding which screens are worth drawing, before drawing any.
//
// This step did not exist. In its place was a hardcoded list of twenty screen
// names — landing, sign up, log in, onboarding, dashboard, list, detail, form,
// search, empty state, notifications, four settings pages, two admin pages,
// analytics, error, account, help — applied to every product regardless of what
// the product was.
//
// For a CRM that list is roughly right. For a browser extension that converts
// files it is almost entirely wrong: the run produced four settings screens and
// two admin screens, and no popup, no pricing page and no tool page — for a
// product whose popup IS the product. Twenty images were paid for and the three
// screens the founder would actually show someone were not among them.
//
// A fixed list also cannot rank. Sign-up and log-in look the same in every
// product on earth; the homepage and the one screen where the core job happens
// are what the product is judged on. Rendering them in list order spends the
// same money on both.
//
// So: one cheap reasoning call reads the product and the blueprint and answers
// three questions — what does this thing actually ship, which screens does that
// imply, and which of those carry the weight. It is allowed to return twelve
// screens if twelve is the honest answer. That is the cost control: not a
// cheaper image, but not drawing a team-settings page for a single-player tool.
// ────────────────────────────────────────────────────────────────────────────

import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import type { PlannedScreen, ScreenSurface, ScreenDevice, ScreenArchetype, SurfacePlan } from "./types"
import type { ApplePlatform } from "@/lib/platforms/apple"

const SURFACES: ScreenSurface[] = [
  "marketing-site", "web-app", "admin-panel", "browser-extension",
  "ios-app", "android-app", "desktop-app", "embed-widget",
  "macos-app", "watchos-app", "visionos-app", "tvos-app",
]

const DEVICES: ScreenDevice[] = [
  "desktop", "tablet", "mobile-ios", "mobile-android",
  "extension-popup", "extension-sidepanel",
  "ipad", "mac", "apple-watch", "vision-pro", "apple-tv",
]

const ARCHETYPES: ScreenArchetype[] = [
  "dashboard", "list", "detail", "form", "settings", "admin",
  "auth", "onboarding", "empty-state", "tool",
  "marketing", "pricing", "feature", "contact", "docs",
]

/** Which device a surface defaults to, when the planner names a surface but
 *  picks a device that does not belong to it. Cheaper than rejecting the row. */
const SURFACE_DEFAULT_DEVICE: Record<ScreenSurface, ScreenDevice> = {
  "marketing-site":    "desktop",
  "web-app":           "desktop",
  "admin-panel":       "desktop",
  "browser-extension": "extension-popup",
  "ios-app":           "mobile-ios",
  "android-app":       "mobile-android",
  "desktop-app":       "desktop",
  "embed-widget":      "desktop",
  "macos-app":         "mac",
  "watchos-app":       "apple-watch",
  "visionos-app":      "vision-pro",
  "tvos-app":          "apple-tv",
}

const APPLE_SURFACES = new Set<ScreenSurface>(["ios-app", "macos-app", "watchos-app", "visionos-app", "tvos-app"])
const APPLE_SCREEN_DEVICES = new Set<ScreenDevice>(["mobile-ios", "ipad", "mac", "apple-watch", "vision-pro", "apple-tv"])

/** Apple screens exist only for a product that ships on Apple platforms. When
 *  the founder declared the platforms and none is Apple, a planner's iOS or Mac
 *  screen is an invented surface — and the Liquid Glass rules must not reach a
 *  product that is not built for Apple. With nothing declared, the planner's
 *  reading of the blueprint stands. */
export function withoutUndeclaredApple<T extends { surface: ScreenSurface; device: ScreenDevice }>(
  screens: T[], declared: string[] | undefined, apple: ApplePlatform[] | undefined,
): T[] {
  if (!declared?.length || apple?.length) return screens
  return screens.filter(s => !APPLE_SURFACES.has(s.surface) && !APPLE_SCREEN_DEVICES.has(s.device))
}

/** The only devices a native-app surface may be drawn on. An iOS screen drawn
 *  as an Android or desktop screen would carry Material or web chrome onto an
 *  Apple product — the one mix the owner ruled out (2026-10-03). */
const SURFACE_DEVICES: Partial<Record<ScreenSurface, ScreenDevice[]>> = {
  "ios-app":      ["mobile-ios", "ipad"],
  "android-app":  ["mobile-android", "tablet"],
  "macos-app":    ["mac"],
  "watchos-app":  ["apple-watch"],
  "visionos-app": ["vision-pro"],
  "tvos-app":     ["apple-tv"],
}

function clamp(s: unknown, max: number): string {
  return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max)
}

/**
 * The rubric, written out rather than left to taste.
 *
 * It is stated as "where is this product judged" instead of "what pages does a
 * SaaS have", because the second question is what produced four settings pages.
 */
const IMPORTANCE_RUBRIC = [
  "Score each screen 1–10 for how much it decides whether this product succeeds:",
  "  10 — the screen the product is judged on before anyone signs up (usually the homepage), and the single screen where the core job actually gets done.",
  "   8–9 — pricing; the second and third most-used working screens; a browser extension's popup or overlay; the page a high-intent search lands on.",
  "   6–7 — onboarding or first-run, the main list or library, a record detail, a key tool page.",
  "   4–5 — account and profile settings, analytics, notifications, contact.",
  "   2–3 — admin tables, team and billing settings, docs.",
  "   1 — sign-up, log-in, password reset, generic error and help pages.",
  "Sign-up and log-in screens look identical in every product ever made. They teach a founder nothing and they are worth 1 unless this product's sign-in is genuinely unusual (a wallet connect, a device pairing code, an SSO-only enterprise flow).",
].join("\n")

const RULES = [
  "RULES — these decide whether the founder gets their product or a generic SaaS template:",
  "- Decide what this product actually ships. A browser extension ships a popup and an on-page overlay, and may have no dashboard at all. A single-player tool has no team settings and no invitations. A marketplace has two sides. An API product's docs page matters more than its settings page. A consumer iOS app has no desktop web app unless the plan says so.",
  "- NEVER invent a surface the product does not have. No dashboard for a product without one. No admin panel unless someone operates this product for other people. No mobile app unless the product plan actually includes one.",
  "- If the product includes an iOS app, give those screens device \"mobile-ios\" (or \"ipad\" for an iPad layout); Android gets \"mobile-android\". A Mac app is surface \"macos-app\" on device \"mac\"; Apple Watch is \"watchos-app\" on \"apple-watch\"; Vision Pro is \"visionos-app\" on \"vision-pro\"; Apple TV is \"tvos-app\" on \"apple-tv\". These are drawn in the platform's own design language — every Apple device in Liquid Glass — so getting the device right matters more than getting the count right.",
  "- A browser extension's screens use \"extension-popup\" for the toolbar popup and \"extension-sidepanel\" for a docked panel. Its marketing pages are still \"desktop\".",
  "- Marketing pages are real screens and usually the most important ones. A product with a public site should have its homepage, its pricing page, and a page for each thing it is genuinely searched for — a per-tool page, a per-integration page, a key feature page.",
  "- Use the blueprint's own routes and names wherever a planned page already covers the screen. Only add a screen the blueprint missed when the product plainly has it.",
  "- Return FEWER screens if fewer is honest. A focused tool might deserve 10. Padding the list with settings sub-pages to reach a number wastes the founder's money and teaches them nothing — this is explicitly not wanted.",
  "- Every route is a real path for this product (\"/pricing\", \"/tools/compress-pdf\", \"/app/library\"), never a placeholder.",
  "- No two screens may share a route.",
].join("\n")

export interface SurfacePlanInput {
  productName: string
  category: string
  audience: string
  problem: string
  /** Blueprint page specs, already flattened. */
  pages: { name: string; route?: string | null; purpose?: string | null }[]
  dataModels: string[]
  /** What the founder declared the product runs on ("Web", "Mobile iOS"). */
  platforms?: string[]
  /** The Apple platforms it ships on (lib/platforms/apple.ts). A desktop app
   *  then gets its Mac build drawn on "mac", in Liquid Glass. */
  applePlatforms?: ApplePlatform[]
  /** Upper bound the founder is willing to pay for. The planner may return
   *  fewer and is told so in plain words. */
  max: number
}

export function normalise(raw: any, apple: ApplePlatform[] = []): PlannedScreen | null {
  const name = clamp(raw?.name, 40)
  const route = clamp(raw?.route, 60)
  if (!name || !route) return null

  const surface: ScreenSurface = SURFACES.includes(raw?.surface) ? raw.surface : "web-app"
  const archetype: ScreenArchetype = ARCHETYPES.includes(raw?.archetype) ? raw.archetype : "dashboard"

  // A device that does not belong to its surface is the one mistake worth
  // correcting rather than dropping: the planner gets the surface right far
  // more often than it gets the device string exactly right, and a phone screen
  // drawn as a desktop window is the most visible failure in the whole run.
  const claimed: ScreenDevice | undefined = DEVICES.includes(raw?.device) ? raw.device : undefined
  const allowed = SURFACE_DEVICES[surface]
  let device = claimed && (!allowed || allowed.includes(claimed)) ? claimed : SURFACE_DEFAULT_DEVICE[surface]
  // A desktop app that ships on macOS is drawn as its Mac build.
  if (surface === "desktop-app" && device === "desktop" && apple.includes("macOS")) device = "mac"

  const importance = Math.max(1, Math.min(10, Math.round(Number(raw?.importance) || 5)))

  return {
    name,
    route: route.startsWith("/") ? route : `/${route}`,
    surface,
    device,
    archetype,
    importance,
    why: clamp(raw?.why, 120) || `Part of the ${surface.replace("-", " ")}.`,
  }
}

/** Highest importance first; ties keep the planner's own order, which reads as
 *  a journey (home → pricing → the thing itself) rather than as a shuffle. */
export function byImportance<T extends { importance: number }>(screens: T[]): T[] {
  return screens
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.importance - a.s.importance || a.i - b.i)
    .map(x => x.s)
}

export async function planSurfaces(input: SurfacePlanInput): Promise<SurfacePlan> {
  const blueprintPages = input.pages
    .slice(0, 40)
    .map(p => `- ${p.name} (${p.route ?? "no route"}): ${clamp(p.purpose, 110)}`)
    .join("\n")

  const userPrompt = [
    `Product: ${input.productName}`,
    `Category: ${input.category || "not stated"}`,
    `Audience: ${input.audience}`,
    `Problem it solves: ${clamp(input.problem, 400)}`,
    `Data models in the technical design: ${input.dataModels.join(", ") || "not specified"}`,
    `Platforms the founder declared: ${input.platforms?.length ? input.platforms.join(", ") : "not stated"}`,
    input.applePlatforms?.length
      ? `Apple platforms it ships on: ${input.applePlatforms.join(", ")} — draw those surfaces on their Apple devices.`
      : input.platforms?.length
        ? "It does not ship on any Apple platform: no iOS, iPad, Mac, Apple Watch, Vision Pro or Apple TV screens."
        : "",
    "",
    "Pages the blueprint already planned:",
    blueprintPages || "(none)",
    "",
    `Decide which screens are worth rendering as high-fidelity UI mockups. Return AT MOST ${input.max}, and fewer if fewer is honest.`,
    "",
    IMPORTANCE_RUBRIC,
    "",
    RULES,
    "",
    `Surfaces you may use: ${SURFACES.join(", ")}.`,
    `Devices you may use: ${DEVICES.join(", ")}.`,
    `Archetypes you may use: ${ARCHETYPES.join(", ")}.`,
    "",
    'Return JSON only: {"productKind":"one sentence saying what this product actually is and what it ships","surfaces":["marketing-site","browser-extension"],"screens":[{"name":"Homepage","route":"/","surface":"marketing-site","device":"desktop","archetype":"marketing","importance":10,"why":"The page every visitor judges the product on before signing up."}]}',
  ].join("\n")

  const res = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    systemPrompt:
      "You are a principal product designer deciding what to mock up for a founder who is paying per screen. " +
      "You are ruthless about relevance: you draw the screens this product lives or dies on, and you refuse to " +
      "pad the set with pages every SaaS has. Return valid JSON only.",
    maxTokens: 8000,
    temperature: 0.3,
    jsonMode: true,
    reasoningEffort: "medium",
    userPrompt,
  })

  const parsed = await safeParseJSON<any>(res.content, "openai")

  const seen = new Set<string>()
  const raw: any[] = Array.isArray(parsed?.screens) ? parsed.screens : []
  const unique: PlannedScreen[] = raw
    .map((r: unknown) => normalise(r, input.applePlatforms))
    .filter((s): s is PlannedScreen => s !== null)
    .filter(s => {
      const key = s.route.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  const screens = byImportance(withoutUndeclaredApple(unique, input.platforms, input.applePlatforms)).slice(0, input.max)

  if (screens.length === 0) throw new Error("the screen planner returned no usable screens")

  const surfaces = (Array.isArray(parsed?.surfaces) ? parsed.surfaces : [])
    .filter((s: unknown): s is ScreenSurface => SURFACES.includes(s as ScreenSurface))

  return {
    productKind: clamp(parsed?.productKind, 220) || `${input.productName} — ${input.category || "software"}`,
    // Fall back to what the screens themselves imply, so this is never empty.
    surfaces: surfaces.length ? surfaces : [...new Set(screens.map(s => s.surface))],
    screens,
  }
}
