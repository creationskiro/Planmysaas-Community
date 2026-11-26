// ────────────────────────────────────────────────────────────────────────────
// The bar a generated page spec has to clear.
//
// This is our own "App Frontend Rules" (CLAUDE.md), generalised so it can be
// handed to a founder building a different product. It exists because the
// blueprint used to describe a page as a set of components and stop there —
// which is the part of frontend work that is easy. What actually costs weeks
// later is everything the spec left out: what the page shows for the two
// seconds before data arrives, what it says when there is nothing to show,
// what happens when the request fails, what a delete asks before it deletes,
// what the page does at 390px, and whether anyone can read the grey text.
//
// Each of those is a field a page spec must fill in, with the same wording we
// hold ourselves to. A founder handing this to a developer or an AI agent gets
// a screen that is finished, not a screen that works on the happy path.
// ────────────────────────────────────────────────────────────────────────────

/** The twenty screens every product blueprint covers, split into the two
 *  halves that are generated in parallel. Keeping the split fixed means the
 *  two calls never argue about who owns a page. */
export const PAGE_SET_CORE = [
  "Landing / marketing home",
  "Sign up",
  "Log in (with forgot-password entry)",
  "Onboarding — first run",
  "Main dashboard",
  "Primary list / index for the core object",
  "Record detail for the core object",
  "Create / edit form for the core object",
  "Search and filter results",
  "Notifications / activity feed",
]

export const PAGE_SET_SUPPORTING = [
  "Settings — profile and account",
  "Settings — team, roles and invitations",
  "Settings — billing, plan and invoices",
  "Admin — overview",
  "Admin — users table with bulk actions",
  "Analytics / reporting",
  "Integrations or API keys",
  "Help / support",
  "Empty state for a brand-new workspace",
  "Error and offline states",
]

/** The JSON a single page spec must return. Kept terse: every extra character
 *  in the schema is an output token not spent on the actual content. */
export const PAGE_SCHEMA = `{
"name":"Deals","route":"/app/deals","purpose":"...","layout":"AppLayout",
"priority":"P0","estimatedComplexity":"high","pageCategory":"user-app",
"components":[{"name":"DealsTable","type":"organism","purpose":"...","props":[{"name":"rows","type":"Deal[]","required":true,"description":"..."}],"dataBindings":[{"model":"Deal","field":"stage","operation":"findMany","realtime":false}],"interactions":[{"trigger":"onRowClick","action":"open detail","apiCall":"/api/deals/:id"}],"children":["StageChip"]}],
"dataNeeds":[{"model":"Deal","operation":"findMany","filters":"workspaceId, stage","includes":["owner"]}],
"userFlows":["1. ..."],
"states":{
 "loading":{"pattern":"skeleton","shape":"Eight 36px table rows with a header bar, matching the real table's column widths","avoidsLayoutShift":true},
 "empty":{"when":"No deals yet","heading":"No deals yet","body":"Add your first deal to see it here.","action":"New deal"},
 "error":{"when":"The list request fails","heading":"Could not load deals","body":"Something went wrong on our side.","recovery":"Try again","reportsTo":"/api/errors"},
 "partial":"What the page shows when some sections load and others fail"
},
"destructiveActions":[{"action":"Delete deal","consequences":["Removes the deal and its notes","Frees the assigned quota"],"typeToConfirm":false,"reasonRequired":false,"undo":"Restorable for 30 days","tone":"danger"}],
"accessibility":{"landmarks":["nav","main"],"headingOrder":"h1 page title, h2 per panel","focusOrder":"Skip link, nav, filters, table, row actions","liveRegions":["Row count after filtering, announced politely"],"keyboard":"Every row action reachable by Tab; Escape closes the row drawer","contrastPairs":["Body on surface","Status chip text on chip fill"],"targets":"All controls at least 44x44 on touch"},
"responsive":{"breakpoints":{"phone":"Single column; the table becomes a stacked card list","tablet":"Sidebar collapses to icons","desktop":"Full layout"},"overflow":"The table scrolls inside its own container, never the page","minWidth":390},
"microcopy":{"primaryAction":"New deal","confirmations":["Deal created"],"errors":["That amount must be a number"],"help":"One line explaining the stage column"},
"performance":{"budgetKb":180,"lcpTarget":"2.0s on 4G","dataFetch":"Server component; table paginated at 50","images":"Avatars only, 32px, lazy"},
"qaChecks":["Renders with one h1 and a title","Empty state appears for a workspace with no deals","Filter updates the URL and survives a refresh","No sideways scroll at 390px"]
}`

/** The rules that decide whether the above is filled in honestly. */
export const PAGE_RULES = [
  "states.loading must describe a skeleton that matches the real content's shape and size, so nothing jumps when data arrives. 'Show a spinner' is not an answer.",
  "states.empty must tell the person what to do next in their own words, never 'No data found'.",
  "states.error must name what failed and offer a way forward. Never 'An error occurred'.",
  "destructiveActions: list every action that loses work. For each, say what is lost, whether it can be undone, and whether it is severe enough to require typing the name to confirm. A page with no destructive action returns an empty array.",
  "accessibility must be specific to THIS page's controls — which live region announces what, which element takes focus first. Generic advice like 'use semantic HTML' is a wasted field.",
  "responsive must say what actually changes at phone width, not that it 'is responsive'. Tables in particular have to say how they survive 390px.",
  "microcopy holds the literal strings — the button label, the toast after success, the validation message.",
  "performance.budgetKb is a number the founder can test against.",
  "qaChecks are assertions someone could write as a test today, not aspirations.",
  "Never use a native browser dialog for a confirmation — every destructive action goes through the product's own dialog component so it can carry consequences and an undo.",
  "Every route that loads data has a loading state and an error boundary at or above it.",
  // ── UI/UX Standards: Anti-Rookie System Rules & Conversion Architecture ──
  "Overlay & floating icon contrast: any navigation or action icon placed over media/imagery MUST sit inside a protective subtle container with backdrop-blur, slight surface fill and border, ensuring readability across dark, bright, or complex backgrounds.",
  "Layout grid & strict alignment: all components, margins, headings, and data points must snap to a coherent grid (e.g. 24px content margins); no arbitrary drifting elements.",
  "Color discipline: UI colors must support and elevate the content, not overpower it. Saturated brand colors are reserved for primary intent, never shouting backgrounds or noisy accents.",
  "Typography hierarchy & leading: use a single clean typeface family; build hierarchy through size, weight, and tone. Body and paragraph text must have generous line-height (leading >= 1.5) and softened contrast — headlines grab attention, paragraphs support understanding.",
  "Labels & badges: badges must be scannable and brief (e.g. '20% OFF' rather than '20% OFF DISCOUNT + Icon'); small uppercase labels must include breathing room via letter-spacing (tracking-wider).",
  "Trust signals & rating adjacency: ratings, review counts, and verified social proof must sit immediately adjacent to the primary entity title, giving users instant certainty: (1) what it is, (2) its rating, (3) whether others trust it.",
  "Icon uniformity: all feature, metric, and benefit icons must share identical visual logic (stroke weight, style, and muted harmonious palette) — never mixed outline and filled styles.",
  "Whisper-soft dividers: section dividers must be subtle and elegant (border-border/40), never dark heavy borders splitting screens into harsh blocks.",
  "Section rhythm: tighten excessive section gaps to preserve intuitive browsing flow and logical relationships between items.",
  "No redundant labels: never prepend self-evident prefixes like 'Price: $99' or 'Status: Active' when the value's syntax makes its meaning obvious.",
  "Entity titles vs variable quantities: titles must cleanly identify the entity without hardcoding variable quantities or pack sizes handled by selectors.",
  "Conversion CTA synergy: primary action buttons must sit adjacent to quantity/variant selectors, use refined sentence-case styling, and dynamically display the calculated total directly inside the button (e.g. 'Add to Cart • $24.00') to eliminate payment uncertainty.",
  "Sticky bottom action bar: on mobile and detailed conversion pages, primary conversion actions must remain fixed/sticky at the bottom so users can purchase at any point without scrolling back up.",
  "Scrollable card with sticky header: wrap detailed content in a scrollable card architecture where the entity title transitions into a sticky top navigation bar during deep scroll to preserve context.",
  "Predefined quick-select chips: provide one-tap pills for common quantities or tiers alongside custom steppers to eliminate repetitive tapping friction.",
  // ── 6 UX Psychology Principles (Scientific Conversion Engines) ──
  "Smart defaults: never give users blank forms or empty filters. Pre-fill the most common choices and display immediate result counts (e.g. 'Show 12 Available') — turning 'create from scratch' into effortless 'scan and adjust'.",
  "Goal gradient effect: onboarding and progress meters must NEVER start at 0%. Reframe account creation or workspace initialization as Step 1 so users start with artificial momentum (e.g. 20% complete).",
  "Reciprocity (value before gate): deliver a genuinely useful core preview, analysis score, or interactive utility before presenting sign-up or paywall gates. Never hold raw results hostage behind a blur.",
  "IKEA & endowment effect: allow users to customize, name, or configure something meaningful (title, colors, first item) BEFORE the registration wall. Closing the tab then feels like abandoning work they already own.",
  "Loss aversion framing: in upgrade modals and retention alerts, flip the framing from weak gains to the pain of loss (e.g. show named projects/files about to freeze, countdowns, and dismiss copy like 'I'll risk pausing workflows').",
  "Contrast effect & relative anchoring: never present addon costs or plan upgrades in isolation; always anchor against the primary package value or frame as a negligible percentage (e.g. 'Just 2.6% of your plan').",
]

/** Injected into the design-system prompt. The audit in contrast.ts checks
 *  the result, but asking for it up front means fewer failures to report. */
export const DESIGN_RULES = [
  "Body text must reach 4.5:1 against BOTH the background and the surface colour it sits on. Check the pair before you choose the grey.",
  "Secondary/muted text is held to the same 4.5:1 — it is still body text. Do not solve dimness with opacity; opacity lowers the real contrast ratio.",
  "If white text sits on the primary fill, the fill has to be dark enough for 4.5:1. If the brand colour is too light for that, say so and give the darker shade to use for filled buttons.",
  "Give the border colour enough separation from the surface to be visible.",
  "Name a focus-ring colour that is visible on every surface in the palette.",
  "Always specify protective container tokens (pill background + blur + border) for any interactive icon or chip that floats on top of media/images.",
  "Dividers and borders between sections must use subtle neutral shades (10-15% contrast over surface), never heavy stark lines.",
  "Buttons must use sentence case and provide space for calculated dynamic totals.",
]
