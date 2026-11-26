// InformalSource — anything the founder has done off-code that PlanMySaaS
// should treat as ground truth when generating the v1/v2 plan.
//
// Captured at the wizard, stored on Project.informalSources. AI generators
// consume the formatted version via formatInformalSourcesForPrompt() so
// they can say "extend your existing n8n workflow" instead of "build an
// automation from scratch".
//
// Light-touch by design: no OAuth, no scraping, no parsing of remote
// content. Just structured URL/JSON capture. Future phases can add
// per-kind parsers (Figma oEmbed, Sheets CSV, etc.) without changing
// this shape — the renderer falls back gracefully.

export type InformalSourceKind =
  | "notion"          // Notion docs / brainstorms
  | "figma"           // Figma designs / wireframes
  | "sheets"          // Google Sheets / Airtable schemas
  | "n8n"             // n8n / Make / Zapier workflows (paste JSON export)
  | "sop"             // Manual SOP / process doc (freeform paste)
  | "interviews"      // Customer interview notes (freeform paste)
  | "waitlist"        // Waitlist count / domain hint
  | "loom"            // Loom / video walkthrough
  | "competitor-shot" // Competitor screenshot URL
  | "social-post"     // Twitter / LinkedIn announcement URL

export interface InformalSource {
  kind:    InformalSourceKind
  // For URL-based kinds: the canonical link
  url?:    string
  // For paste-based kinds (n8n JSON, SOP text, interview notes): the content
  // (capped client-side to ~10KB so we don't bloat the project row)
  content?: string
  // ISO timestamp the user added this entry
  addedAt: string
  // Free-form note from the user — "this is the v1 design", "old workflow,
  // already half-broken", etc.
  note?:   string
}

// Renderer-side metadata. Single source of truth for labels/icons across
// the wizard, the idea page, and the AI prompt formatter.
export const INFORMAL_SOURCE_META: Record<InformalSourceKind, {
  label:        string
  inputType:    "url" | "paste" | "url-or-paste"
  placeholder:  string
  hint:         string
  promptVerb:   string                 // verb the AI should use ("extend", "respect", "reuse")
}> = {
  notion: {
    label:       "Notion docs / brainstorms",
    inputType:   "url",
    placeholder: "https://yourname.notion.site/your-page",
    hint:        "Paste a public-share Notion URL — we'll reference it as your planning doc.",
    promptVerb:  "respect the existing planning in",
  },
  figma: {
    label:       "Figma designs / wireframes",
    inputType:   "url",
    placeholder: "https://www.figma.com/file/abc123/My-Designs",
    hint:        "Paste your Figma file URL — AI will reference it instead of inventing screen layouts.",
    promptVerb:  "match the design intent of",
  },
  sheets: {
    label:       "Google Sheets / Airtable",
    inputType:   "url",
    placeholder: "https://docs.google.com/spreadsheets/d/abc123/edit",
    hint:        "Paste a shared Sheets/Airtable URL — schema design will mirror what you already have.",
    promptVerb:  "mirror the schema in",
  },
  n8n: {
    label:       "n8n / Make / Zapier workflow",
    inputType:   "paste",
    placeholder: '{"nodes": [...], "connections": {...}}',
    hint:        "Paste the workflow JSON export — AI will preserve your triggers + steps.",
    promptVerb:  "extend the workflow",
  },
  sop: {
    label:       "Manual SOP / process doc",
    inputType:   "paste",
    placeholder: "Step 1: …\nStep 2: …",
    hint:        "Paste the manual process you do today — AI will model it as automation candidates.",
    promptVerb:  "automate the manual process",
  },
  interviews: {
    label:       "Customer interview notes",
    inputType:   "paste",
    placeholder: "User A (paid plan): \"the worst part is…\"\nUser B (trial): \"I almost cancelled when…\"",
    hint:        "Paste raw quotes from user interviews — AI will weight problems by what users actually said.",
    promptVerb:  "address the pain points raised in",
  },
  waitlist: {
    label:       "Waitlist size / market signal",
    inputType:   "paste",
    placeholder: "1,234 emails collected over 8 weeks; 12% from .edu domains",
    hint:        "How many signups, top domains, any segment trends — AI uses this to size cold-start audience.",
    promptVerb:  "match the audience signal of",
  },
  loom: {
    label:       "Loom / video walkthrough",
    inputType:   "url",
    placeholder: "https://www.loom.com/share/abc123",
    hint:        "Paste a Loom or YouTube URL where you've explained the idea verbally.",
    promptVerb:  "honor the founder framing in",
  },
  "competitor-shot": {
    label:       "Competitor screenshot",
    inputType:   "url",
    placeholder: "https://imgur.com/abc.png  OR  competitor.com/dashboard",
    hint:        "URL to a screenshot or live page of a competitor pattern you want to copy or avoid.",
    promptVerb:  "reference the competitor pattern at",
  },
  "social-post": {
    label:       "Twitter / LinkedIn announcement",
    inputType:   "url",
    placeholder: "https://twitter.com/you/status/123",
    hint:        "If you've already announced the idea publicly, paste the post — AI will use your own framing.",
    promptVerb:  "stay consistent with the public framing in",
  },
}

export function isValidKind(s: string): s is InformalSourceKind {
  return s in INFORMAL_SOURCE_META
}
