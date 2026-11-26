// ────────────────────────────────────────────────────────────────────────────
// The three art directions a founder picks between before we render their
// screens.
//
// Why they are written here and not generated: "give me a premium SaaS UI" is
// the prompt that produces the same purple-gradient dashboard for everyone.
// A direction is a set of *decisions* — density, ground colour, border weight,
// type treatment, how colour is spent — and the difference between a Linear-ish
// product and a Notion-ish product is those decisions, not an adjective. So the
// decisions are fixed, described in the concrete visual terms OpenAI's image
// guide asks for (materials, weights, colours, not mood words), and the founder
// picks one.
//
// What is NOT fixed any more (2026-09-30): the brand. The accent colour, the
// status colours and the typefaces used to be written in here — PlanMySaaS's
// own orange #FF7A00 and Inter Tight — so every founder's screens came out in
// our colours. They now come from the product's own design system
// (lib/frontend-blueprint/design-system.ts), and each shade is picked for
// contrast against the direction's own ground, so a light brand colour still
// reads on Quiet Light and a dark one still reads on Precision Dark.
//
// Three, not eight: the point is a real choice, not a paradox of choice. They
// are deliberately far apart — a founder who dislikes one will like another.
// ────────────────────────────────────────────────────────────────────────────

import { brandRamp, firstPassing, oklchToHex, type Ramp } from "@/lib/frontend-blueprint/design-system"

export interface ArtDirection {
  id: "precision-dark" | "quiet-light" | "editorial-brand"
  name: string
  /** Shown under the name in the picker — who actually picks this. */
  bestFor: string
  /** The one-line trade-off, so the choice is informed rather than pretty. */
  tradeoff: string
  /** Swatches for the picker card, before any image exists. */
  swatches: { ground: string; surface: string; border: string; text: string; accent: string }
  /** The visual contract handed to the image model, verbatim. */
  visualSpec: string
  /** The same direction on an Apple device: colour, appearance and density
   *  only. Material, shape, type and chrome there are Liquid Glass (the
   *  device's PLATFORM section) — a web direction's "6px radius, no glass,
   *  IBM Plex" must not reach an iPhone screen. */
  appleSpec: string
}

/** The product's brand, as the directions need it. */
export interface ProductLook {
  primary: Ramp
  headingFont: string
  bodyFont: string
  /** "design-system" when it came from the product's blueprint. */
  source: "design-system" | "fallback"
}

/** Only used when a product has no design system and one could not be made.
 *  Deliberately plain — never our brand. */
export const FALLBACK_LOOK: ProductLook = {
  primary: brandRamp("#3E63DD"),
  headingFont: "IBM Plex Sans",
  bodyFont: "IBM Plex Sans",
  source: "fallback",
}

/** Build the product's look from a stored design system, or null. */
export function lookFromDesignSystem(input: unknown): ProductLook | null {
  const ds = input as {
    colors?: { primary?: Record<string, string>; primaryFill?: string }
    typography?: { fontFamily?: { heading?: string; body?: string } }
  } | null | undefined
  const primary = ds?.colors?.primary
  if (!primary || typeof primary !== "object" || !primary["500"]) return null
  const full = brandRamp(String(ds?.colors?.primaryFill ?? primary["500"]))
  return {
    // Old palettes have ten steps, new ones eleven; fill any gap from a ramp
    // rebuilt around the same colour.
    primary: { ...full, ...primary } as Ramp,
    headingFont: String(ds?.typography?.fontFamily?.heading ?? "IBM Plex Sans"),
    bodyFont: String(ds?.typography?.fontFamily?.body ?? ds?.typography?.fontFamily?.heading ?? "IBM Plex Sans"),
    source: "design-system",
  }
}

interface Tokens { accent: string; green: string; amber: string; red: string; heading: string; body: string }

interface DirectionBase {
  id: ArtDirection["id"]
  name: string
  bestFor: string
  tradeoff: string
  ground: string
  surface: string
  border: string
  text: string
  dark: boolean
  spec: (t: Tokens) => string[]
  apple: (t: Tokens) => string[]
}

const BASES: DirectionBase[] = [
  {
    id: "precision-dark",
    name: "Precision Dark",
    bestFor: "Operators who live in the product all day — dashboards, pipelines, queues, anything with a lot of rows.",
    tradeoff: "Highest information density, but unforgiving: weak copy and half-filled tables show up immediately.",
    ground: "#0B0B0D", surface: "#141417", border: "#232329", text: "#F2F2F3", dark: true,
    spec: t => [
      "Ground is near-black #0B0B0D. Panels sit on #141417, one shade lighter, never floating — separated by 1px hairline borders in #232329, not by shadows.",
      "No rounded-card pile-up: corner radius is a restrained 6px, applied to panels and inputs only. Buttons are 6px. Nothing is a pill except status chips.",
      `Type is ${t.body} at 13px for body and table cells, 12px for labels in #8A8A92, and ${t.heading} 20px semibold for page titles in #F2F2F3. Numbers are tabular and right-aligned in every column that holds them.`,
      "Density is high: table rows are 36px tall, sidebar items 32px, 12px gutters. A 1440px-wide screen shows a lot at once and still breathes.",
      `Colour is rationed. The accent ${t.accent} appears on exactly one primary action per screen, on the active nav item, and on the one number that matters. Everything else is greyscale. Status uses muted green ${t.green}, amber ${t.amber}, red ${t.red} — filled chips at 11px, never neon.`,
      "Charts are thin: 1.5px lines, no fills heavier than 12% opacity, a faint #1C1C21 grid, and a single emphasised endpoint dot.",
      "Lighting is flat and even — this is a screenshot of a UI, not a lit product render. No glow, no gradient washes, no glassmorphism.",
    ],
    apple: t => [
      "Dark appearance. The content ground is near-black #0B0B0D; grouped content sits on solid #141417 surfaces with 1px #232329 separators. The content stays solid — only the bars, sidebar, toolbar and floating controls are glass.",
      `${t.accent} is the app's accent tint: the selected tab or sidebar row, the one prominent glass button, and the one number that matters. Everything else is system greys.`,
      `Status uses ${t.green}, ${t.amber} and ${t.red} as small filled capsules or dots, never neon.`,
      "Density is high for the platform — compact rows, tabular numbers right-aligned — but no touch target below 44pt on iPhone or iPad.",
    ],
  },
  {
    id: "quiet-light",
    name: "Quiet Light",
    bestFor: "Products people think in rather than monitor — writing, planning, briefs, records, anything read carefully.",
    tradeoff: "Calm and highly readable, but shows less per screen, so deep tables need their own dense view.",
    ground: "#FAF9F7", surface: "#FFFFFF", border: "#E7E5E1", text: "#1C1B19", dark: false,
    spec: t => [
      "Ground is a warm off-white #FAF9F7 with a faint paper warmth, panels pure #FFFFFF, borders a soft #E7E5E1 at 1px. Shadows are almost absent — at most 0 1px 2px rgba(0,0,0,0.04).",
      "Corner radius 10px on panels, 8px on controls. Generous corners, never pills, except avatars.",
      `Type carries the page: ${t.body} at 15px/1.6 for body in #1C1B19, 13px secondary in #6B6862, page titles in ${t.heading} at 26px weight 600 with tight letter-spacing. Line length in any reading column is capped near 68 characters.`,
      "Space is the main material: 24px panel padding, 16px between related blocks, 40px between sections. Table rows are 48px. Nothing is crowded.",
      `Colour is used once per screen: ${t.accent} on the primary action and active state. Everything else is ink and paper. Status is stated in words with a small dot — ${t.green}, ${t.amber}, ${t.red} — not in loud fills.`,
      "Charts are quiet: a single 2px line, a 10% fill beneath it, no gridlines heavier than #EFEDE9, labels in the same grey as secondary text.",
      "Even daylight, no dramatic lighting, no gradients, no glass. It should read like a well-set document that happens to be software.",
    ],
    apple: t => [
      "Light appearance. The content ground is a warm off-white #FAF9F7; grouped content sits on solid #FFFFFF surfaces with soft #E7E5E1 separators. The content stays solid — only the bars, sidebar, toolbar and floating controls are glass.",
      `${t.accent} is the app's accent tint, used once per screen: the selected tab or sidebar row and the one prominent glass button. Everything else is ink and paper.`,
      `Status is stated in words with a small dot — ${t.green}, ${t.amber}, ${t.red}.`,
      "Space is the main material: generous padding, roomy rows, reading text capped near 68 characters a line.",
    ],
  },
  {
    id: "editorial-brand",
    name: "Editorial Brand",
    bestFor: "Products sold as much as used — where the marketing site and the app should feel like the same company.",
    tradeoff: "Most distinctive and best for demos, but the strong type and colour need real content to sit on.",
    ground: "#121016", surface: "#1C1922", border: "#2E2937", text: "#F5F2F7", dark: true,
    spec: t => [
      "Ground is a deep plum-black #121016, panels #1C1922, borders #2E2937. Panels are allowed real depth: 0 8px 24px rgba(0,0,0,0.35), used sparingly on the two or three elements that lead the page.",
      "Corner radius 14px on panels and 999px on primary buttons — the one place a pill is intentional.",
      `Type is the personality: ${t.heading} for headings at 32px weight 700 with -0.02em tracking, paired with ${t.body} at 14px/1.55 for body in #B9B3C2. Section eyebrows are 11px, uppercase, 0.12em tracking, in the accent colour.`,
      "Density is medium — 40px table rows, 20px panel padding, 32px between sections. Room for a headline to land.",
      `Colour is confident but controlled: accent ${t.accent} on primary actions, eyebrows, active nav, and one hero statistic per screen, plus a single soft radial wash of the accent at 8% opacity behind the top of the page only. Status chips use ${t.green}, ${t.amber}, ${t.red}. No rainbow, no second accent.`,
      "Charts are styled like editorial graphics: 2px lines, a gradient fill fading to transparent, an emphasised endpoint with its value labelled directly on the chart instead of in a legend.",
      "Lighting: one soft ambient glow behind the leading panel, everything else flat. No glassmorphism, no heavy blur, no neon.",
    ],
    apple: t => [
      "Dark appearance. The content ground is a deep plum-black #121016; grouped content sits on solid #1C1922 surfaces. The content stays solid — only the bars, sidebar, toolbar and floating controls are glass, and the plum shows faintly through them.",
      `${t.accent} is the app's accent tint: the prominent glass button, the selected tab or sidebar row, small section eyebrows, and one hero statistic per screen. A single soft 8% wash of the accent may sit behind the top of the content — in the content layer, under the glass.`,
      "The personality comes from type size and the accent, not from fonts or shadows: large titles in heavy SF Pro with tight tracking.",
      `Status uses ${t.green}, ${t.amber} and ${t.red}. No second accent, no rainbow.`,
    ],
  },
]

/** A status colour that reads on this direction's surface. */
function status(hue: number, base: DirectionBase): string {
  const ramp = brandRamp(oklchToHex({ L: 0.62, C: 0.13, H: hue }))
  const order = base.dark ? ["400", "300", "500", "200"] : ["600", "700", "500", "800"]
  return firstPassing(ramp, order, [base.surface], 3) ?? ramp[base.dark ? "300" : "700"]
}

function build(base: DirectionBase, look: ProductLook): ArtDirection {
  // The product's accent, in the shade that reads as text on this ground.
  const order = base.dark ? ["400", "300", "500", "200", "100"] : ["600", "500", "700", "800", "900"]
  const accent = firstPassing(look.primary, order, [base.surface, base.ground], 4.5)
    ?? look.primary[base.dark ? "300" : "700"]
  const tokens: Tokens = {
    accent,
    green: status(150, base),
    amber: status(75, base),
    red: status(27, base),
    heading: look.headingFont,
    body: look.bodyFont,
  }
  return {
    id: base.id,
    name: base.name,
    bestFor: base.bestFor,
    tradeoff: base.tradeoff,
    swatches: { ground: base.ground, surface: base.surface, border: base.border, text: base.text, accent },
    visualSpec: base.spec(tokens).join(" "),
    appleSpec: [
      ...base.apple(tokens),
      "Material, depth, corner shapes, type, icons and navigation chrome come from the PLATFORM section below (Apple's Liquid Glass); this STYLE decides only colour, appearance and density.",
    ].join(" "),
  }
}

/** The three directions, dressed in this product's brand. */
export function directionsFor(look: ProductLook | null): ArtDirection[] {
  return BASES.map(b => build(b, look ?? FALLBACK_LOOK))
}

export function findDirection(id: string | undefined | null, look: ProductLook | null = null): ArtDirection | undefined {
  const base = BASES.find(d => d.id === id)
  return base ? build(base, look ?? FALLBACK_LOOK) : undefined
}
