/**
 * lib/frontend-blueprint/design-system.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * A design system for THE FOUNDER'S product — not ours.
 *
 * WHAT WAS WRONG (2026-09-30)
 * The blueprint prompt said "Design system for <product> (brand #FF7A00, dark)"
 * and pasted PlanMySaaS's own palette, Inter type scale and dark surfaces as
 * the "example" JSON. The model copied it. Every product — a clinic scheduler,
 * a kids' tutoring app, a freight dashboard — came back orange, near-black and
 * set in Inter: our look, not theirs.
 *
 * HOW IT WORKS NOW
 * Two halves, split along what each side is good at:
 *
 *   1. The model makes the DECISIONS, from the product's own evidence — who
 *      uses it, where, how often, what category it competes in, what it must
 *      not feel like — and gives the reason for each: product type, mode,
 *      density, a brand colour, neutral temperature, typefaces from a curated
 *      list, shape, elevation, motion, and the product's own components.
 *      No colour values are shown to it as an example, so there is nothing to
 *      copy.
 *
 *   2. Code turns those decisions into TOKENS. Ramps are built in OKLCH so the
 *      steps are perceptually even and the chosen brand colour sits in the
 *      ramp unchanged. Text, surface, border, button-fill and focus-ring roles
 *      are picked from the ramps by contrast, so every pair the audit checks
 *      passes by construction instead of being reported afterwards. Type
 *      scale, spacing, radius, shadows and motion follow from density, shape,
 *      elevation and motion.
 *
 * The output keeps the shape the blueprint UI and contrast audit already read
 * (colors.primary/neutral ramps, background/surface/border, typography,
 * spacing, borderRadius, shadows, animations, componentTokens) and adds the
 * `brief` — the why — plus explicit role colours.
 *
 * APPLE PLATFORMS (owner rule, 2026-10-03)
 * A product that ships on iOS, iPadOS, macOS, watchOS, visionOS or tvOS also
 * gets an `apple` section, built in code from lib/platforms/apple.ts: Liquid
 * Glass on the functional layer, SF Pro and SF Symbols, concentric capsule
 * shapes, the brand as the app tint. The model's choices of font, shape and
 * elevation stay with the web and marketing surfaces — none of them, and no
 * trend (neumorphism, glassmorphism, Material), reaches an Apple screen.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { MODELS } from "@/lib/ai/models"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { contrastRatio } from "./contrast"
import { appleDesignSpec, findForbiddenAppleStyles, type AppleDesignSpec, type AppleTarget } from "@/lib/platforms/apple"

// ── The decision vocabulary ──────────────────────────────────────────────────

export const PRODUCT_TYPES = {
  "data-dense-operations": "People monitor and act on many records all day — queues, pipelines, dashboards, back-office tools.",
  "content-reading-writing": "People read, write or plan carefully — documents, notes, briefs, research, records.",
  "consumer-mobile-first": "Individuals on their phones, in short sessions, often one-handed and distracted.",
  "marketplace-commerce": "Buyers and sellers browse, compare and pay; trust and product imagery carry the page.",
  "regulated-trust": "Money, health, legal or identity — users need to feel it is careful, stable and accountable.",
  "developer-tool": "Engineers configuring, debugging or reading logs and code; speed and precision over warmth.",
  "creative-media": "Makers working with images, video, audio or design; the work is the colour, the UI steps back.",
  "education-learning": "Learners (sometimes children) and teachers; readability, encouragement and clear progress.",
  "communication-social": "People talking to people — messages, communities, feeds; warmth and presence matter.",
} as const
export type ProductType = keyof typeof PRODUCT_TYPES

/** Free Google Fonts, grouped by the voice they carry. The model picks from
 *  these so the result is loadable, licensed and deliberately chosen — not
 *  "Inter" by reflex. */
export const FONT_OPTIONS = {
  "neutral-precise":  ["Inter", "Geist", "IBM Plex Sans", "Public Sans", "Source Sans 3"],
  "friendly-warm":    ["DM Sans", "Nunito Sans", "Figtree", "Plus Jakarta Sans", "Manrope"],
  "geometric-brand":  ["Poppins", "Sora", "Outfit", "Space Grotesk", "Urbanist"],
  "readable-learning":["Lexend", "Atkinson Hyperlegible", "Source Sans 3", "Nunito"],
  "editorial-serif":  ["Fraunces", "Source Serif 4", "Newsreader", "Lora", "Playfair Display"],
  "mono":             ["JetBrains Mono", "IBM Plex Mono", "Geist Mono", "Fira Code"],
} as const
const ALL_TEXT_FONTS = new Set<string>(Object.entries(FONT_OPTIONS).filter(([k]) => k !== "mono").flatMap(([, v]) => v as readonly string[]))
const ALL_MONO_FONTS = new Set<string>(FONT_OPTIONS.mono)

export interface DesignBrief {
  productType: ProductType
  audienceContext: string
  personality: string[]
  avoid: string[]
  mode: "light" | "dark"
  modeReason: string
  density: "compact" | "comfortable" | "spacious"
  densityReason: string
  primaryColor: string
  colorReason: string
  neutralTemperature: "cool" | "neutral" | "warm"
  headingFont: string
  bodyFont: string
  monoFont: string
  fontReason: string
  shape: "sharp" | "soft" | "round"
  elevation: "flat" | "subtle" | "raised"
  motion: "minimal" | "standard" | "expressive"
  components: { component: string; variants: string[]; sizes: string[]; notes?: string }[]
}

// ── Prompt ───────────────────────────────────────────────────────────────────

export function designBriefPrompt(ctx: string, productName: string, apple: AppleTarget[] = [], brandColors: string[] = []): string {
  const types = Object.entries(PRODUCT_TYPES).map(([k, v]) => `  "${k}": ${v}`).join("\n")
  const fonts = Object.entries(FONT_OPTIONS).map(([k, v]) => `  ${k}: ${v.join(", ")}`).join("\n")
  const appleNote = apple.length
    ? `\n\nAPPLE PLATFORMS: ${productName} also ships on ${apple.map(a => a.platform).join(", ")}. Those builds use Apple's Liquid Glass with the system font (SF Pro), SF Symbols and Apple's own controls — that part is fixed and not yours to choose. Your fonts, shape, elevation and motion apply to the web and marketing surfaces. Pick the brand colour so it also works as the app's accent tint over glass in light and dark. Never propose neumorphism, claymorphism, glassmorphism, skeuomorphism or Material Design for any surface of this product.`
    : ""
  const brandNote = brandColors.length
    ? `\n\nEXISTING BRAND: ${productName} already has brand colours ${brandColors.join(", ")}. primaryColor is ${brandColors[0]} — do not choose another; choose everything else to work with it.`
    : ""
  return `${ctx}${appleNote}${brandNote}

Decide the visual design direction for ${productName} — THIS product, for THESE users. You are choosing, not decorating: every choice must follow from a specific fact above (the audience, where and how often they use it, the category, the willingness to pay, the competitors), and each *Reason field must name that fact.

Do NOT fall back on a house style. In particular, do not default to an orange accent on a near-black background with Inter — that is a generic SaaS look, and it is only right if the evidence above specifically calls for it. Two different products should not come out looking alike.

Choose:
- productType — exactly one of:
${types}
- mode: "light" or "dark". Dark suits long sessions in dim rooms and technical users; light suits reading, daylight and on-the-go use, regulated and trust-first products, and most consumers.
- density: "compact" (many rows and experts all day), "comfortable", or "spacious" (occasional, anxious or first-time users).
- primaryColor: ONE brand colour as a 6-digit hex, chosen for this audience and category and to stand apart from the competitors named above (name them in colorReason if they are known). Use colour psychology honestly: calm blues and teals for trust and health, greens for money and growth, warm hues for community and food, and bold or unusual hues only when the brand has to shout.
- neutralTemperature: "cool", "neutral" or "warm" greys.
- headingFont, bodyFont: from these groups (the same family for both is fine):
${fonts}
- monoFont: from the mono group.
- shape: "sharp", "soft" or "round". elevation: "flat", "subtle" or "raised". motion: "minimal", "standard" or "expressive".
- components: the 6–10 UI components THIS product is built from. Name its own domain components (for example "AppointmentSlot" or "ShipmentRow", not just "Card"), each with variants and sizes, plus Button and Input.

Return JSON only:
{"productType":"","audienceContext":"who, where, how often, on what device — one or two sentences","personality":["three adjectives"],"avoid":["two or three things it must not feel like, each with the reason"],"mode":"","modeReason":"","density":"","densityReason":"","primaryColor":"#","colorReason":"","neutralTemperature":"","headingFont":"","bodyFont":"","monoFont":"","fontReason":"","shape":"","elevation":"","motion":"","components":[{"component":"","variants":[""],"sizes":[""],"notes":""}]}`
}

// ── Brief normalisation — the model's answer is checked, not trusted ─────────

const HEX = /^#?([0-9a-f]{6})$/i

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback
}
function text(v: unknown, max = 400): string {
  return typeof v === "string" ? v.trim().slice(0, max) : ""
}
function strings(v: unknown, max = 6): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map(s => s.trim().slice(0, 160)).slice(0, max) : []
}

export function normaliseBrief(input: unknown): DesignBrief {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const productType = pick(raw.productType, Object.keys(PRODUCT_TYPES) as ProductType[], "content-reading-writing")
  const hex = typeof raw.primaryColor === "string" ? raw.primaryColor.trim().match(HEX) : null
  const font = (v: unknown) => (typeof v === "string" && ALL_TEXT_FONTS.has(v) ? v : null)
  const heading = font(raw.headingFont) ?? "Source Sans 3"
  const body = font(raw.bodyFont) ?? heading
  const components = (Array.isArray(raw.components) ? raw.components as Record<string, unknown>[] : [])
    .filter(c => typeof c?.component === "string" && c.component.trim())
    .slice(0, 12)
    .map(c => ({
      component: String(c.component).trim().slice(0, 60),
      variants: strings(c.variants, 8),
      sizes: strings(c.sizes, 5),
      ...(typeof c.notes === "string" && c.notes.trim() ? { notes: c.notes.trim().slice(0, 240) } : {}),
    }))
  return {
    productType,
    audienceContext: text(raw.audienceContext),
    personality: strings(raw.personality, 4),
    avoid: strings(raw.avoid, 4),
    mode: pick(raw.mode, ["light", "dark"] as const, "light"),
    modeReason: text(raw.modeReason),
    density: pick(raw.density, ["compact", "comfortable", "spacious"] as const, "comfortable"),
    densityReason: text(raw.densityReason),
    // A missing or malformed colour gets a calm, low-risk blue rather than any
    // house colour, and the reason says so.
    primaryColor: hex ? `#${hex[1].toUpperCase()}` : "#2F6FDB",
    colorReason: hex ? text(raw.colorReason) : "No usable colour came back; a neutral trustworthy blue stands in until regenerated.",
    neutralTemperature: pick(raw.neutralTemperature, ["cool", "neutral", "warm"] as const, "neutral"),
    headingFont: heading,
    bodyFont: body,
    monoFont: typeof raw.monoFont === "string" && ALL_MONO_FONTS.has(raw.monoFont) ? raw.monoFont : "JetBrains Mono",
    fontReason: text(raw.fontReason),
    shape: pick(raw.shape, ["sharp", "soft", "round"] as const, "soft"),
    elevation: pick(raw.elevation, ["flat", "subtle", "raised"] as const, "subtle"),
    motion: pick(raw.motion, ["minimal", "standard", "expressive"] as const, "standard"),
    components,
  }
}

// ── Colour maths (OKLCH) ─────────────────────────────────────────────────────

type OKLCH = { L: number; C: number; H: number }

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)

export function hexToOklch(hex: string): OKLCH {
  const m = hex.replace("#", "")
  const [r, g, b] = [0, 2, 4].map(i => toLinear(parseInt(m.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.7936177850 * mm - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.4285922050 * mm + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * mm - 0.8086757660 * s
  const C = Math.sqrt(A * A + B * B)
  let H = (Math.atan2(B, A) * 180) / Math.PI
  if (H < 0) H += 360
  return { L, C, H }
}

function oklchToRgb({ L, C, H }: OKLCH): [number, number, number] {
  const hr = (H * Math.PI) / 180
  const A = C * Math.cos(hr)
  const B = C * Math.sin(hr)
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3)
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3)
  const s = Math.pow(L - 0.0894841775 * A - 1.2914855480 * B, 3)
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ]
}

const inGamut = (rgb: number[]) => rgb.every(c => c >= -0.0001 && c <= 1.0001)

/** OKLCH → hex, pulling chroma in until the colour exists in sRGB. */
export function oklchToHex(c: OKLCH): string {
  let color = { ...c }
  if (!inGamut(oklchToRgb(color))) {
    let lo = 0, hi = c.C
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (inGamut(oklchToRgb({ ...c, C: mid }))) lo = mid; else hi = mid
    }
    color = { ...c, C: lo }
  }
  const [r, g, b] = oklchToRgb(color).map(v => Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255))
  return `#${[r, g, b].map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`
}

const STEPS = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"] as const
export type Ramp = Record<(typeof STEPS)[number], string>

const BRAND_L = { 50: 0.975, 100: 0.945, 200: 0.89, 300: 0.81, 400: 0.72, 500: 0.63, 600: 0.55, 700: 0.47, 800: 0.39, 900: 0.31, 950: 0.23 } as const
const BRAND_C = { 50: 0.18, 100: 0.3, 200: 0.5, 300: 0.72, 400: 0.9, 500: 1, 600: 1, 700: 0.92, 800: 0.8, 900: 0.66, 950: 0.52 } as const

/** A ten-plus-one step ramp around a colour, with that exact colour kept at
 *  the step nearest its own lightness. */
export function brandRamp(hex: string): Ramp {
  const base = hexToOklch(hex)
  const chroma = Math.max(base.C, 0.02)
  const ramp = {} as Ramp
  let nearest: (typeof STEPS)[number] = "500"
  let bestDelta = Infinity
  for (const step of STEPS) {
    const L = BRAND_L[step as unknown as keyof typeof BRAND_L]
    ramp[step] = oklchToHex({ L, C: chroma * BRAND_C[step as unknown as keyof typeof BRAND_C], H: base.H })
    const d = Math.abs(L - base.L)
    if (d < bestDelta) { bestDelta = d; nearest = step }
  }
  ramp[nearest] = hex.toUpperCase()
  return ramp
}

const NEUTRAL_L = { 50: 0.985, 100: 0.967, 200: 0.928, 300: 0.872, 400: 0.708, 500: 0.556, 600: 0.446, 700: 0.371, 800: 0.279, 900: 0.21, 950: 0.158 } as const

export function neutralRamp(temperature: DesignBrief["neutralTemperature"], brandHue: number): Ramp {
  const hue = temperature === "cool" ? 255 : temperature === "warm" ? 70 : brandHue
  const peak = temperature === "neutral" ? 0.005 : 0.013
  const ramp = {} as Ramp
  for (const step of STEPS) {
    const L = NEUTRAL_L[step as unknown as keyof typeof NEUTRAL_L]
    const edge = step === "50" || step === "950" ? 0.5 : 1
    ramp[step] = oklchToHex({ L, C: peak * edge, H: hue })
  }
  return ramp
}

const ratio = (a: string, b: string) => contrastRatio(a, b) ?? 0

/** The first shade, walking `order`, that clears `min` against every bg. */
export function firstPassing(ramp: Ramp, order: readonly string[], bgs: string[], min: number): string | undefined {
  for (const step of order) {
    const hex = ramp[step as keyof Ramp]
    if (hex && bgs.every(bg => ratio(hex, bg) >= min)) return hex
  }
  return undefined
}

// ── Tokens from decisions ────────────────────────────────────────────────────

const TYPE_SCALE = {
  compact:     { h1: 24, h2: 20, h3: 16, body: 13, small: 12, caption: 11 },
  comfortable: { h1: 30, h2: 24, h3: 19, body: 15, small: 13, caption: 12 },
  spacious:    { h1: 34, h2: 27, h3: 21, body: 16, small: 14, caption: 12 },
} as const

const SPACING = {
  compact:     { unit: 4, scale: [0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40] },
  comfortable: { unit: 4, scale: [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64] },
  spacious:    { unit: 8, scale: [0, 4, 8, 16, 24, 32, 40, 48, 64, 80, 96] },
} as const

const SIZES = {
  compact:     { control: "32px", tableRow: "34px", sidebarItem: "30px", touchTarget: "40px" },
  comfortable: { control: "40px", tableRow: "44px", sidebarItem: "36px", touchTarget: "44px" },
  spacious:    { control: "44px", tableRow: "52px", sidebarItem: "40px", touchTarget: "48px" },
} as const

const RADIUS = {
  sharp: { sm: "2px", md: "4px", lg: "6px", xl: "8px", full: "9999px" },
  soft:  { sm: "4px", md: "8px", lg: "12px", xl: "16px", full: "9999px" },
  round: { sm: "8px", md: "12px", lg: "18px", xl: "24px", full: "9999px" },
} as const

const MOTION = {
  minimal:    { duration: { fast: "100ms", normal: "150ms", slow: "200ms" }, easing: { standard: "cubic-bezier(0.2,0,0,1)" } },
  standard:   { duration: { fast: "150ms", normal: "220ms", slow: "360ms" }, easing: { standard: "cubic-bezier(0.2,0,0,1)", emphasized: "cubic-bezier(0.16,1,0.3,1)" } },
  expressive: { duration: { fast: "180ms", normal: "300ms", slow: "480ms" }, easing: { standard: "cubic-bezier(0.2,0,0,1)", emphasized: "cubic-bezier(0.34,1.56,0.64,1)" } },
} as const

function shadowsFor(elevation: DesignBrief["elevation"], mode: DesignBrief["mode"]) {
  const a = mode === "dark" ? 2.5 : 1
  const s = (y: number, blur: number, alpha: number) => `0 ${y}px ${blur}px rgba(0,0,0,${Math.min(0.6, alpha * a).toFixed(2)})`
  if (elevation === "flat") return { sm: "none", md: s(1, 2, 0.05), lg: s(4, 12, 0.08) }
  if (elevation === "subtle") return { sm: s(1, 2, 0.05), md: s(2, 8, 0.08), lg: s(8, 24, 0.12) }
  return { sm: s(1, 3, 0.08), md: s(6, 16, 0.12), lg: s(16, 40, 0.18) }
}

function semantic(seedHue: number, mode: DesignBrief["mode"], surface: string, background: string) {
  const ramp = brandRamp(oklchToHex({ L: 0.62, C: 0.15, H: seedHue }))
  if (mode === "light") {
    return {
      light: ramp["100"],
      main: firstPassing(ramp, ["600", "700", "800", "900"], [surface, background], 4.5) ?? ramp["800"],
      dark: ramp["800"],
    }
  }
  return {
    light: oklchToHex({ ...hexToOklch(ramp["900"]), L: 0.28 }),
    main: firstPassing(ramp, ["300", "200", "100", "50"], [surface, background], 4.5) ?? ramp["200"],
    dark: ramp["200"],
  }
}

const CORE_COMPONENTS = [
  { component: "Button", variants: ["primary", "secondary", "ghost", "danger"], sizes: ["sm", "md", "lg"] },
  { component: "Input", variants: ["default", "error", "disabled"], sizes: ["sm", "md"] },
]

export function buildDesignSystem(brief: DesignBrief) {
  const primary = brandRamp(brief.primaryColor)
  const neutral = neutralRamp(brief.neutralTemperature, hexToOklch(brief.primaryColor).H)
  const dark = brief.mode === "dark"

  const background = dark ? neutral["950"] : neutral["50"]
  const surface = dark ? neutral["900"] : "#FFFFFF"
  const text = dark ? neutral["50"] : neutral["900"]
  const textMuted = dark
    ? firstPassing(neutral, ["500", "400", "300", "200"], [background, surface], 4.5) ?? neutral["200"]
    : firstPassing(neutral, ["500", "600", "700", "800"], [background, surface], 4.5) ?? neutral["700"]
  const border = dark
    ? firstPassing(neutral, ["800", "700", "600"], [surface], 1.5) ?? neutral["600"]
    : firstPassing(neutral, ["200", "300", "400"], [surface], 1.5) ?? neutral["400"]

  // The filled button: keep the brand shade if white text works on it, else
  // walk darker; on dark grounds a light brand may carry dark text instead.
  const fillOrder = ["500", "600", "700", "800", "900"] as const
  let primaryFill = firstPassing(primary, fillOrder, ["#FFFFFF"], 4.5) ?? primary["800"]
  let onPrimary = "#FFFFFF"
  if (dark) {
    const lightFill = firstPassing(primary, ["400", "300", "500"], [neutral["950"]], 4.5)
    const darkFillOk = ratio(primaryFill, surface) >= 1.5
    if (lightFill && !darkFillOk) { primaryFill = lightFill; onPrimary = neutral["950"] }
  }
  const primaryText = dark
    ? firstPassing(primary, ["400", "300", "200", "100"], [background, surface], 4.5) ?? primary["200"]
    : firstPassing(primary, ["600", "700", "800", "900"], [background, surface], 4.5) ?? primary["800"]
  const focusRing = dark
    ? firstPassing(primary, ["400", "300", "500"], [background, surface], 3) ?? primary["300"]
    : firstPassing(primary, ["500", "600", "700"], [background, surface], 3) ?? primary["700"]

  const scale = TYPE_SCALE[brief.density]
  const serifHeading = (FONT_OPTIONS["editorial-serif"] as readonly string[]).includes(brief.headingFont)
  const headingWeight = serifHeading ? 600 : brief.productType === "developer-tool" || brief.density === "compact" ? 600 : 700

  const names = new Set(brief.components.map(c => c.component.toLowerCase()))
  const componentTokens = [
    ...CORE_COMPONENTS.filter(c => !names.has(c.component.toLowerCase())),
    ...brief.components,
  ]

  return {
    brief,
    mode: brief.mode,
    colors: {
      primary,
      neutral,
      success: semantic(150, brief.mode, surface, background),
      warning: semantic(75, brief.mode, surface, background),
      error:   semantic(27, brief.mode, surface, background),
      info:    semantic(245, brief.mode, surface, background),
      background,
      surface,
      border,
      text,
      textMuted,
      primaryFill,
      onPrimary,
      primaryText,
      focusRing,
    },
    typography: {
      fontFamily: { heading: brief.headingFont, body: brief.bodyFont, mono: brief.monoFont },
      scale: [
        { token: "h1", size: `${scale.h1}px`, weight: headingWeight, lineHeight: 1.2 },
        { token: "h2", size: `${scale.h2}px`, weight: headingWeight, lineHeight: 1.25 },
        { token: "h3", size: `${scale.h3}px`, weight: Math.min(headingWeight, 600), lineHeight: 1.3 },
        { token: "body", size: `${scale.body}px`, weight: 400, lineHeight: brief.productType === "content-reading-writing" ? 1.65 : 1.55 },
        { token: "small", size: `${scale.small}px`, weight: 400, lineHeight: 1.5 },
        { token: "caption", size: `${scale.caption}px`, weight: 500, lineHeight: 1.4 },
      ],
    },
    spacing: SPACING[brief.density],
    sizes: SIZES[brief.density],
    borderRadius: RADIUS[brief.shape],
    shadows: shadowsFor(brief.elevation, brief.mode),
    animations: MOTION[brief.motion],
    componentTokens,
  }
}

export type DesignSystem = ReturnType<typeof buildDesignSystem> & { apple?: AppleDesignSpec }

/** A founder who already has a brand keeps its colour: the brief's choice of
 *  colour is replaced, its reason says why. */
export function withBrandColor(brief: DesignBrief, brandColors: string[] | undefined): DesignBrief {
  const hex = brandColors?.find(c => HEX.test(c))
  if (!hex) return brief
  return {
    ...brief,
    primaryColor: `#${hex.replace("#", "").toUpperCase()}`,
    colorReason:  "The founder's existing brand colour (project brief) — kept as the primary colour.",
  }
}

/**
 * Add the Apple section. The tint is the brand shade that holds 3:1 — the
 * non-text contrast floor for a control — against white in light mode and
 * black in dark mode, so a selected tab or prominent button reads on glass.
 * A component note that asks for a forbidden style is dropped rather than
 * handed to an Apple build.
 */
export function withApplePlatforms(ds: ReturnType<typeof buildDesignSystem>, apple: AppleTarget[]): DesignSystem {
  if (!apple.length) return ds
  const ramp = ds.colors.primary
  const light = firstPassing(ramp, ["600", "500", "700", "800", "900"], ["#FFFFFF"], 3) ?? ramp["800"]
  const dark = firstPassing(ramp, ["400", "300", "500", "200", "100"], ["#000000"], 3) ?? ramp["300"]
  const componentTokens = ds.componentTokens.map(c => {
    const note = "notes" in c && typeof c.notes === "string" ? c.notes : ""
    if (!note || !findForbiddenAppleStyles(note).length) return c
    const { notes: _dropped, ...rest } = c as typeof c & { notes?: string }
    return rest
  })
  return { ...ds, componentTokens, apple: appleDesignSpec(apple, { light, dark }) }
}

export { isPlanMySaasTemplate } from "./template-detect"

/** Decide (model) and build (code) a design system for one product. */
export async function generateDesignSystem(args: {
  ctx: string
  productName: string
  timeoutMs?: number
  /** Apple platforms the product ships on (lib/platforms/apple.ts). */
  applePlatforms?: AppleTarget[]
  /** The founder's existing brand colours (project brief) — the first is the
   *  primary colour, whatever the model would have picked. */
  brandColors?: string[]
}): Promise<DesignSystem | null> {
  try {
    const res = await generate({
      provider: "openai",
      model: MODELS.openai.chat,
      systemPrompt: `You are a senior product designer choosing the visual direction for "${args.productName}". Every choice must be justified by the product's own users and market. Return valid JSON only.`,
      userPrompt: designBriefPrompt(args.ctx, args.productName, args.applePlatforms ?? [], args.brandColors ?? []),
      // Reasoning tokens count against this; 4000 truncated and forced a retry.
      maxTokens: 8000,
      temperature: 0.5,
      jsonMode: true,
      reasoningEffort: "medium",
      ...(args.timeoutMs ? { timeoutMs: args.timeoutMs } : {}),
    })
    const raw = await safeParseJSON<unknown>(res.content, "openai")
    return withApplePlatforms(buildDesignSystem(withBrandColor(normaliseBrief(raw), args.brandColors)), args.applePlatforms ?? [])
  } catch (err) {
    console.error("[design-system] generation failed:", (err as Error)?.message)
    return null
  }
}
