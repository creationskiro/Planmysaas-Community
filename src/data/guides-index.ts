// ────────────────────────────────────────────────────────────────────────────
// Slim metadata-only index of guides. Used by the Navbar mega-menu + other
// marketing surfaces that only need {slug, title, readTime} — NOT the full
// per-guide sections[] payload which is embedded in `guides.ts`.
//
// Keep in sync with `guides.ts`. A precheck script at
// `scripts/check-lists-index.ts` asserts drift-free on build.
// ────────────────────────────────────────────────────────────────────────────

import type { GuidePage } from "@/types/content"

export type GuideIndexEntry = Omit<GuidePage, "sections">

export const guidesIndex: GuideIndexEntry[] = [
  { slug: "how-to-validate-a-saas-idea", title: "How to Validate a SaaS Idea (Without Building It First)", description: "Validation is not asking friends if your idea sounds good. It is a sequence of cheap tests that try to kill the idea, in the order that kills it fastest. This guide gives you that sequence, the evidence that actually counts, and the signals founders mistake for demand.", category: "Validation", icon: "Microscope", readTime: "15 min read" },
  { slug: "how-to-choose-a-saas-pattern", title: "How to Choose a SaaS Pattern for Your Idea (2026)", description: "Pattern-first planning beats feature-first planning. This guide walks through the seven SaaS pattern families, a decision tree for matching your idea to a pattern, when to stack two patterns, and what to do when your idea sits in whitespace. Practical, not theoretical.", category: "Strategy", icon: "Target",    readTime: "14 min read" },
  { slug: "rs-99-saas-unit-economics-traps", title: "6 Unit-Economics Traps at Rs 99 SaaS Pricing", description: "Rs 99 per month is not a low price. It is a specific business model with a thin margin and zero room for error. This guide names the six traps that kill pocket-money SaaS products in the first six months, and the fixes that keep the math working.", category: "Finance", icon: "BarChart3", readTime: "12 min read" },
  { slug: "how-to-plan-your-saas-in-2025", title: "How to Plan Your SaaS in 2026: The Complete Founder's Blueprint", description: "A step-by-step guide to planning, validating, and launching a SaaS product in 2026. Covers idea validation, tech stack, pricing, and go-to-market.", category: "Planning", icon: "Map",       readTime: "12 min read" },
  { slug: "saas-pricing-strategy-guide",  title: "SaaS Pricing Strategy Guide 2026: How to Price Your Product",     description: "Complete guide to SaaS pricing models, strategies, and psychology. Covers freemium, per-seat, usage-based, and value-based pricing with real examples.", category: "Pricing",  icon: "DollarSign", readTime: "10 min read" },
  { slug: "saas-metrics-guide",           title: "SaaS Metrics Guide: The 12 Numbers Every Founder Must Track",     description: "MRR, ARR, Churn, CAC, LTV, NRR — explained simply with formulas and benchmarks. Know which metrics matter at each stage of your SaaS growth.",         category: "Metrics",  icon: "BarChart3", readTime: "8 min read"  },
  { slug: "product-market-fit-guide",     title: "How to Find Product-Market Fit for Your SaaS in 2026",            description: "A practical guide to identifying, measuring, and achieving product-market fit. Includes the 40% test, retention curves, and real signals to watch.",       category: "Strategy", icon: "Target",    readTime: "9 min read"  },
  { slug: "go-to-market-strategy-saas",   title: "SaaS Go-to-Market Strategy: How to Get Your First 100 Customers", description: "Proven go-to-market playbooks for B2B SaaS, developer tools, and consumer SaaS. Step-by-step tactics to get your first 100 paying customers.",          category: "Growth",   icon: "Rocket",    readTime: "11 min read" },
]
