/**
 * What a founder is building — the surfaces their product ships as.
 *
 * Owner request (2026-10-03): the idea page lets the founder pick these (web
 * app, iOS app, Android app, Chrome extension, Shopify app…) or type their
 * own. The answer is stored as `targetPlatform` (ProjectIdea and Project) and
 * decides what the plan contains — an iOS app brings Apple's Liquid Glass
 * rules and guide (apple.ts), a Chrome extension brings popup screens, a
 * Shopify app brings Shopify's rules. A product that does not declare a
 * surface does not get its rules.
 *
 * Pure — shared by the picker (client) and the idea API (server).
 */

export interface SurfaceGroup {
  group:   string
  options: string[]
}

/** Shown as chips. Labels are what gets stored, so they stay stable. */
export const SURFACE_GROUPS: SurfaceGroup[] = [
  { group: "Web",                   options: ["Web app", "Marketing website", "Progressive web app (PWA)"] },
  { group: "Mobile",                options: ["iOS app", "Android app", "iPad app"] },
  { group: "Desktop",               options: ["Mac app", "Windows app", "Linux app"] },
  { group: "Apple devices",         options: ["Apple Watch app", "Vision Pro app", "Apple TV app"] },
  { group: "Browser",               options: ["Chrome extension", "Firefox extension", "Safari extension", "Edge extension"] },
  { group: "Inside other platforms", options: ["Shopify app", "WordPress plugin", "Slack app", "Microsoft Teams app", "WhatsApp bot", "Telegram bot", "Discord bot", "Figma plugin", "Zapier integration", "HubSpot app", "Salesforce app"] },
  { group: "For developers",        options: ["Public API", "SDK", "CLI", "VS Code extension"] },
]

/** The chips shown before "More". */
export const PRIMARY_SURFACES = [
  "Web app", "iOS app", "Android app", "Mac app", "Windows app",
  "Chrome extension", "Shopify app", "WordPress plugin", "Slack app", "Public API",
]

export const ALL_SURFACES = SURFACE_GROUPS.flatMap(g => g.options)

/** Typed words → the chip they mean. Order matters: the first match wins. */
const ALIASES: Array<[RegExp, string]> = [
  [/\b(ipad|ipados)\b/i, "iPad app"],
  [/\b(ios|iphone|swift ?ui)\b/i, "iOS app"],
  [/\bandroid\b/i, "Android app"],
  [/\b(apple ?watch|watch ?os)\b/i, "Apple Watch app"],
  [/\b(vision ?pro|vision ?os)\b/i, "Vision Pro app"],
  [/\b(apple ?tv|tv ?os)\b/i, "Apple TV app"],
  [/\b(mac ?os|macbook|mac)\b/i, "Mac app"],
  [/\bwindows\b/i, "Windows app"],
  [/\blinux\b/i, "Linux app"],
  [/\b(chrome)\b/i, "Chrome extension"],
  [/\bfirefox\b/i, "Firefox extension"],
  [/\bsafari\b/i, "Safari extension"],
  [/\bedge\b.*\bextension\b/i, "Edge extension"],
  [/\bshopify\b/i, "Shopify app"],
  [/\bwordpress\b|\bwp plugin\b/i, "WordPress plugin"],
  [/\bslack\b/i, "Slack app"],
  [/\b(ms |microsoft )?teams\b/i, "Microsoft Teams app"],
  [/\bwhats ?app\b/i, "WhatsApp bot"],
  [/\btelegram\b/i, "Telegram bot"],
  [/\bdiscord\b/i, "Discord bot"],
  [/\bfigma\b/i, "Figma plugin"],
  [/\bzapier\b/i, "Zapier integration"],
  [/\bhubspot\b/i, "HubSpot app"],
  [/\bsalesforce\b/i, "Salesforce app"],
  [/\bvs ?code\b/i, "VS Code extension"],
  [/\b(pwa|progressive web)\b/i, "Progressive web app (PWA)"],
  [/\b(landing page|marketing (site|website)|website)\b/i, "Marketing website"],
  [/\b(web ?app|saas|webapp|dashboard)\b/i, "Web app"],
  [/\b(api|rest|graphql)\b/i, "Public API"],
  [/\bsdk\b/i, "SDK"],
  [/\b(cli|command[- ]line|terminal)\b/i, "CLI"],
]

const MAX_LEN = 60
const MAX_ITEMS = 20

/**
 * What a founder typed → the chip it means, or their own words, tidied.
 * "ios" → "iOS app"; "Tally plugin" stays "Tally plugin".
 */
export function surfaceFromText(text: string): string | null {
  const t = text.replace(/\s+/g, " ").trim().slice(0, MAX_LEN)
  if (!t) return null
  const exact = ALL_SURFACES.find(s => s.toLowerCase() === t.toLowerCase())
  if (exact) return exact
  // Only a short entry is read as one of ours; a sentence keeps its words.
  if (t.split(" ").length <= 4) {
    const hit = ALIASES.find(([re]) => re.test(t))
    if (hit) return hit[1]
  }
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** A stored or submitted list → clean, de-duplicated, bounded. */
export function cleanSurfaces(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,;\n]/) : []
  const out: string[] = []
  for (const raw of list) {
    if (typeof raw !== "string") continue
    const t = raw.replace(/\s+/g, " ").trim().slice(0, MAX_LEN)
    if (t && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t)
    if (out.length >= MAX_ITEMS) break
  }
  return out
}
