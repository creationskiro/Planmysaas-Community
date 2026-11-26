// ────────────────────────────────────────────────────────────────────────────
// Turning a planned screen into an image prompt.
//
// Structure follows OpenAI's image-prompting guide: labelled sections
// (SCENE / LAYOUT / COPY / STYLE / PLATFORM / CONSTRAINTS), required wording in
// quotes with its position stated, and an explicit "no other text" instruction.
//
// Everything the model could get wrong is stated rather than implied. A prompt
// that says "a premium SaaS dashboard" returns someone else's product; a prompt
// that says which rail is 240px, what the four column headers read, and that
// the numbers are tabular returns this product.
//
// The layout skeleton is chosen by archetype AND device. That pairing is the
// fix for the worst output this pipeline produced: every layout used to begin
// "a 240px left sidebar", so a phone screen and a browser-extension popup were
// both drawn as desktop dashboards.
// ────────────────────────────────────────────────────────────────────────────

import type { ArtDirection } from "./art-directions"
import { deviceSpec, isAppleDevice } from "./devices"
import type { ScreenCopy, ScreenArchetype, ScreenDevice } from "./types"

export interface ProductContext {
  name: string
  category: string
  audience: string
}

// ─── Desktop ────────────────────────────────────────────────────────────────

const DESKTOP_LAYOUT: Record<ScreenArchetype, string> = {
  marketing:
    "A public marketing page, drawn from the top of the page down: a slim centred top navigation bar with the wordmark " +
    "left, four links centred and one primary button right; then a hero occupying the upper half — the headline set very " +
    "large on the left above one line of sub-copy and two buttons side by side, and on the right a single framed product " +
    "screenshot tilted flat, not in a device mockup; then a thin row of six small monochrome customer wordmarks; then a " +
    "three-column row of value propositions, each an icon, a short bold title and two lines of text.",
  pricing:
    "A pricing page: a centred page heading with one line of sub-copy beneath it, a small monthly/annual toggle under " +
    "that, then exactly three plan cards side by side of equal height. The middle card is visually elevated — a stronger " +
    "border in the accent colour and a small 'Most popular' chip on its top edge. Each card holds the plan name, the " +
    "price set large with the period small beside it, one line of positioning text, a full-width button, and a checklist " +
    "of four features with small check icons. Below the cards, one line of reassurance text.",
  feature:
    "A marketing feature page: a compact centred header with an eyebrow label above a large headline and one line of " +
    "sub-copy; then one wide framed product screenshot; then two alternating rows where a short heading and paragraph sit " +
    "on one side and a smaller supporting visual on the other; then a slim full-width call-to-action band at the bottom.",
  contact:
    "A contact page: a two-column layout on a plain ground. The left column holds a heading, one short paragraph, and " +
    "three small contact details each with a line icon. The right column is a single card holding the form: labelled " +
    "fields stacked in one column, a message textarea two rows tall, and a full-width primary button.",
  docs:
    "A documentation page: a 260px left navigation rail of grouped links with one item active, a wide centre column of " +
    "prose at a comfortable reading width with one heading, two paragraphs and one fenced code block with a copy button, " +
    "and a narrow 200px right rail holding an 'On this page' list of anchors.",
  tool:
    "A single-purpose tool page: a slim top bar with the wordmark and one link, then a centred working area no wider than " +
    "880px. At its top a large drop zone with a dashed border, a line icon and one instruction line; below it a list of " +
    "the files or items currently being worked on, each row showing a name, a thin progress bar, a state label and a small " +
    "action; and under that a single wide primary button. The page is otherwise empty — this screen does one thing.",
  auth:
    "A single centred card about 400px wide on an otherwise empty ground, holding the product wordmark, the heading, " +
    "two stacked input fields with visible labels above them, one full-width primary button, and one small text link underneath.",
  onboarding:
    "A centred column with a thin step indicator across the top showing four steps with the second one active, " +
    "a heading, a short paragraph, one group of selectable option cards, and a primary button bottom-right.",
  dashboard:
    "A 240px left sidebar with the product wordmark at the top and the navigation list below it, a 56px top bar holding " +
    "the page title on the left and the primary action button on the right, then a row of stat tiles, then one wide chart " +
    "panel, then a table panel beneath it.",
  list:
    "A 240px left sidebar, a top bar with the page title and primary action, a filter row holding a search field and two " +
    "dropdown filters, then a full-width table panel that fills the rest of the screen.",
  detail:
    "A 240px left sidebar, a breadcrumb line, a record header with the title and a status chip beside it, then a two-column " +
    "body: a wide left column of content panels and a narrow 320px right column of metadata.",
  form:
    "A 240px left sidebar and a centred 640px form column: a heading, then labelled fields in a single column with real " +
    "spacing between groups, section dividers, and a sticky action bar at the bottom with a primary and a secondary button.",
  settings:
    "A 240px left sidebar, plus a secondary settings navigation rail of section links, and a content column of grouped " +
    "setting rows where each row has a label, a short description under it, and a control aligned to the right.",
  admin:
    "A denser operator layout: 240px sidebar, a top bar, a row of four small stat tiles, and a wide data table with more " +
    "columns and a row-selection checkbox column on the left.",
  "empty-state":
    "The normal application shell for this product, but the main content area holds a centred empty state: a small piece " +
    "of line-art, a short heading, one sentence of explanation, and a single primary button.",
}

// ─── Phone ──────────────────────────────────────────────────────────────────
//
// Not the desktop layout narrowed. A phone screen has one column, a large title
// under the status bar, and its navigation along the bottom.

const MOBILE_LAYOUT: Partial<Record<ScreenArchetype, string>> = {
  dashboard:
    "One column. Under the status bar, a large left-aligned page title, then a horizontally scrolling row of two and a " +
    "half stat cards (the third deliberately cut off at the right edge to show it scrolls), then one compact chart card, " +
    "then a short list of recent items. A floating tab bar with four destinations sits above the bottom edge.",
  list:
    "One column. A large left-aligned title under the status bar with a small filter control on its right, a search field " +
    "beneath it, then a single-column list of rows — each row a leading icon or thumbnail, a title, one line of metadata " +
    "under it, and a chevron on the right. A floating tab bar with four destinations sits above the bottom edge.",
  detail:
    "One column. A back chevron at the top left, then a hero block with the record's title and a status chip, then " +
    "stacked cards of grouped detail rows (label left, value right), and one full-width primary button pinned above the " +
    "home indicator.",
  form:
    "One column. A title, then stacked labelled fields at full width with generous vertical spacing, and a single " +
    "full-width primary button pinned above the home indicator. No sidebar, no multi-column groups.",
  settings:
    "One column of grouped rows inside rounded cards — each row a label on the left and a control, value or chevron on " +
    "the right — with small uppercase group captions between the cards. A floating tab bar sits above the bottom edge.",
  tool:
    "One column. A large title, then one prominent action area filling the upper half (a drop target or capture control), " +
    "then the list of items being worked on, then a full-width primary button pinned above the home indicator.",
  onboarding:
    "One column, centred: a large illustration-free graphic area, a bold short headline, two lines of body text, a row of " +
    "three page dots, and one full-width primary button above the home indicator.",
  auth:
    "One column, vertically centred: the wordmark, a heading, two stacked full-width fields, one full-width primary " +
    "button, and a small text link beneath. No tab bar on this screen.",
  "empty-state":
    "One column with the normal shell, but the content area centred on a small piece of line-art, a short heading, one " +
    "sentence of explanation and one full-width primary button. The tab bar stays visible.",
}

// ─── iPad and Mac ───────────────────────────────────────────────────────────
//
// The same jobs as the desktop layouts, in Apple's structure: a floating glass
// sidebar instead of a 240px rail, the screen's actions in the toolbar instead
// of a top bar, content in solid grouped sections. Marketing archetypes fall
// back to the desktop layouts — a marketing page is a web page.

const APPLE_SPLIT_LAYOUT: Partial<Record<ScreenArchetype, string>> = {
  dashboard:
    "The glass sidebar on the left holds the navigation. To its right, the content: a large title with the toolbar's " +
    "grouped glass buttons at top right, a row of stat cards, one wide chart card, then a list card of recent items.",
  list:
    "The glass sidebar on the left. The content: a large title, a toolbar at top right holding a search field and " +
    "grouped filter and add buttons, then a full-width list of rows in one solid rounded section — each row an icon, a " +
    "title, a line of metadata and a trailing value.",
  detail:
    "The glass sidebar on the left. The content: the record's title with a status capsule beside it and toolbar actions " +
    "at top right, then a wide column of grouped detail sections and a narrower inspector column on the right.",
  form:
    "The glass sidebar on the left. The content: a centred grouped form — rounded solid sections of labelled rows with " +
    "title-case section headers — and the primary prominent glass button in the toolbar at top right.",
  settings:
    "The glass sidebar on the left. The content: grouped rows inside rounded solid sections — label on the left, a " +
    "switch, value or chevron on the right — with title-case section headers between them.",
  admin:
    "The glass sidebar on the left. The content: a toolbar with search and filter controls, four small stat cards, then " +
    "a dense table in a solid section with a selection column on the left.",
  tool:
    "The glass sidebar on the left. The content: one large working area card (a drop target or the item being worked " +
    "on), the list of items in progress beneath it, and the primary prominent glass button in the toolbar.",
  onboarding:
    "No sidebar: one centred column — a large SF Symbol in the accent tint, a bold short headline, two lines of body " +
    "text, three page dots and one prominent glass button.",
  auth:
    "No sidebar: one centred column — the app icon, a heading, two stacked rounded fields, a full-width prominent glass " +
    "button and a small text link beneath.",
  "empty-state":
    "The glass sidebar on the left. The content area is centred on a large SF Symbol in the accent tint, a short " +
    "heading, one sentence of explanation and one prominent glass button.",
}

/** What a screen holds, without the chrome — for the platforms whose chrome is
 *  not a sidebar (Vision Pro's ornaments, Apple TV's top tab bar). */
const CONTENT_ONLY: Partial<Record<ScreenArchetype, string>> = {
  dashboard: "a row of stat cards, one wide chart card and a short list of recent items",
  list: "a search field and a list of rows, each an icon, a title and one line of metadata",
  detail: "the record's title with a status capsule, then grouped sections of label–value rows",
  form: "grouped sections of labelled fields and one prominent glass button",
  settings: "grouped rows — label on the left, a control on the right",
  admin: "a filter row above a dense table",
  tool: "one large working area and the list of items in progress",
  onboarding: "a large SF Symbol, a bold headline, two lines of text and one prominent glass button",
  auth: "a heading, two stacked rounded fields and one prominent glass button",
  "empty-state": "a large SF Symbol, a short heading, one sentence and one prominent glass button",
}

const WATCH_LAYOUT =
  "One short screen, nothing scrolled: the title at top left, then either one large value with a small label under " +
  "it or two to three short rows, and one or two glass buttons along the bottom edge."

// ─── Extension popup ────────────────────────────────────────────────────────

const POPUP_LAYOUT_DEFAULT =
  "Inside the popup, one column: a compact header with the wordmark and a small gear icon, then the working area — a " +
  "drop target or the current page's detected state — then a short list of items with their state, then one full-width " +
  "primary button pinned to the bottom edge of the popup.";

const POPUP_LAYOUT: Partial<Record<ScreenArchetype, string>> = {
  settings:
    "Inside the popup, one column: a compact header with a back chevron and the word for this section, then grouped " +
    "setting rows — label on the left, a switch or short value on the right — separated by thin dividers, and one small " +
    "text link at the bottom.",
  "empty-state":
    "Inside the popup, one column: the compact header, then a centred state — a small line icon, a short heading, one " +
    "sentence saying what to do on the page behind it — and one full-width primary button at the bottom.",
}

const SIDEPANEL_LAYOUT =
  "Inside the docked panel, one column: a compact header with the product name and a close control, then a scrolling " +
  "content column of cards or rows relating to the page on the left, and a primary action pinned to the panel's bottom " +
  "edge. The webpage to the left is a plausible real page for this product's users, drawn plainly and not in focus."

function layoutFor(archetype: ScreenArchetype, device: ScreenDevice): string {
  if (device === "mobile-ios" || device === "mobile-android") {
    return MOBILE_LAYOUT[archetype] ?? MOBILE_LAYOUT.list ?? DESKTOP_LAYOUT[archetype]
  }
  if (device === "ipad" || device === "mac") return APPLE_SPLIT_LAYOUT[archetype] ?? DESKTOP_LAYOUT[archetype]
  if (device === "apple-watch") return WATCH_LAYOUT
  const content = CONTENT_ONLY[archetype] ?? "the screen's main content"
  if (device === "vision-pro") {
    return `Inside the window: a large title at top left and toolbar actions at top right, then ${content}. Navigation lives in the tab ornament outside the window's left edge.`
  }
  if (device === "apple-tv") {
    return `Under the floating tab bar: a large title, then ${content}, drawn at living-room scale as rows of wide cards with exactly one in focus.`
  }
  if (device === "extension-popup") return POPUP_LAYOUT[archetype] ?? POPUP_LAYOUT_DEFAULT
  if (device === "extension-sidepanel") return SIDEPANEL_LAYOUT
  return DESKTOP_LAYOUT[archetype]
}

// ─── Copy ───────────────────────────────────────────────────────────────────

function quoted(list: string[]): string {
  return list.map(s => `"${s}"`).join(", ")
}

/** The navigation item this screen belongs to — the one whose label matches
 *  the title ("Journal" on the Journal screen), else the first. Marking the
 *  first item on every screen drew a "Journal" page with "Today" selected. */
function activeNav(c: ScreenCopy): string {
  const t = c.title.trim().toLowerCase()
  return c.nav.find(n => n.trim().toLowerCase() === t) ?? c.nav[0] ?? c.title
}

/** COPY section — every string that must appear, with its position. */
function copyBlock(c: ScreenCopy): string {
  const lines: string[] = []
  const active = activeNav(c)
  const phone = c.device === "mobile-ios" || c.device === "mobile-android"
  const popup = c.device === "extension-popup"
  const split = c.device === "ipad" || c.device === "mac"
  const watch = c.device === "apple-watch"
  const vision = c.device === "vision-pro"
  const tv = c.device === "apple-tv"

  if (c.archetype === "auth" || c.archetype === "onboarding") {
    lines.push(`The heading reads "${c.title}".`)
  } else if (c.archetype === "marketing" || c.archetype === "feature") {
    lines.push(`The top navigation links read ${quoted(c.nav)}.`)
    lines.push(`The hero headline reads "${c.title}".`)
  } else if (c.archetype === "pricing" || c.archetype === "contact" || c.archetype === "docs") {
    lines.push(`The top navigation links read ${quoted(c.nav)}.`)
    lines.push(`The page heading reads "${c.title}".`)
  } else if (popup) {
    lines.push(`The popup's header reads "${c.nav[0] ?? c.title}".`)
    lines.push(`The heading inside the popup reads "${c.title}".`)
  } else if (phone) {
    lines.push(`The tab bar labels, left to right, read ${quoted(c.nav)}, with "${active}" shown as the active tab.`)
    lines.push(`The large page title reads "${c.title}".`)
  } else if (watch) {
    lines.push(`The screen title reads "${c.title}".`)
  } else if (split) {
    lines.push(`The sidebar rows, top to bottom, read ${quoted(c.nav)}, with "${active}" shown as the selected row.`)
    lines.push(`The large title reads "${c.title}".`)
  } else if (vision) {
    lines.push(`The tab ornament holds one SF Symbol per destination (${quoted(c.nav)}) with the one for "${active}" selected; the ornament itself has no text.`)
    lines.push(`The window title reads "${c.title}".`)
  } else if (tv) {
    lines.push(`The top tab bar reads ${quoted(c.nav)}, left to right, with "${active}" selected.`)
    lines.push(`The large title reads "${c.title}".`)
  } else {
    lines.push(`The navigation labels, top to bottom, read ${quoted(c.nav)}, with "${active}" shown as the active item.`)
    lines.push(`The page title in the top bar reads "${c.title}".`)
  }

  if (c.subtitle) lines.push(`Directly under the title, one line of smaller secondary text reads "${c.subtitle}".`)

  lines.push(
    phone || popup
      ? `The primary button, full width near the bottom, reads "${c.primaryAction}".`
      : watch
        ? `The glass button at the bottom reads "${c.primaryAction}".`
        : split || vision
          ? `The prominent glass button in the toolbar, top right, reads "${c.primaryAction}".`
          : tv
            ? `A prominent button under the title reads "${c.primaryAction}".`
            : `The primary button, top right of the content area, reads "${c.primaryAction}".`,
  )
  if (c.secondaryAction) lines.push(`A quieter secondary button beside it reads "${c.secondaryAction}".`)

  if (c.valueProps?.length) {
    const props = c.valueProps.map(v => `"${v.title}" with "${v.body}" beneath it`).join("; ")
    lines.push(`The value propositions, left to right, are: ${props}.`)
  }

  if (c.pricing?.length) {
    c.pricing.forEach((t, i) => {
      const features = t.features.length ? ` Its feature list reads ${quoted(t.features)}.` : ""
      const note = t.note ? ` Under the price, one line reads "${t.note}".` : ""
      lines.push(`Plan card ${i + 1} is titled "${t.tier}" with the price "${t.price}".${note}${features}`)
    })
  }

  if (c.metrics?.length) {
    const tiles = c.metrics
      .map(m => `one tile labelled "${m.label}" showing "${m.value}"${m.delta ? ` with "${m.delta}" under it` : ""}`)
      .join("; ")
    lines.push(`The stat tiles are, left to right: ${tiles}.`)
  }

  if (c.table) {
    lines.push(`The table column headers read ${quoted(c.table.columns)}.`)
    c.table.rows.slice(0, 4).forEach((row, i) => {
      lines.push(`Row ${i + 1} reads ${quoted(row)}.`)
    })
  }

  if (c.listItems?.length) {
    const items = c.listItems.slice(0, 5).map(i => `"${i.title}" with "${i.meta}" beneath it`).join("; ")
    lines.push(`The list items are: ${items}.`)
  }

  if (c.formFields?.length) {
    const fields = c.formFields
      .slice(0, 7)
      .map(f => (f.value ? `"${f.label}" filled with "${f.value}"` : `"${f.label}" empty with placeholder text`))
      .join("; ")
    lines.push(`The form fields, in order, are: ${fields}.`)
  }

  if (c.notes) lines.push(c.notes)
  return lines.join(" ")
}

const CONSTRAINTS_BASE = [
  "Every word in the image must be one of the strings given above, spelled exactly as written, rendered crisply and legibly.",
  "Do not invent any other text. No lorem ipsum, no placeholder Latin, no repeated dummy words, no signature, no watermark, no caption.",
  "Where the layout implies more rows or labels than were given, draw those areas as plain unlabelled bars rather than inventing words.",
  "Icons are simple line icons at a consistent stroke weight, never emoji, never 3D icons, never illustrations inside buttons.",
  "Photographs of people are not used anywhere. Avatars are plain initials on a solid circle.",
  "Keep the composition perfectly aligned to a grid: consistent gutters, aligned baselines, equal card heights in a row.",
  "This is production software from a company with a design team, not a template: optical alignment, one clear focal point, and nothing decorative that does not carry information.",
]

const FILL_CANVAS =
  "The content fills the whole canvas top to bottom — no large empty band below the last element. If the given copy does " +
  "not fill the screen, extend the last region with more unlabelled rows or panels of the same shape rather than leaving dead space."

export function buildScreenPrompt(args: {
  product: ProductContext
  copy: ScreenCopy
  direction: ArtDirection
  /** True when this prompt goes to /images/edits with the direction probe
   *  attached. The worker does not use it — see worker.ts on why a fresh
   *  generation beats an edit — but the flag stays for the editing feature. */
  withReference: boolean
}): string {
  const { product, copy, direction, withReference } = args
  const device = deviceSpec(copy.device)

  const reference = withReference
    ? "REFERENCE — Image 1 is the approved style reference for this product: match its ground colour, panel colour, " +
      "border weight, corner radius, type sizes, spacing rhythm and accent usage exactly. Image 1 defines the look; " +
      "it does not define the layout or the words — those come from the LAYOUT and COPY sections below. " +
      "Do not copy Image 1's page structure or its text.\n\n"
    : ""

  // A popup floats over a page on purpose, so telling it to fill the canvas
  // would flatten exactly the thing that makes it read as an extension.
  const fills = copy.device === "extension-popup" ? "" : ` ${FILL_CANVAS}`
  const constraints = CONSTRAINTS_BASE.join(" ") + fills

  const platform = device.platformStyle ? `\n\n${device.platformStyle}` : ""
  // On an Apple device the direction gives colour, appearance and density;
  // Liquid Glass (the PLATFORM section) gives everything else.
  const style = isAppleDevice(copy.device) ? direction.appleSpec : direction.visualSpec

  return (
    `${reference}` +
    `SCENE — A single screen of "${product.name}", a ${product.category} product used by ${product.audience}. ${device.frame}\n\n` +
    `LAYOUT — ${layoutFor(copy.archetype, copy.device)}\n\n` +
    `COPY — ${copyBlock(copy)}\n\n` +
    `STYLE — ${style}${platform}\n\n` +
    `CONSTRAINTS — ${constraints}`
  )
}

/** The probe prompt: one representative screen per direction, used purely so
 *  the founder can choose a look. The worker picks which screen — the most
 *  important one in the plan, rather than a dashboard the product may not have. */
export function buildDirectionProbePrompt(args: {
  product: ProductContext
  copy: ScreenCopy
  direction: ArtDirection
}): string {
  return buildScreenPrompt({ ...args, withReference: false })
}
