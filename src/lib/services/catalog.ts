/**
 * Third-party services a founder's product commonly integrates — where their
 * official rules live, and what to look for in them.
 *
 * Owner rule (2026-10-02): every third-party service an app uses comes with
 * obligations in its own documentation — Google sign-in on Android needs
 * in-app account deletion, Meta's APIs need a data-deletion callback, Stripe
 * webhooks must be signature-verified, Gmail's restricted scopes need a
 * security assessment that takes weeks. The blueprint reads those documents
 * and follows them (lib/services/research.ts), and remembers what it read
 * (lib/services/store.ts) so every later plan starts from it.
 *
 * This file holds no obligations itself — only where to read and what to look
 * for. Obligations always come from reading the documents, with a source URL
 * and a quote, so nothing here can go stale silently. A service not listed is
 * still researched (by web search, official domain only); the catalog just
 * makes the common ones faster and more reliable.
 */

export interface CatalogService {
  key:     string
  name:    string
  /** Matched against the architecture, tech stack and idea to detect use. */
  detect:  RegExp
  category: "auth" | "payments" | "email" | "messaging" | "ai" | "social-api" | "data" | "storage" | "analytics" | "distribution" | "commerce" | "platform-design"
  /** Hosts whose pages count as official sources. */
  officialDomains: string[]
  /** Official pages to read first. Fetch failures are tolerated — research
   *  falls back to searching the official domains. */
  docs:   string[]
  /** What to look for — the obligation areas that matter for this service. */
  topics: string[]
  /** "guide": a platform's design and build guidance rather than a service the
   *  app integrates. Read, stored and refreshed the same way, but handed only
   *  to the stages that design and build the interface (lib/platforms/
   *  apple-guide.ts) — not to every stage as service obligations. */
  use?: "guide"
  /** Characters of fetched documents the research reads (default 45 000).
   *  A guide reads several long official pages. */
  docBudget?: number
}

const HIG = (page: string) => `https://developer.apple.com/design/human-interface-guidelines/${page}`
const APPLE_DOC = (path: string) => `https://developer.apple.com/documentation/${path}`
const WWDC = (year: number, id: number) => `https://developer.apple.com/videos/play/wwdc${year}/${id}/`

/**
 * Apple's own design and build guidance, read from developer.apple.com in
 * topic-sized parts so each read covers its pages in full (owner rule
 * 2026-10-03: every Apple platform is designed in Liquid Glass, from Apple's
 * official guides rather than from what a model remembers). Never detected
 * from text — services/plan.ts adds them when the plan ships on an Apple
 * platform (lib/platforms/apple.ts).
 */
const APPLE_GUIDES: CatalogService[] = [
  {
    key: "apple-guide-principles", name: "Apple design guide — principles and the Liquid Glass design system", category: "platform-design", use: "guide",
    detect: /(?!)/, officialDomains: ["developer.apple.com"], docBudget: 80_000,
    docs: [HIG("design-principles"), WWDC(2026, 250), WWDC(2025, 219), WWDC(2025, 356)],
    topics: ["Apple's design principles", "what Liquid Glass is and where it belongs", "hierarchy, harmony and consistency across devices", "how the interface relates to content"],
  },
  {
    key: "apple-guide-navigation", name: "Apple design guide — navigation and bars", category: "platform-design", use: "guide",
    detect: /(?!)/, officialDomains: ["developer.apple.com"], docBudget: 80_000,
    docs: [HIG("tab-bars"), HIG("toolbars"), HIG("sidebars"), HIG("split-views"), HIG("search-fields"), HIG("scroll-views"), HIG("ornaments")],
    topics: ["tab bars and when they adapt to a sidebar", "toolbar item grouping, placement and symbols", "sidebars and split views", "search placement, including search as a tab", "scroll edge effects", "visionOS ornaments"],
  },
  {
    key: "apple-guide-controls", name: "Apple design guide — buttons, menus, sheets and lists", category: "platform-design", use: "guide",
    detect: /(?!)/, officialDomains: ["developer.apple.com"], docBudget: 80_000,
    docs: [HIG("buttons"), HIG("menus"), HIG("sheets"), HIG("popovers"), HIG("segmented-controls"), HIG("lists-and-tables")],
    topics: ["button styles, sizes and prominence", "menus and menu item icons", "sheet and popover presentation and button placement", "segmented controls", "list and table structure"],
  },
  {
    key: "apple-guide-foundations", name: "Apple design guide — colour, typography, layout and branding", category: "platform-design", use: "guide",
    detect: /(?!)/, officialDomains: ["developer.apple.com"], docBudget: 80_000,
    docs: [HIG("color"), HIG("typography"), HIG("layout"), HIG("dark-mode"), HIG("branding")],
    topics: ["system colours and accent colour use", "Liquid Glass colour", "text styles and Dynamic Type", "custom fonts", "layout margins, safe areas and adaptive layouts", "Dark Mode", "expressing a brand on the platform"],
  },
  {
    key: "apple-guide-icons-accessibility", name: "Apple design guide — SF Symbols, app icons and accessibility", category: "platform-design", use: "guide",
    detect: /(?!)/, officialDomains: ["developer.apple.com"], docBudget: 80_000,
    docs: [HIG("sf-symbols"), HIG("app-icons"), HIG("accessibility")],
    topics: ["using SF Symbols", "layered Liquid Glass app icons", "VoiceOver, Dynamic Type, contrast and motion", "hit targets"],
  },
  {
    key: "apple-guide-platforms", name: "Apple design guide — designing for each Apple platform", category: "platform-design", use: "guide",
    detect: /(?!)/, officialDomains: ["developer.apple.com"], docBudget: 80_000,
    docs: [
      HIG("designing-for-ios"), HIG("designing-for-iphone-duo"), HIG("designing-for-ipados"), HIG("designing-for-macos"),
      HIG("designing-for-watchos"), HIG("designing-for-visionos"), HIG("designing-for-tvos"), HIG("focus-and-selection"),
    ],
    topics: ["iPhone conventions", "iPhone Duo poses, vertical controls and reserved regions", "iPad windows and multitasking", "Mac windows, menus and pointer", "Apple Watch glanceability", "visionOS windows and ornaments", "tvOS focus"],
  },
  {
    key: "apple-guide-build", name: "Apple build guide — implementing Liquid Glass in SwiftUI, UIKit and AppKit", category: "platform-design", use: "guide",
    detect: /(?!)/, officialDomains: ["developer.apple.com"], docBudget: 90_000,
    docs: [
      APPLE_DOC("swiftui/landmarks-building-an-app-with-liquid-glass"),
      APPLE_DOC("swiftui/view/glasseffect(_:in:)"),
      APPLE_DOC("swiftui/glasseffectcontainer"),
      APPLE_DOC("technologyoverviews/preparing-your-app-for-iphone-duo"),
      WWDC(2025, 323), WWDC(2026, 269), WWDC(2026, 278), WWDC(2026, 289),
    ],
    topics: ["which SwiftUI, UIKit and AppKit APIs adopt Liquid Glass", "toolbars, tab views and split views in code", "glassEffect, GlassEffectContainer and glass button styles", "adapting to iPhone Duo (ReservedRegion, ArrangementView)", "what to remove from older apps"],
  },
]

export const SERVICE_CATALOG: CatalogService[] = [
  {
    key: "google-signin", name: "Sign in with Google (Google OAuth)", category: "auth",
    detect: /\b(sign[- ]in with google|google (sign[- ]?in|login|oauth|auth(entication)?|identity)|login with google|google provider)\b/i,
    officialDomains: ["developers.google.com", "support.google.com", "cloud.google.com", "policies.google.com"],
    docs: [
      "https://developers.google.com/terms/api-services-user-data-policy",
      "https://support.google.com/cloud/answer/13463073",
      "https://developers.google.com/identity/branding-guidelines",
      "https://support.google.com/googleplay/android-developer/answer/13327111",
    ],
    topics: ["OAuth consent screen and app verification", "privacy policy and homepage requirements", "minimum scopes", "account deletion when accounts are created", "branding of the sign-in button", "limited use of user data"],
  },
  {
    key: "apple-signin", name: "Sign in with Apple / App Store", category: "auth",
    detect: /\b(sign[- ]in with apple|apple (sign[- ]?in|login|id)|app store|ios app)\b/i,
    officialDomains: ["developer.apple.com", "apple.com"],
    docs: [
      "https://developer.apple.com/app-store/review/guidelines/",
      "https://developer.apple.com/support/offering-account-deletion-in-your-app/",
      "https://developer.apple.com/sign-in-with-apple/",
    ],
    topics: ["in-app account deletion", "offering Sign in with Apple alongside other social logins", "privacy nutrition labels", "in-app purchase rules for digital goods", "App Review timelines"],
  },
  {
    // Not detected from free text: a plan "uses" Apple's design system when it
    // ships on an Apple platform, which lib/platforms/apple.ts decides from the
    // declared platforms and what the plan builds (services/plan.ts adds it).
    key: "apple-design", name: "Apple platform design (Liquid Glass / Human Interface Guidelines)", category: "platform-design",
    detect: /(?!)/,
    officialDomains: ["developer.apple.com"],
    docs: [
      APPLE_DOC("technologyoverviews/liquid-glass"),
      APPLE_DOC("technologyoverviews/adopting-liquid-glass"),
      HIG("materials"),
      APPLE_DOC("swiftui/applying-liquid-glass-to-custom-views"),
    ],
    topics: ["Liquid Glass on the functional layer only, never in content", "standard components and latest SDK adoption", "custom glass effects and GlassEffectContainer", "colour, tint and legibility over glass", "accessibility: reduce transparency, increase contrast, reduce motion", "per-platform navigation (tab bar, sidebar, toolbar, ornaments, focus)"],
  },
  // Right after the core rules, so the refresh cron reads them first.
  ...APPLE_GUIDES,
  {
    key: "google-play", name: "Google Play distribution", category: "distribution",
    detect: /\b(google play|play store|android app)\b/i,
    officialDomains: ["support.google.com", "developer.android.com", "play.google.com"],
    docs: [
      "https://support.google.com/googleplay/android-developer/answer/13327111",
      "https://support.google.com/googleplay/android-developer/answer/10787469",
    ],
    topics: ["account deletion in app and on the web", "data safety section", "billing for digital goods", "target API level", "review timelines"],
  },
  {
    key: "stripe", name: "Stripe", category: "payments",
    detect: /\bstripe\b/i,
    officialDomains: ["docs.stripe.com", "stripe.com"],
    docs: [
      "https://docs.stripe.com/webhooks",
      "https://docs.stripe.com/security/guide",
      "https://docs.stripe.com/strong-customer-authentication",
      "https://stripe.com/legal/restricted-businesses",
    ],
    topics: ["webhook signature verification", "PCI scope and using hosted fields", "strong customer authentication", "idempotency", "restricted businesses", "refunds and disputes"],
  },
  {
    key: "razorpay", name: "Razorpay", category: "payments",
    detect: /\brazorpay\b/i,
    officialDomains: ["razorpay.com"],
    docs: [
      "https://razorpay.com/docs/webhooks/validate-test/",
      "https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/",
      "https://razorpay.com/docs/payments/payments/capture-settings/",
    ],
    topics: ["payment signature verification", "webhook signature verification", "payment capture", "subscriptions and mandates", "KYC and website requirements"],
  },
  {
    key: "paypal", name: "PayPal", category: "payments",
    detect: /\bpaypal\b/i,
    officialDomains: ["developer.paypal.com", "paypal.com"],
    docs: ["https://developer.paypal.com/api/rest/webhooks/", "https://www.paypal.com/us/legalhub/acceptableuse-full"],
    topics: ["webhook verification", "acceptable use", "refunds and disputes"],
  },
  {
    key: "resend", name: "Resend", category: "email",
    detect: /\bresend\b/i,
    officialDomains: ["resend.com"],
    docs: ["https://resend.com/docs/dashboard/domains/introduction", "https://resend.com/legal/acceptable-use"],
    topics: ["domain verification (SPF, DKIM, DMARC)", "acceptable use and consent", "bounce and complaint handling", "unsubscribe for marketing email"],
  },
  {
    key: "sendgrid", name: "SendGrid", category: "email",
    detect: /\bsend ?grid\b/i,
    officialDomains: ["sendgrid.com", "docs.sendgrid.com", "www.twilio.com"],
    docs: ["https://www.twilio.com/docs/sendgrid/ui/account-and-settings/how-to-set-up-domain-authentication", "https://sendgrid.com/en-us/policies/acceptable-use"],
    topics: ["domain authentication", "acceptable use and consent", "unsubscribe handling", "event webhook verification"],
  },
  {
    key: "twilio", name: "Twilio (SMS / voice)", category: "messaging",
    detect: /\btwilio\b|\bsms (otp|verification|notifications?)\b/i,
    officialDomains: ["www.twilio.com", "twilio.com"],
    docs: ["https://www.twilio.com/docs/usage/webhooks/webhooks-security", "https://www.twilio.com/docs/messaging/compliance/a2p-10dlc", "https://www.twilio.com/en-us/legal/aup"],
    topics: ["webhook request validation", "A2P 10DLC and sender registration", "opt-in and opt-out (STOP)", "acceptable use"],
  },
  {
    key: "whatsapp-business", name: "WhatsApp Business Platform", category: "messaging",
    detect: /\bwhats ?app\b/i,
    officialDomains: ["developers.facebook.com", "business.whatsapp.com", "www.whatsapp.com"],
    docs: ["https://developers.facebook.com/docs/whatsapp/overview/getting-opt-in", "https://business.whatsapp.com/policy"],
    topics: ["opt-in before messaging", "message templates and the 24-hour window", "commerce and business policy", "webhook verification"],
  },
  {
    key: "meta-graph", name: "Meta (Facebook / Instagram) APIs", category: "social-api",
    detect: /\b(instagram|facebook|meta graph|graph api|meta api)\b/i,
    officialDomains: ["developers.facebook.com", "www.facebook.com"],
    docs: [
      "https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback",
      "https://developers.facebook.com/docs/app-review",
      "https://developers.facebook.com/terms/",
    ],
    topics: ["data deletion callback or instructions URL", "app review for each permission", "platform terms and data use", "business verification", "rate limits"],
  },
  {
    key: "youtube-api", name: "YouTube Data API", category: "social-api",
    detect: /\byou ?tube\b/i,
    officialDomains: ["developers.google.com"],
    docs: ["https://developers.google.com/youtube/terms/developer-policies", "https://developers.google.com/youtube/terms/required-minimum-functionality"],
    topics: ["developer policies and data storage limits", "required minimum functionality", "quota and audit", "privacy policy disclosures"],
  },
  {
    key: "x-api", name: "X (Twitter) API", category: "social-api",
    detect: /\b(twitter|x api|x\.com api)\b/i,
    officialDomains: ["developer.x.com", "docs.x.com"],
    docs: ["https://developer.x.com/en/developer-terms/policy"],
    topics: ["developer policy and data use", "content redistribution limits", "rate limits and access tiers"],
  },
  {
    key: "gmail-api", name: "Gmail API / Google Workspace restricted scopes", category: "data",
    detect: /\b(gmail|google workspace api|google drive api|google calendar api)\b/i,
    officialDomains: ["developers.google.com", "support.google.com"],
    docs: ["https://developers.google.com/gmail/api/auth/scopes", "https://support.google.com/cloud/answer/13465431", "https://developers.google.com/terms/api-services-user-data-policy"],
    topics: ["restricted and sensitive scopes", "security assessment (CASA) and its timeline", "limited use requirements"],
  },
  {
    key: "openai", name: "OpenAI API", category: "ai",
    detect: /\b(openai|gpt-?\d|chatgpt api)\b/i,
    officialDomains: ["openai.com", "platform.openai.com"],
    docs: ["https://openai.com/policies/usage-policies/", "https://platform.openai.com/docs/guides/safety-best-practices"],
    topics: ["usage policies and prohibited uses", "disclosing AI-generated content to users", "moderation of user input", "data retention and API data controls"],
  },
  {
    key: "anthropic", name: "Anthropic Claude API", category: "ai",
    detect: /\b(anthropic|claude)\b/i,
    officialDomains: ["www.anthropic.com", "docs.anthropic.com", "docs.claude.com"],
    docs: ["https://www.anthropic.com/legal/aup"],
    topics: ["acceptable use policy", "disclosing AI interaction", "high-risk use cases"],
  },
  {
    key: "supabase", name: "Supabase", category: "data",
    detect: /\bsupabase\b/i,
    officialDomains: ["supabase.com"],
    docs: ["https://supabase.com/docs/guides/database/postgres/row-level-security", "https://supabase.com/docs/guides/deployment/going-into-prod"],
    topics: ["row level security on every table", "service role key never in the browser", "production checklist", "auth email rate limits"],
  },
  {
    key: "firebase", name: "Firebase", category: "data",
    detect: /\bfirebase|firestore\b/i,
    officialDomains: ["firebase.google.com"],
    docs: ["https://firebase.google.com/docs/rules", "https://firebase.google.com/support/privacy"],
    topics: ["security rules on every collection", "App Check", "privacy and data processing terms"],
  },
  {
    key: "aws-s3", name: "Amazon S3", category: "storage",
    detect: /\b(aws s3|amazon s3|s3 bucket)\b/i,
    officialDomains: ["docs.aws.amazon.com"],
    docs: ["https://docs.aws.amazon.com/AmazonS3/latest/userguide/security-best-practices.html"],
    topics: ["block public access", "pre-signed URLs", "encryption at rest", "least-privilege IAM"],
  },
  {
    key: "cloudflare-r2", name: "Cloudflare R2", category: "storage",
    detect: /\b(cloudflare r2|\br2\b bucket|r2 storage)\b/i,
    officialDomains: ["developers.cloudflare.com"],
    docs: ["https://developers.cloudflare.com/r2/buckets/public-buckets/", "https://developers.cloudflare.com/r2/api/s3/presigned-urls/"],
    topics: ["public vs private buckets", "pre-signed URLs", "CORS"],
  },
  {
    key: "google-analytics", name: "Google Analytics", category: "analytics",
    detect: /\bgoogle analytics|\bga4\b/i,
    officialDomains: ["support.google.com", "developers.google.com"],
    docs: ["https://support.google.com/analytics/answer/9019185", "https://developers.google.com/tag-platform/security/guides/consent"],
    topics: ["consent mode and cookie consent", "no PII in analytics", "data retention settings"],
  },
  {
    key: "slack-api", name: "Slack API", category: "messaging",
    detect: /\bslack\b/i,
    officialDomains: ["api.slack.com", "docs.slack.dev"],
    docs: ["https://api.slack.com/authentication/verifying-requests-from-slack", "https://api.slack.com/security-best-practices"],
    topics: ["request signature verification", "token storage", "scopes", "app directory review"],
  },
  {
    key: "shopify", name: "Shopify apps", category: "commerce",
    detect: /\bshopify\b/i,
    officialDomains: ["shopify.dev"],
    docs: ["https://shopify.dev/docs/apps/build/privacy-law-compliance", "https://shopify.dev/docs/apps/launch/app-requirements-checklist"],
    topics: ["mandatory privacy (GDPR) webhooks", "app store requirements checklist", "billing API for charges"],
  },
  {
    key: "github-oauth", name: "GitHub OAuth / GitHub Apps", category: "auth",
    detect: /\bgithub (oauth|app|login|sign[- ]?in)|sign in with github\b/i,
    officialDomains: ["docs.github.com"],
    docs: ["https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/best-practices-for-creating-an-oauth-app"],
    topics: ["minimum scopes", "token storage", "webhook secret verification"],
  },
]

export function catalogEntry(key: string): CatalogService | undefined {
  return SERVICE_CATALOG.find(s => s.key === key)
}
