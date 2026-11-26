/**
 * Apple platforms are designed in Liquid Glass — always.
 *
 * Owner rule (2026-10-03): every Apple OS a founder's product ships on — iOS,
 * iPadOS, macOS, watchOS, visionOS, tvOS — gets Apple's own current UI, Liquid
 * Glass. Layouts may differ from screen to screen and platform to platform; the
 * material may not. No neumorphism, claymorphism, web glassmorphism or Material
 * Design creeping in because a model reached for a trend.
 *
 * Why this lives in code and not in a prompt adjective: "make it feel like
 * Apple" returns a purple blur. The rules below are the specific ones Apple
 * publishes (sources at the bottom), so the blueprint, the design system, the
 * screen images and the coding prompts all carry the same checkable contract.
 * This file is the floor. On top of it, Apple's own guides are read from
 * developer.apple.com — the core Liquid Glass rules as a service ("apple-
 * design", in every stage) and the full design and build guide in seven
 * topics ("apple-guide-*", where the interface is designed and built; see
 * apple-guide.ts) — and re-read every 30 days, so what Apple changes (iOS 27,
 * iPhone Duo's vertical bars) reaches plans without a code change.
 *
 * Pure — no database, no model calls.
 */

export type ApplePlatform = "iOS" | "iPadOS" | "macOS" | "watchOS" | "visionOS" | "tvOS"

export const APPLE_PLATFORMS: ApplePlatform[] = ["iOS", "iPadOS", "macOS", "watchOS", "visionOS", "tvOS"]

export interface AppleTarget {
  platform: ApplePlatform
  /** What in the plan said so — shown next to the rule, so a wrong guess is visible. */
  evidence: string
}

// ── Detection ────────────────────────────────────────────────────────────────

export interface AppleDetectInput {
  /** Declared platforms (Project / idea targetPlatform, the project type), e.g. ["Web", "Mobile iOS"]. */
  targetPlatform?: unknown
  /** Decided technology: architecture tech stack, project tech stack, idea tech preferences. */
  tech?: unknown
  /** Names of things the plan builds — component labels, module names. Never
   *  descriptions or non-goals: "works in iOS Safari" is not an iOS app and
   *  "no native iOS app" is the opposite of one. */
  names?: unknown
}

const SPECIFIC: Array<[ApplePlatform, RegExp]> = [
  ["iOS",      /\b(ios|iphone|swiftui|uikit|testflight)\b/i],
  ["iPadOS",   /\b(ipad|ipados)\b/i],
  ["macOS",    /\b(mac ?os|os ?x|mac app|mac catalyst|appkit|macbook)\b/i],
  ["watchOS",  /\b(watch ?os|apple watch)\b/i],
  ["visionOS", /\b(vision ?os|vision pro|apple vision)\b/i],
  ["tvOS",     /\b(tv ?os|apple tv)\b/i],
]

/** A mobile app with no platform named ships on iPhone too. */
const MOBILE_DECLARED = /^(mobile|mobile apps?|native( mobile)? apps?|phone apps?|cross[- ]platform( mobile)?( apps?)?|ios (and|&|\/) android|android (and|&|\/) ios)$/i
const MOBILE_TECH = /\b(react native|expo|flutter|capacitor|ionic|kotlin multiplatform|\.net maui|xamarin)\b/i
const MOBILE_NAME = /\b(mobile app|native app|phone app)\b/i
/** Mobile web is a website. */
const NOT_NATIVE = /\b(mobile[- ](web|site|browser|responsive|friendly)|responsive|pwa|progressive web)\b/i
/** Desktop apps ship a Mac build. */
const DESKTOP_DECLARED = /^(desktop|desktop apps?|mac|mac\s*(\/|and|&)\s*windows|windows\s*(\/|and|&)\s*mac)$/i
const DESKTOP_TECH = /\b(electron|tauri)\b/i

function entries(v: unknown): string[] {
  if (typeof v === "string") return v.split(/[,;\n]/).map(s => s.trim()).filter(Boolean)
  if (Array.isArray(v)) return v.flatMap(entries)
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>
    return entries(o.name ?? o.label ?? o.value ?? "")
  }
  return []
}

export function detectApplePlatforms(input: AppleDetectInput): AppleTarget[] {
  const found = new Map<ApplePlatform, string>()
  const add = (p: ApplePlatform, evidence: string) => { if (!found.has(p)) found.set(p, evidence.slice(0, 80)) }

  // "mobile-app" / "desktop_app" (project types) read as words.
  const declared = entries(input.targetPlatform).map(t => t.replace(/[-_]+/g, " "))
  const tech = entries(input.tech)
  const names = entries(input.names)

  // An entry about the web ("Responsive web, works on iPhone", "PWA") is a
  // website whatever device it mentions. Lists are split on commas first, so
  // "PWA, iOS app" still counts the app.
  const native = (list: string[]) => list.filter(t => !NOT_NATIVE.test(t))

  for (const text of native([...declared, ...tech, ...names])) {
    for (const [platform, re] of SPECIFIC) if (re.test(text)) add(platform, text)
  }
  for (const text of native(declared)) {
    if (MOBILE_DECLARED.test(text)) add("iOS", text)
    if (DESKTOP_DECLARED.test(text)) add("macOS", text)
  }
  for (const text of native(tech)) {
    if (MOBILE_TECH.test(text)) add("iOS", text)
    if (DESKTOP_TECH.test(text)) add("macOS", text)
  }
  // "App Store" names a distribution channel when it is a platform or a tool,
  // but a product ABOUT app stores ("App Store Reviews Sync") is not an iOS app.
  for (const text of native([...declared, ...tech])) {
    if (/\bapp store\b/i.test(text)) add("iOS", text)
  }
  for (const text of native(names)) {
    if (MOBILE_NAME.test(text)) add("iOS", text)
  }

  return APPLE_PLATFORMS.filter(p => found.has(p)).map(p => ({ platform: p, evidence: found.get(p)! }))
}

// ── The standard ─────────────────────────────────────────────────────────────

export const LIQUID_GLASS_SOURCES = [
  "https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass",
  "https://developer.apple.com/design/human-interface-guidelines/materials",
  "https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views",
  "https://developer.apple.com/design/human-interface-guidelines/branding",
  "https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo",
]

/** Apple's official places to design and build from — handed to every plan
 *  that ships on Apple, so a team works from Apple's current guides and kits,
 *  not from memory. */
export const APPLE_DESIGN_RESOURCES: Array<{ name: string; url: string; what: string }> = [
  { name: "Human Interface Guidelines",        url: "https://developer.apple.com/design/human-interface-guidelines", what: "the design rules for every Apple platform" },
  { name: "What's new in design",              url: "https://developer.apple.com/design/whats-new/", what: "every change to the guidance and kits, dated" },
  { name: "Liquid Glass",                      url: "https://developer.apple.com/documentation/technologyoverviews/liquid-glass", what: "the material: design and develop with it" },
  { name: "Adopting Liquid Glass",             url: "https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass", what: "what to change in an app, area by area" },
  { name: "Landmarks: Building an app with Liquid Glass", url: "https://developer.apple.com/documentation/swiftui/landmarks-building-an-app-with-liquid-glass", what: "Apple's sample SwiftUI app" },
  { name: "Apple Design Resources",            url: "https://developer.apple.com/design/resources/", what: "UI kits for the current iOS, iPadOS, macOS, watchOS and visionOS (Figma, Sketch), SF Pro / SF Compact fonts, product bezels" },
  { name: "SF Symbols",                        url: "https://developer.apple.com/sf-symbols/", what: "the system icon library and app" },
  { name: "Icon Composer",                     url: "https://developer.apple.com/icon-composer/", what: "layered Liquid Glass app icons" },
  { name: "Designing for iPhone Duo",          url: "https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo", what: "poses, vertical bars, reserved regions" },
  { name: "WWDC25 — Meet Liquid Glass",        url: "https://developer.apple.com/videos/play/wwdc2025/219/", what: "the design language, from Apple's designers" },
  { name: "WWDC25 — Build a SwiftUI app with the new design", url: "https://developer.apple.com/videos/play/wwdc2025/323/", what: "the APIs, step by step" },
  { name: "WWDC26 — Principles of great design", url: "https://developer.apple.com/videos/play/wwdc2026/250/", what: "Apple's design principles" },
]

/** The rules every Apple screen follows, on every Apple platform. */
export const LIQUID_GLASS_RULES: string[] = [
  "Liquid Glass is the functional layer only: tab bars, sidebars, toolbars, navigation bars, sheets, popovers, menus and floating controls float in system Liquid Glass above the content. Content — lists, cards, tables, forms, media, app backgrounds — is never glass (solid backgrounds or the standard materials there). Never stack glass on glass.",
  "Build with the platform's standard components on the latest Xcode and SDKs so they adopt Liquid Glass and its adaptive behaviour automatically — SwiftUI NavigationStack / NavigationSplitView, TabView, .toolbar, .sheet, .popover, Menu, .searchable, grouped Form, standard Button / Toggle / Slider / Picker / TextField (or the UIKit / AppKit equivalents). Never hard-code their sizes, so the new metrics apply.",
  "No custom backgrounds behind bars, toolbars, tab bars or split views — the system draws them and their scroll-edge effect. Never ship the UIDesignRequiresCompatibility opt-out.",
  "Custom glass is rare and deliberate: only the most important custom functional elements get .glassEffect(), several together sit in one GlassEffectContainer, and buttons use .buttonStyle(.glass) / .glassProminent instead of hand-made glass. Clear glass only over photos or video, with a 35% dimming layer when the media is bright.",
  "The brand shows as the app's accent tint — on the primary action, the selected tab's icon and status badges, and little else on controls — and in the content layer, where it scrolls beneath the glass. Never repaint the glass. A custom colour has light, dark and increased-contrast variants.",
  "Type is the system font — SF Pro (SF Compact on watchOS) — through Dynamic Type text styles. Body, captions and controls always stay in the system font; a brand font may set headlines only when the brand is strongly tied to it and it supports Dynamic Type and Bold Text.",
  "Icons are SF Symbols. Every toolbar item has both a title and a symbol (the system picks which to show, and uses the title in overflow); every icon-only control has an accessibility label; items that share a toolbar group are all icons or all text; app actions go in the system overflow menu, not a custom one.",
  "Every screen resizes: size classes, layout margins and safe areas, never fixed widths or anything tied to one display — iPhone Duo's two displays and poses, iPad windows and Split View all resize the app.",
  "Shapes are concentric with the device and their container (ConcentricRectangle); buttons and floating bars are capsules; sheets and sections use the system's larger radii.",
  "Accessibility settings — Reduce Transparency, Increase Contrast, Reduce Motion and the user's chosen glass look — leave every screen legible and usable; standard components adapt on their own and custom ones are tested with each. Minimum hit target 44×44 pt on iOS and iPadOS.",
]

export const PLATFORM_NOTES: Record<ApplePlatform, string> = {
  iOS:      "Floating glass tab bar (it may minimise on scroll) with search as its own tab at the trailing end; toolbar items in glass groups; large titles; half sheets inset from the screen edge; action sheets anchored to the control that opened them. On iPhone Duo the system moves the toolbar and tab bar to the side (outer display, and inner display in landscape) — never override that placement; adapt with size classes, keep content clear of the fold and cameras (ReservedRegion), use ArrangementView for two-pane content, and set toolbar visibility priorities so the most used actions stay visible.",
  iPadOS:   "TabView with .sidebarAdaptable or NavigationSplitView (sidebar plus inspector) in floating glass; windows resize fluidly to any size; common commands also live in the menu bar.",
  macOS:    "NavigationSplitView with an inset glass sidebar and the content extending beneath it (backgroundExtensionEffect); a unified toolbar of grouped glass controls; the standard menu bar; rounder window corners.",
  watchOS:  "Full-bleed content; standard toolbar APIs and button styles carry the glass; keep the system material behind full-screen modal sheets.",
  visionOS: "Windows use the system glass material, which adapts to the room (there is no Dark Mode); toolbars and tab bars are ornaments; translucency over opaque fills; vibrant text.",
  tvOS:     "Glass on navigation and on whatever has focus — custom controls use the standard focus APIs so they lift into glass on focus.",
}

/**
 * Looks that must never appear on an Apple platform. Each is a real way a
 * model drifts: "glassmorphism" is the web trend of frosted cards over
 * gradient blobs — glass in the content layer, which Apple's own guidance
 * rules out — and it is the one most often confused with Liquid Glass.
 */
export const FORBIDDEN_APPLE_STYLES: Array<{ name: string; pattern: RegExp; instead: string }> = [
  { name: "neumorphism",       pattern: /\bneu-?morph(ism|ic)?\b|\bsoft[- ]ui\b/i,                         instead: "system glass bars over plain content surfaces" },
  { name: "claymorphism",      pattern: /\bclay-?morph(ism|ic)?\b/i,                                         instead: "flat content with glass controls" },
  { name: "skeuomorphism",     pattern: /\bskeuomorph(ism|ic)?\b/i,                                          instead: "SF Symbols and system materials" },
  { name: "web glassmorphism", pattern: /\bglass-?morph(ism|ic)?\b|\bfrosted[- ]glass (cards?|panels?)\b/i, instead: "Liquid Glass on the functional layer only, never on content cards" },
  { name: "Material Design",   pattern: /\bmaterial (design|you|3)\b|\bfloating action button\b|\bripple effect\b/i, instead: "Apple's standard controls (glass buttons, toolbar items)" },
  { name: "brutalism",         pattern: /\b(neo-?)?brutalis[mt]\b/i,                                        instead: "the system's concentric, capsule-shaped controls" },
]

/** Names of the forbidden styles a piece of text asks for. */
export function findForbiddenAppleStyles(text: string): string[] {
  return FORBIDDEN_APPLE_STYLES.filter(s => s.pattern.test(text)).map(s => s.name)
}

/** The iOS / iPadOS Dynamic Type sizes at the default ("Large") setting. */
export const APPLE_TEXT_STYLES = [
  { style: "Large Title", size: 34, weight: 400 },
  { style: "Title 1",     size: 28, weight: 400 },
  { style: "Title 2",     size: 22, weight: 400 },
  { style: "Title 3",     size: 20, weight: 400 },
  { style: "Headline",    size: 17, weight: 600 },
  { style: "Body",        size: 17, weight: 400 },
  { style: "Callout",     size: 16, weight: 400 },
  { style: "Subheadline", size: 15, weight: 400 },
  { style: "Footnote",    size: 13, weight: 400 },
  { style: "Caption 1",   size: 12, weight: 400 },
  { style: "Caption 2",   size: 11, weight: 400 },
]

/** Cross-platform toolkits that draw their own widgets do not get Liquid Glass. */
const SELF_DRAWN = /\b(flutter|compose multiplatform|kotlin multiplatform|\.net maui|xamarin|ionic|capacitor|unity)\b/i

// ── Rendering ────────────────────────────────────────────────────────────────

/** The binding block for every generation prompt of a plan that ships on Apple platforms. */
export function renderAppleUiBlock(targets: AppleTarget[], techStack: string[] = []): string {
  if (!targets.length) return ""
  const list = targets.map(t => `${t.platform} (from "${t.evidence}")`).join(", ")
  const lines = [
    `APPLE PLATFORMS — LIQUID GLASS IS THE ONLY UI LANGUAGE (binding). This product ships on: ${list}.`,
    "Layouts may differ by platform and by screen; the material, type and controls may not. On every Apple platform:",
    ...LIQUID_GLASS_RULES.map(r => `  • ${r}`),
    "  Per platform:",
    ...targets.map(t => `    – ${t.platform}: ${PLATFORM_NOTES[t.platform]}`),
    `  FORBIDDEN on Apple platforms: ${FORBIDDEN_APPLE_STYLES.map(s => s.name).join(", ")}, custom-drawn imitation tab or navigation bars, flat opaque full-width bars, neon glow, stacked drop-shadow cards. A web or Android surface of the same product keeps its own design system; only the Apple builds are bound by this block.`,
    "  Native rendering: the Apple build draws its navigation, bars, sheets and controls with Apple's own components. A toolkit that paints its own widgets imitates the old look and does not get Liquid Glass — if one is chosen, the plan names how its Apple build uses native components, or records the gap as a risk.",
  ]
  const selfDrawn = techStack.filter(t => SELF_DRAWN.test(t))
  if (selfDrawn.length) {
    lines.push(`  RISK: the decided stack includes ${selfDrawn.join(", ")}, which draws its own widgets — the technical design must say how the Apple build gets native Liquid Glass chrome (platform views, a native shell) or flag it.`)
  }
  lines.push(`  Sources (Apple): ${LIQUID_GLASS_SOURCES.join(" · ")}`)
  lines.push(`  Design and build from Apple's official guides, not from memory: ${APPLE_DESIGN_RESOURCES.slice(0, 6).map(r => `${r.name} (${r.url})`).join(" · ")}`)
  return lines.join("\n")
}

/**
 * The Apple section of a product's design system: deterministic, so it cannot
 * drift into a trend. The brand tint is the only product-specific value.
 */
export function appleDesignSpec(targets: AppleTarget[], tint: { light: string; dark: string }) {
  return {
    platforms:   targets.map(t => t.platform),
    language:    "Liquid Glass",
    rule:        "Every Apple platform uses Liquid Glass. Layout may differ; the material may not.",
    material: {
      functionalLayer: "System Liquid Glass (regular variant) on tab bars, sidebars, toolbars, navigation bars, sheets, popovers, menus and floating controls",
      contentLayer:    "Solid backgrounds or the standard materials — never glass",
      clearGlass:      "Only over photos or video; add a 35% dimming layer when the media is bright",
    },
    tint: {
      light: tint.light,
      dark:  tint.dark,
      use:   "App accent colour (AccentColor asset with light, dark and increased-contrast variants) — the primary action, the selected tab's icon, status badges; otherwise carried in the content layer beneath the glass. Never repaints the glass.",
    },
    typography: {
      family:    "SF Pro (system font); SF Compact on watchOS",
      textStyles: APPLE_TEXT_STYLES,
      dynamicType: true,
      brandFont: "Headlines only, and only if the brand is strongly tied to it and it supports Dynamic Type and Bold Text; body, captions and controls stay in SF Pro",
    },
    icons: "SF Symbols, with an accessibility label on every icon-only control",
    shape: {
      controls:   "Capsule",
      containers: "Concentric with the device and container (ConcentricRectangle)",
      hitTarget:  "44×44 pt minimum on iOS and iPadOS",
    },
    components: [
      { need: "Primary navigation (iPhone)",     use: "TabView — floating glass tab bar; search as its own tab" },
      { need: "Primary navigation (iPad / Mac)", use: "TabView .sidebarAdaptable or NavigationSplitView with an inset glass sidebar" },
      { need: "Screen actions",                  use: ".toolbar items in glass groups (ToolbarSpacer between groups)" },
      { need: "Primary button",                  use: ".buttonStyle(.glassProminent)" },
      { need: "Secondary button",                use: ".buttonStyle(.glass)" },
      { need: "Forms and settings",              use: "Form with the grouped style" },
      { need: "Modal tasks",                     use: ".sheet (inset half sheet → opaque at full height); .confirmationDialog anchored to its source" },
      { need: "Custom floating control",         use: ".glassEffect(.regular.interactive()) inside a GlassEffectContainer — sparingly" },
    ],
    accessibility: [
      "Reduce Transparency — glass turns frostier; text stays legible",
      "Increase Contrast — custom colours have increased-contrast variants",
      "Reduce Motion — morphing and parallax calm down",
      "The user's chosen glass look (clear or tinted) — custom elements still read",
    ],
    perPlatform: Object.fromEntries(targets.map(t => [t.platform, PLATFORM_NOTES[t.platform]])),
    forbidden:   FORBIDDEN_APPLE_STYLES.map(s => ({ style: s.name, instead: s.instead })),
    sources:     LIQUID_GLASS_SOURCES,
    resources:   APPLE_DESIGN_RESOURCES,
  }
}

export type AppleDesignSpec = ReturnType<typeof appleDesignSpec>
