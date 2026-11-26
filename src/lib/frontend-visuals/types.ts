// Shared shapes for the UI visuals pipeline.

/** Where a screen lives. A product ships some of these, not all of them, and
 *  which ones it ships changes the whole screen set: a browser extension's most
 *  important surface is a 400px popup, and it has no dashboard at all. */
export type ScreenSurface =
  | "marketing-site" | "web-app" | "admin-panel"
  | "browser-extension" | "ios-app" | "android-app"
  | "desktop-app" | "embed-widget"
  // Apple platforms beyond the iPhone/iPad app. Every Apple surface is drawn
  // in Liquid Glass (lib/platforms/apple.ts).
  | "macos-app" | "watchos-app" | "visionos-app" | "tvos-app"

/** What the screen is drawn as. This decides the canvas ratio, the frame, and
 *  the platform's own design language — an iOS screen is not a desktop screen
 *  scaled down, it is a different set of rules. */
export type ScreenDevice =
  | "desktop" | "tablet"
  | "mobile-ios" | "mobile-android"
  | "extension-popup" | "extension-sidepanel"
  // Apple devices — all drawn in Liquid Glass.
  | "ipad" | "mac" | "apple-watch" | "vision-pro" | "apple-tv"

/** What kind of screen this is. The archetype decides the layout skeleton the
 *  image model is told to draw, which is the difference between "a SaaS page"
 *  and a screen that actually looks like a settings page.
 *
 *  The marketing half of this list exists because the first version had exactly
 *  one marketing archetype, so every product got a landing page and nineteen
 *  in-app screens — including products whose pricing page is the screen they
 *  are actually judged on. */
export type ScreenArchetype =
  // In-app
  | "dashboard" | "list" | "detail" | "form" | "settings" | "admin"
  | "auth" | "onboarding" | "empty-state"
  // The working surface of a single-purpose tool: input, processing, preview.
  | "tool"
  // Public
  | "marketing" | "pricing" | "feature" | "contact" | "docs"

/** One screen the planner decided is worth drawing, before any copy exists. */
export interface PlannedScreen {
  name: string
  route: string
  surface: ScreenSurface
  device: ScreenDevice
  archetype: ScreenArchetype
  /** 1–10. Drives render order, the quality tier, and what survives when the
   *  founder trims the set — not decoration. */
  importance: number
  /** One line: why this screen earns its place. Shown in the review list so the
   *  founder is trimming with a reason in front of them. */
  why: string
}

/** What the planner concluded about the product, before a single image. */
export interface SurfacePlan {
  /** The planner's own one-line reading of what this product is. Shown to the
   *  founder, because if this line is wrong every screen after it is wrong. */
  productKind: string
  surfaces: ScreenSurface[]
  screens: PlannedScreen[]
}

/**
 * Every word that will appear in a rendered screen, decided before the image
 * model runs.
 *
 * This exists because of one line in OpenAI's image guide: the models "can
 * still struggle with precise text placement and clarity". They invent
 * plausible-looking words when you leave the copy to them — which is how AI UI
 * mockups end up saying "Dashbaord" and "Reveune". Quoting exact, short strings
 * and asking for no extra text is the documented fix, so the copy is planned as
 * data first and the image model only renders it.
 */
export interface ScreenCopy {
  route: string
  name: string
  archetype: ScreenArchetype
  surface: ScreenSurface
  device: ScreenDevice
  importance: number
  why?: string
  /** The page's own H1. Short — long headings are where letters go wrong. */
  title: string
  subtitle?: string
  /** Sidebar, tab-bar or top-nav labels. One is marked active by the prompt. */
  nav: string[]
  primaryAction: string
  secondaryAction?: string
  /** Stat tiles, when the archetype has them. Values are real-looking and in
   *  the product's own units and currency. */
  metrics?: { label: string; value: string; delta?: string }[]
  table?: { columns: string[]; rows: string[][] }
  listItems?: { title: string; meta: string }[]
  formFields?: { label: string; value?: string }[]
  /** Pricing tiers, for the pricing archetype. */
  pricing?: { tier: string; price: string; note?: string; features: string[] }[]
  /** Marketing value propositions, for marketing / feature archetypes. */
  valueProps?: { title: string; body: string }[]
  /** Anything specific to this screen the skeleton would miss. */
  notes?: string
}

export interface VisualVariant {
  directionId: string
  url: string
  model: string
  createdAt: string
  costUsd: number
}

/** Job state for a visuals run, stored on the blueprint's __meta__ PageSpec. */
export interface VisualsJob {
  status: "idle" | "directions" | "awaiting-choice" | "rendering" | "complete" | "failed"
  /** 0-100, for the progress bar. */
  progress: number
  directionId?: string
  /** The three probe images, one per art direction. */
  directions?: VisualVariant[]
  /** What the planner decided this product is and which screens it has. Kept so
   *  the review step can show its reasoning, not just its output. */
  plan?: SurfacePlan
  /** Routes the founder kept. Absent means "everything planned". */
  selectedRoutes?: string[]
  renderedCount?: number
  totalCount?: number
  costUsd?: number
  error?: string
  startedAt?: string
  finishedAt?: string
}
