/**
 * Tech-stack reference catalog — curated, opinionated; India-specific
 * entries and rupee pricing apply only to founders selling in India.
 * ───────────────────────────────────────────────────────────────────────────
 * Used by v3/precompute/tech-stack.ts to seed the tech-stack-lockin section
 * with high-confidence stack data. The LLM then applies it to the founder's
 * specific idea (which lockins matter most, when to invest in escape hatches).
 *
 * Why curated, not LLM-generated:
 *   - "Razorpay charges 2% + GST" is a fact, not an LLM guess.
 *   - "Anthropic API has no SLA on free tier" is a fact.
 *   - These don't change month-to-month, so a catalog stays accurate longer
 *     than an LLM's training cutoff.
 *
 * Coverage philosophy: covers the 90% case for Indian SaaS. If a category
 * isn't here, the LLM falls back to its own knowledge — we don't block.
 */

export interface StackComponent {
  category:
    | "hosting"
    | "database"
    | "payments"
    | "ai-provider"
    | "auth"
    | "email"
    | "analytics"
    | "file-storage"
    | "search"
    | "queue"
    | "monitoring"
    | "cdn"
  /** Vendor name. */
  vendor: string
  /** What it does in plain English. */
  whatItDoes: string
  /** Severity of lock-in: light = swap in a sprint, heavy = swap kills the business. */
  lockInSeverity: "light" | "moderate" | "heavy"
  /** What concretely happens if this vendor disappears or 10x's price. */
  exitPain: string
  /** Concrete escape-hatch design — what to do early to keep options open. */
  escapeHatch: string
  /** When to invest in the hatch. */
  hatchTiming: string
  /** Indian-context pricing — shown only when the founder's market is India
   *  (precompute/tech-stack.ts); elsewhere the vendor's pricing page stands. */
  indianPricing?: string
  /** Source URL. */
  sourceUrl: string
}

/**
 * Stack candidates per use-case. A use-case is a coarse tag matched from
 * the idea text — e.g., "indian-fintech", "b2b-saas", "consumer-app".
 */
export const STACK_CATALOG: Record<string, StackComponent[]> = {
  "indian-fintech": [
    {
      category: "payments",
      vendor: "Razorpay Standard",
      whatItDoes: "Payment gateway for India. Cards, UPI, netbanking, wallets, EMI in one integration.",
      lockInSeverity: "moderate",
      exitPain: "Customers' saved cards do not move. Subscription tokens are vendor-bound. Refund history stays in Razorpay's dashboard.",
      escapeHatch: "Use Razorpay's own export APIs for ledger sync. Keep your DB as source of truth for orders, not Razorpay's order_id. Add a payment-router abstraction so a second gateway (Cashfree) can plug in.",
      hatchTiming: "Add the abstraction at day 1. It costs 1 day of work. Adding it after 5,000 customers costs 3 weeks.",
      indianPricing: "2% per transaction for domestic. 3% for international. + 18% GST. Settlement T+2 days.",
      sourceUrl: "https://razorpay.com/pricing",
    },
    {
      category: "database",
      vendor: "Postgres on Neon",
      whatItDoes: "Managed Postgres with branching and serverless scale. Free tier covers up to 3GB.",
      lockInSeverity: "light",
      exitPain: "Standard Postgres dump works. Neon-specific features (branching, time-travel) need migration if you leave.",
      escapeHatch: "Stick to standard Postgres features. Avoid Neon-only extensions for production data paths.",
      hatchTiming: "No special work needed. Standard pg_dump runs anywhere.",
      indianPricing: "Free up to 3GB. $19/month for 10GB pro. Charges in USD.",
      sourceUrl: "https://neon.tech/pricing",
    },
  ],
  "b2b-saas": [
    {
      category: "hosting",
      vendor: "Coolify (self-hosted)",
      whatItDoes: "Open-source Heroku alternative on your own VPS. Docker-based deploys.",
      lockInSeverity: "light",
      exitPain: "Almost none. You own the VPS, Coolify is just the deploy UI.",
      escapeHatch: "Standard Dockerfile + docker-compose works anywhere. Keep build commands portable.",
      hatchTiming: "No special work. Dockerfile is the contract.",
      indianPricing: "VPS from Hetzner CX22 starts at about ₹500 per month. Coolify itself is free.",
      sourceUrl: "https://coolify.io",
    },
    {
      category: "hosting",
      vendor: "Vercel",
      whatItDoes: "Next.js hosting with global CDN and serverless functions.",
      lockInSeverity: "moderate",
      exitPain: "Vercel-specific edge runtime + Image Optimization API + KV require code changes to leave. Build times can grow expensive at scale.",
      escapeHatch: "Stick to Next.js standalone build output. Avoid @vercel/* SDKs unless absolutely needed.",
      hatchTiming: "Standardise at day 1. Adding a custom Next.js host later is cheap if you stayed portable.",
      indianPricing: "Free tier covers most early apps. Pro at $20 per seat per month. Bandwidth charges add up at scale.",
      sourceUrl: "https://vercel.com/pricing",
    },
  ],
  "ai-product": [
    {
      category: "ai-provider",
      vendor: "Anthropic Claude API",
      whatItDoes: "LLM API. Sonnet for general work, Opus for hard reasoning, Haiku for cheap fast tasks.",
      lockInSeverity: "heavy",
      exitPain: "Prompts are tuned to Claude's behaviour. Tool-use schema is Anthropic-specific. Cost model is per-million-tokens with usage-based billing.",
      escapeHatch: "Build a router layer (lib/ai/router.ts pattern). Keep prompts in separate files, not inline. Test the same prompts against GPT and Gemini early to know what drifts.",
      hatchTiming: "Add the router at day 1 if you suspect provider switching ever matters. Costs 1 day.",
      indianPricing: "Billed in USD. Free credits for new accounts. Sonnet 4.6 is $3 input, $15 output per million tokens.",
      sourceUrl: "https://www.anthropic.com/pricing",
    },
    {
      category: "ai-provider",
      vendor: "OpenAI API",
      whatItDoes: "GPT-4, GPT-5, embeddings. Function calling, structured outputs.",
      lockInSeverity: "heavy",
      exitPain: "Same problem as Claude — prompts and tools are vendor-shaped. Fine-tunes are owned by OpenAI.",
      escapeHatch: "Same router pattern. Avoid OpenAI-specific assistants API for primary flows. Embed via open-source models (BGE, GTE) if cost matters.",
      hatchTiming: "Day 1 if AI is core. Embedding migration is the hardest — pick early and stick.",
      sourceUrl: "https://openai.com/api/pricing",
    },
  ],
  "consumer-app": [
    {
      category: "auth",
      vendor: "Google + Apple sign-in (custom JWT)",
      whatItDoes: "OAuth with the two providers everyone has, paired with your own JWT for session.",
      lockInSeverity: "light",
      exitPain: "Almost none. OAuth standards are portable.",
      escapeHatch: "Own the JWT signing key. Store the OAuth subject ID, not just the provider email.",
      hatchTiming: "Day 1 decision — bake your own JWT layer, do not start with Auth0/Clerk if cost matters at scale.",
      sourceUrl: "https://developers.google.com/identity",
    },
    {
      category: "analytics",
      vendor: "PostHog (self-hosted or cloud)",
      whatItDoes: "Product analytics + session replays + feature flags in one tool. Open source.",
      lockInSeverity: "light",
      exitPain: "Standard event schema works. Can self-host to leave cloud.",
      escapeHatch: "Track events with a thin wrapper so swapping to Mixpanel/Amplitude is just changing the sink.",
      hatchTiming: "Day 1 wrapper. 1 hour of work.",
      indianPricing: "Cloud free up to 1 million events per month. ₹0 self-hosted on your own VPS.",
      sourceUrl: "https://posthog.com/pricing",
    },
  ],
  // Payments outside India — the gateway most markets use. No fee figures:
  // they differ by country, so the evidence points to the vendor's own page.
  "global-fintech": [
    {
      category: "payments",
      vendor: "Stripe",
      whatItDoes: "Card and local payment methods, subscriptions (Billing), invoices and tax (Tax) in one integration, available in most markets.",
      lockInSeverity: "moderate",
      exitPain: "Saved cards and subscription objects live in Stripe; moving them needs Stripe's card-data migration and new subscription records.",
      escapeHatch: "Keep orders, plans and entitlements in your own database as the source of truth; store Stripe ids only as references. Put payments behind one module so a local gateway can be added for a market Stripe serves poorly.",
      hatchTiming: "Day 1 — the module costs a day now and weeks after the first thousand customers.",
      sourceUrl: "https://stripe.com/pricing",
    },
  ],
  // Universal cross-cutting — added to every detected use-case.
  "universal": [
    {
      category: "email",
      vendor: "Resend or AWS SES",
      whatItDoes: "Transactional email — signup, password reset, billing receipts.",
      lockInSeverity: "light",
      exitPain: "Standard SMTP works. Templates are portable.",
      escapeHatch: "Keep templates in your repo, not in the vendor's editor. Sender domain is yours, you set DKIM/SPF.",
      hatchTiming: "Day 1 — own the templates.",
      indianPricing: "Resend free up to 3,000 emails per month. SES is about ₹8 per 1,000 emails.",
      sourceUrl: "https://resend.com/pricing",
    },
    {
      category: "file-storage",
      vendor: "Cloudflare R2",
      whatItDoes: "S3-compatible object storage with zero egress fees.",
      lockInSeverity: "light",
      exitPain: "S3-compatible API — switching to AWS S3 or Backblaze B2 is a config change.",
      escapeHatch: "Use the S3 SDK, not R2-specific bindings. Keep bucket layout flat and predictable.",
      hatchTiming: "Day 1. The S3 SDK is the abstraction.",
      indianPricing: "Storage about ₹1.25 per GB per month. Zero egress (vs AWS S3's ₹7+ per GB egress).",
      sourceUrl: "https://www.cloudflare.com/r2",
    },
  ],
}

/**
 * Use-case detector — coarse keyword match. Picks 1-3 use-cases. Universal
 * is always included so generic cross-cutting components show up.
 */
export function detectUseCases(idea: string, opts: { india?: boolean } = {}): string[] {
  const text = idea.toLowerCase()
  const out: string[] = []
  // Razorpay and rupee pricing only for India — a payments idea for Poland
  // used to get them too.
  const india = opts.india || /\b(india|indian|upi|gst|rupee|razorpay)\b/.test(text)
  // Plurals too: "payments and invoices" matched nothing before.
  if (/\b(payments?|loans?|gst|invoic(e|es|ing)|tax(es)?|insurance|fintech|wallets?|upi|bank(s|ing)?)\b/.test(text)) out.push(india ? "indian-fintech" : "global-fintech")
  if (/\b(b2b|saas|enterprise|business|admin|dashboard|crm|productivity)\b/.test(text)) out.push("b2b-saas")
  if (/\b(ai|ml|llm|gpt|claude|nlp|gen[- ]?ai|chatbot|copilot|agent)\b/.test(text)) out.push("ai-product")
  if (/\b(consumer|b2c|social|community|content|video|gaming|app|mobile)\b/.test(text)) out.push("consumer-app")
  // Default if nothing matched — assume b2b-saas (most common on the platform).
  if (out.length === 0) out.push("b2b-saas")
  // Universal is always last so the LLM sees universal lockins after the
  // specific ones, matching how a consultant would mention them.
  out.push("universal")
  return out
}
