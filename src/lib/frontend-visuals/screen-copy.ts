// ────────────────────────────────────────────────────────────────────────────
// Planning the words before drawing the pixels.
//
// One text call turns the planned screen set into a copy deck: for each screen,
// the exact strings that will appear in it — nav labels, the title, the button,
// the column headers, four rows of believable data in the product's own domain
// and currency.
//
// This is the step that decides whether the gallery looks real. Left to the
// image model, a CRM table comes back with columns like "Costumer" and rows of
// smeared grey — because it is drawing the *idea* of text. Given four exact
// short strings per row, it draws those strings.
//
// What it no longer decides is WHICH screens exist. That is surface-plan.ts,
// which reads the product and ranks the screens it actually has; this step
// receives that list and writes words for it. The two were one step, and the
// copy planner was handed a fixed twenty-name SaaS checklist — which is how a
// browser extension ended up with four settings screens and no popup.
//
// Everything is clamped afterwards: long strings are where letterforms break
// down, so the normaliser is as important as the prompt.
// ────────────────────────────────────────────────────────────────────────────

import { generate, safeParseJSON } from "@/lib/ai/router"
import { MODELS } from "@/lib/ai/models"
import { deviceSpec } from "./devices"
import type { ScreenCopy, PlannedScreen } from "./types"

function clamp(s: unknown, max: number): string {
  return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max)
}

/** A phone's tab bar holds four labels, a sidebar holds five. Asking for the
 *  wrong count is how a phone screen ends up with a desktop nav drawn across
 *  the bottom of it. */
function navSize(device: PlannedScreen["device"]): number {
  // A watch screen has no navigation bar at all; three labels are generated
  // only so the copy shape stays the same, and the prompt does not draw them.
  if (device === "apple-watch") return 3
  return device === "mobile-ios" || device === "mobile-android" || device === "vision-pro" || device === "apple-tv" ? 4 : 5
}

function defaultNav(device: PlannedScreen["device"]): string[] {
  return navSize(device) === 4
    ? ["Home", "Library", "Activity", "Settings"]
    : ["Home", "Activity", "Reports", "Team", "Settings"]
}

/**
 * Strings that are too long, too many, or empty are the three ways this deck
 * degrades an image. All three are fixed here rather than trusted upstream.
 *
 * The planned screen is authoritative for everything structural — route, name,
 * archetype, surface, device, importance. The model only supplies words.
 */
function normalise(raw: any, planned: PlannedScreen): ScreenCopy {
  const title = clamp(raw?.title, 42) || planned.name

  const nav = (Array.isArray(raw?.nav) ? raw.nav : [])
    .map((n: unknown) => clamp(n, 18))
    .filter(Boolean)
    .slice(0, navSize(planned.device))

  const table = raw?.table && Array.isArray(raw.table.columns) && raw.table.columns.length
    ? {
        columns: raw.table.columns.map((c: unknown) => clamp(c, 16)).filter(Boolean).slice(0, 5),
        rows: (Array.isArray(raw.table.rows) ? raw.table.rows : [])
          .slice(0, 4)
          .map((r: unknown[]) => (Array.isArray(r) ? r.map(cell => clamp(cell, 20)).slice(0, 5) : []))
          .filter((r: string[]) => r.length > 0),
      }
    : undefined

  const pricing = Array.isArray(raw?.pricing)
    ? raw.pricing.slice(0, 3).map((t: any) => ({
        tier: clamp(t?.tier, 16),
        price: clamp(t?.price, 14),
        note: clamp(t?.note, 30) || undefined,
        features: (Array.isArray(t?.features) ? t.features : [])
          .map((f: unknown) => clamp(f, 34)).filter(Boolean).slice(0, 4),
      })).filter((t: any) => t.tier && t.price)
    : undefined

  const valueProps = Array.isArray(raw?.valueProps)
    ? raw.valueProps.slice(0, 3).map((v: any) => ({
        title: clamp(v?.title, 30), body: clamp(v?.body, 80),
      })).filter((v: any) => v.title)
    : undefined

  return {
    route: planned.route,
    name: planned.name,
    archetype: planned.archetype,
    surface: planned.surface,
    device: planned.device,
    importance: planned.importance,
    why: planned.why,
    title,
    subtitle: clamp(raw?.subtitle, 76) || undefined,
    nav: nav.length >= 3 ? nav : defaultNav(planned.device),
    primaryAction: clamp(raw?.primaryAction, 20) || "Continue",
    secondaryAction: clamp(raw?.secondaryAction, 20) || undefined,
    metrics: Array.isArray(raw?.metrics)
      ? raw.metrics.slice(0, 4).map((m: any) => ({
          label: clamp(m?.label, 22),
          value: clamp(m?.value, 12),
          delta: clamp(m?.delta, 10) || undefined,
        })).filter((m: any) => m.label && m.value)
      : undefined,
    table: table && table.columns.length ? table : undefined,
    listItems: Array.isArray(raw?.listItems)
      ? raw.listItems.slice(0, 5).map((i: any) => ({
          title: clamp(i?.title, 34), meta: clamp(i?.meta, 34),
        })).filter((i: any) => i.title)
      : undefined,
    formFields: Array.isArray(raw?.formFields)
      ? raw.formFields.slice(0, 7).map((f: any) => ({
          label: clamp(f?.label, 24), value: clamp(f?.value, 26) || undefined,
        })).filter((f: any) => f.label)
      : undefined,
    pricing: pricing?.length ? pricing : undefined,
    valueProps: valueProps?.length ? valueProps : undefined,
    notes: clamp(raw?.notes, 240) || undefined,
  }
}

export interface ScreenCopyInput {
  productName: string
  category: string
  audience: string
  problem: string
  /** Currency/locale hint so values read as this product's, not a US default. */
  currency?: string
  /** What the planner decided this product is — one line, and the strongest
   *  single steer on whether the copy sounds like this product or like SaaS. */
  productKind: string
  screens: PlannedScreen[]
}

export async function planScreenCopy(input: ScreenCopyInput): Promise<ScreenCopy[]> {
  const list = input.screens
    .map((s, i) => {
      const d = deviceSpec(s.device)
      return `${i + 1}. route "${s.route}" — ${s.name} · archetype ${s.archetype} · ${d.label} · ${s.why}`
    })
    .join("\n")

  const userPrompt = [
    `Product: ${input.productName}`,
    `What it is: ${input.productKind}`,
    `Category: ${input.category || "not stated"}`,
    `Audience: ${input.audience}`,
    `Problem it solves: ${clamp(input.problem, 300)}`,
    input.currency ? `Currency for any money value: ${input.currency}` : "",
    "",
    `Write the on-screen copy for exactly these ${input.screens.length} screens, in this order. Keep each route exactly as given — it is how the copy is matched back:`,
    list,
    "",
    'Return JSON: {"screens":[{"route":"/app/deals","title":"Deals","subtitle":"optional one line","nav":["Home","Deals","Contacts","Reports","Settings"],"primaryAction":"New deal","secondaryAction":"Import","metrics":[{"label":"Open pipeline","value":"<amount in the stated currency>","delta":"+8.2%"}],"table":{"columns":["Deal","Stage","Owner","Value"],"rows":[["<a customer name from the region of the audience>","Proposal","<a local first name + initial>","<amount in the stated currency>"]]},"listItems":[{"title":"...","meta":"..."}],"formFields":[{"label":"Company name","value":"Sharma Textiles"}],"pricing":[{"tier":"Starter","price":"₹999/mo","note":"For solo founders","features":["5 projects","Email support"]}],"valueProps":[{"title":"Short claim","body":"One sentence of proof."}],"notes":"anything the layout would miss"}]}',
    "",
    "RULES — these decide whether the rendered screens look real or fake:",
    "- Every string is real copy for THIS product. Never 'Lorem ipsum', never 'Item 1', never 'Sample data', never a placeholder.",
    "- Names, companies, amounts and dates must be plausible for the stated audience and their region — not US defaults if the audience is elsewhere.",
    "- Keep every string SHORT: nav ≤ 18 characters, titles ≤ 42, buttons ≤ 20, table cells ≤ 20. Long strings render as illegible mush.",
    "- Table screens: exactly 4 columns and exactly 4 rows. Dashboards: exactly 4 metrics.",
    "- nav is the SAME labels on every screen of the same surface, with the current screen's own label first. Phone screens (iPhone / Android) get exactly 4 tab labels; desktop and panels get 5.",
    "- An extension popup has no nav array worth speaking of — give it 3 short labels at most, and one primary action.",
    "- marketing screens: write `valueProps` (3) and a headline in `title` that states the product's actual claim, not 'Welcome to X'.",
    "- pricing screens: write exactly 3 `pricing` tiers with real prices in the stated currency, and 3–4 features each.",
    "- tool screens: `title` names the job ('Compress a PDF'), `primaryAction` is the verb the user came to do, and `formFields` or `listItems` describe the input and its result.",
    "- contact screens: `formFields` are the real fields, and `subtitle` says how fast someone replies.",
    "- Money values use the stated currency and its own digit grouping.",
    "- The empty-state screen's title and subtitle must say what to do next, not 'No data found'.",
  ].filter(Boolean).join("\n")

  const res = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    systemPrompt:
      "You are a senior product designer writing the literal on-screen copy for a software product. " +
      "Return valid JSON only. Every string you write will be drawn into a screenshot exactly as typed, " +
      "so it must be short, correctly spelled, and specific to this product.",
    maxTokens: 16000,
    temperature: 0.4,
    jsonMode: true,
    reasoningEffort: "medium",
    userPrompt,
  })

  const parsed = await safeParseJSON<any>(res.content, "openai")
  const raw: any[] = Array.isArray(parsed?.screens) ? parsed.screens : []
  const byRoute = new Map<string, any>()
  for (const r of raw) {
    const route = clamp(r?.route, 60)
    if (route) byRoute.set(route.toLowerCase(), r)
  }

  // Matched by route, falling back to position. A screen the model skipped
  // still gets drawn — from the plan alone, with defaulted copy — because a
  // missing screen in a paid run is worse than a plainly-worded one.
  return input.screens.map((planned, i) =>
    normalise(byRoute.get(planned.route.toLowerCase()) ?? raw[i] ?? {}, planned),
  )
}
