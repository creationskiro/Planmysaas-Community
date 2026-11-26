import { NextRequest, NextResponse } from "next/server"
import { SECURITY_PLAN_RULES } from "@/lib/blueprint/security-baseline"
import { MODELS } from "@/lib/ai/models"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { notifyFrontendBlueprintGenerated } from "@/lib/notifications/notify"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"
import {
  PAGE_SET_CORE, PAGE_SET_SUPPORTING, PAGE_SCHEMA, PAGE_RULES,
} from "@/lib/frontend-blueprint/standard"
import { generateDesignSystem } from "@/lib/frontend-blueprint/design-system"
import { auditDesignSystem } from "@/lib/frontend-blueprint/contrast"
import { BASELINE_MODULES } from "@/lib/blueprint/baseline"
import { loadAppleGuide, renderAppleGuide } from "@/lib/platforms/apple-guide"

export const maxDuration = 300

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard
  try {
    const versions = await db.frontendBlueprintVersion.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "desc" },
      include: { routes: true, pages: true },
    })
    return NextResponse.json(versions)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const dep = await enforceStageDeps(project.id, "frontend_blueprint")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "frontend-blueprint", projectId: project.id })
  if (block) return block

  const fullProject = await db.project.findUnique({
    where: { id: project.id },
    include: {
      idea: true,
      productDefinition: true,
      architectureVersions: { ...CURRENT.architecture, include: { nodes: true } },
      featureSpecVersions: { ...CURRENT.features, include: { specs: { orderBy: { order: "asc" } } } },
      technicalDesignVersions: {
        ...CURRENT.techDesign,
        include: { dataModels: true, services: true, apiGroups: { include: { endpoints: true } } },
      },
    },
  })
  if (!fullProject) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const count = await db.frontendBlueprintVersion.count({ where: { projectId: project.id } })
  const version = await db.frontendBlueprintVersion.create({
    data: { projectId: project.id, versionTag: `v${count + 1}`, status: "generating" },
  })

  // Generation wrapped in Nova v3 pipeline.
  const result = await runWithNovaPipeline({
    stage:        "frontend_blueprint",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { frontendBlueprintVersionId: version.id },
    generator: async (extras) => {
      void extras
      try {
        await runGeneration(version.id, fullProject, userId)
      } catch (err: any) {
        console.error("[frontend-blueprint] generator error:", err)
        await db.frontendBlueprintVersion.update({ where: { id: version.id }, data: { status: "failed" } }).catch(() => {})
        throw err
      }
      const fresh = await db.frontendBlueprintVersion.findUnique({
        where: { id: version.id },
        select: { status: true, _count: { select: { routes: true, pages: true } } },
      })
      if (fresh?.status !== "complete") {
        throw new Error(`Frontend blueprint generation failed (status: ${fresh?.status ?? "unknown"})`)
      }
      return {
        frontendBlueprintVersionId: version.id,
        status:     fresh?.status ?? "unknown",
        routeCount: fresh?._count.routes ?? 0,
        pageCount:  fresh?._count.pages  ?? 0,
      }
    },
  })
  return pipelineResponse(result)
}

async function runGeneration(versionId: string, project: any, userId: string) {
  // Ground the whole UI/UX blueprint (pages, routes, layout, design) in the
  // real validation data — personas drive the page set + flows, primary
  // channel drives the landing/marketing routes, WTP + verdict shape the
  // paywall/onboarding. So the founder's validation isn't wasted on the UI.
  // Spine (decided scope, roles, plans, components, feature titles) + founder
  // notes + validation. Routes, pages and role gates come from it — a plan
  // with no admin roles gets no admin console.
  const { loadBlueprintContext } = await import("@/lib/blueprint/context")
  const { renderSpine } = await import("@/lib/blueprint/spine")
  const bp = await loadBlueprintContext(project.id)
  const validationBlock = [renderSpine(bp.spine, "downstream"), bp.founderBlock.trim(), bp.validationBlock].filter(Boolean).join("\n\n")
  const pageSets = scopedPageSets(bp.spine)
  const customerSlugs = bp.spine.userRoles.map(slug)
  const staffSlugs = bp.spine.adminRoles.map(slug)
  const ctx = (validationBlock ? validationBlock + "\n\n" : "") + buildContext(project)
  const dataModels = project.technicalDesignVersions?.[0]?.dataModels?.map((m: any) => m.name).join(", ") ?? "N/A"
  const sys = (role: string) => `You are a ${role}. Return valid JSON only. Be specific to "${project.name}".\n\n${SECURITY_PLAN_RULES}`
  // Apple builds are specified in Liquid Glass (lib/platforms/apple.ts); the
  // full rule block is already in ctx via the spine.
  const apple = bp.spine.applePlatforms.map(a => a.platform)
  // Apple's own design guide, read from developer.apple.com (lib/platforms/
  // apple-guide.ts). Normally read already, after the architecture; a first
  // Apple plan waits up to a minute for it and the rest arrives for the next.
  const appleGuide = apple.length
    ? renderAppleGuide(await loadAppleGuide({ waitMs: 60_000 }).catch(() => []), "design")
    : ""
  const appleRules = apple.length
    ? `\n- APPLE BUILDS (${apple.join(", ")}): a page that exists in an Apple app names its native structure — TabView with the floating glass tab bar, NavigationSplitView with the inset glass sidebar, .toolbar groups, .sheet — and is specified in Liquid Glass per the APPLE PLATFORMS block${appleGuide ? " and the APPLE DESIGN GUIDE below" : ""}. Layout can differ from the web page; the material cannot. Never describe an Apple screen with neumorphism, claymorphism, glassmorphism cards, skeuomorphism or Material components.${appleGuide ? `\n\n${appleGuide}` : ""}`
    : ""

  // One call per concern, in parallel. The page specs are split across two
  // calls because the contract each page has to fill in — loading skeleton,
  // empty and error copy, destructive-action consequences, accessibility,
  // responsive behaviour, microcopy, performance budget, QA checks — does not
  // fit twenty times over in one response, and a truncated page spec is worse
  // than a missing one.
  const pageCall = (half: string, set: string[]) =>
    generate({
      provider: "openai", model: MODELS.openai.chat, systemPrompt: sys("frontend architect"),
      maxTokens: 24000, temperature: 0.3, jsonMode: true, reasoningEffort: "medium",
      userPrompt: `${ctx}

Write the ${half} page specs for ${project.name}. Data models: ${dataModels}.

Cover exactly these ${set.length} screens, in this order, mapped onto what ${project.name} actually does:
${set.map((p, i) => `${i + 1}. ${p}`).join("\n")}

Return JSON: {"pages":[${PAGE_SCHEMA}]${half === "core" ? ',"layoutSystems":[{"name":"AppLayout","description":"...","structure":"Sidebar+TopBar+Main","responsive":"...","components":["Sidebar"]}],"stateManagement":{"approach":"RSC+SWR","globalState":["auth"],"serverState":["data"],"notes":"..."}' : ""}}

RULES — the fields below are the difference between a spec someone can build from and a list of component names:
${PAGE_RULES.map(r => `- ${r}`).join("\n")}
- 3-4 components per page, each with real props, dataBindings against the models above, and interactions.${half === "core" && apple.length ? `\n- layoutSystems also include one layout per Apple platform (${apple.join(", ")}), built from that platform's own Liquid Glass navigation.` : ""}${appleRules}
- Everything specific to ${project.name}. No generic SaaS filler.`,
    })

  const [r1, r2a, r2b, r3] = await Promise.allSettled([
    // ROUTES (~30s)
    generate({
      provider: "openai", model: MODELS.openai.chat, systemPrompt: sys("frontend architect"), maxTokens: 16000, temperature: 0.3, jsonMode: true, reasoningEffort: "medium",
      userPrompt: `${ctx}\n\nGenerate routes for ${project.name}. JSON: {"routeGroups":[{"group":"(marketing)","description":"Public","middleware":[],"routes":[{"path":"/","label":"Landing","layout":"MarketingLayout","auth":false,"roles":["public"]}]},{"group":"(auth)","description":"Auth","middleware":[],"routes":[{"path":"/login","label":"Login","layout":"AuthLayout","auth":false,"roles":["public"]}]},{"group":"/app","description":"User app","middleware":["auth"],"routes":[{"path":"/app/dashboard","label":"Dashboard","layout":"AppLayout","auth":true,"roles":["${customerSlugs[0] ?? "member"}"]}]},{"group":"/admin","description":"Staff realm","middleware":["staff-auth","mfa"],"routes":[{"path":"/admin/login","label":"Staff sign-in","layout":"StaffAuthLayout","auth":false,"roles":["public"]},{"path":"/admin/users/:userId","label":"Customer 360","layout":"AdminLayout","auth":true,"roles":["${staffSlugs[0] ?? "platform_owner"}"]}]}]}
RULES:
- Cover the COMPLETE product: every feature of every module reachable, MVP and later releases (typically 30-70 routes including the staff realm). Mark later-release routes in their label, e.g. "Forecasts (release 2)".
- Customer routes ((auth), /app) use only customer role slugs: ${customerSlugs.length ? customerSlugs.join(", ") : "member"} — plus "public" for unauthenticated routes.
- The /admin group is the SEPARATE staff realm: its own sign-in at /admin/login with an MFA step, its own layout, middleware "staff-auth" (never the customer session), and only staff role slugs: ${staffSlugs.join(", ")}. It includes at least: staff sign-in + MFA, users list with search, Customer 360 at /admin/users/:userId, the activity & audit log, and staff management for the owner role. No customer route accepts a staff role and no staff route accepts a customer role.
- ONE URL scheme for public, per-record pages (pick one pattern, e.g. /o/:slug, and use it everywhere).
- Specific to ${project.name}.`,
    }),
    pageCall("core", pageSets.core),
    pageCall("supporting", pageSets.supporting),
    // DESIGN (~20s) — the model decides from this product's own evidence and
    // code builds the tokens; see lib/frontend-blueprint/design-system.ts for
    // why the old prompt handed every product PlanMySaaS's orange-on-black.
    generateDesignSystem({ ctx, productName: project.name, applePlatforms: bp.spine.applePlatforms, brandColors: bp.spine.brief.brief.brand?.colors }),
  ])

  let routeData: any = { routeGroups: [] }
  let pageData: any = { pages: [], layoutSystems: [], stateManagement: {} }
  let designSystem: any = {}

  if (r1.status === "fulfilled") { try { routeData = await safeParseJSON<any>(r1.value.content, "openai") } catch (e) { console.error("[routes] parse:", e) } }
  if (r3.status === "fulfilled" && r3.value) designSystem = r3.value

  // Merge the two page halves. Either can fail on its own — ten good pages
  // beat none — and the layout/state answers only come from the core half.
  for (const [label, settled] of [["core", r2a], ["supporting", r2b]] as const) {
    if (settled.status !== "fulfilled") { console.error(`[pages.${label}] call failed`); continue }
    try {
      const part = await safeParseJSON<any>(settled.value.content, "openai")
      pageData.pages.push(...(Array.isArray(part?.pages) ? part.pages : []))
      if (Array.isArray(part?.layoutSystems) && part.layoutSystems.length) pageData.layoutSystems = part.layoutSystems
      if (part?.stateManagement && Object.keys(part.stateManagement).length) pageData.stateManagement = part.stateManagement
    } catch (e) { console.error(`[pages.${label}] parse:`, e) }
  }

  // The palette is generated, so it is checked rather than trusted — a
  // blueprint that ships unreadable greys hands every screen the same bug.
  const contrast = auditDesignSystem(designSystem)
  if (!contrast.passes) {
    console.warn(`[frontend-blueprint] palette has ${contrast.issues.length} contrast failure(s)`)
  }

  const hasRoutes = (routeData.routeGroups ?? []).some((g: any) => g.routes?.length > 0)
  const hasPages = (pageData.pages ?? []).length > 0
  if (!hasRoutes && !hasPages) {
    await db.frontendBlueprintVersion.update({ where: { id: versionId }, data: { status: "failed" } })
    return
  }

  const flatRoutes = (routeData.routeGroups ?? []).flatMap((g: any) => (g.routes ?? []).map((r: any) => ({ ...r, group: g.group })))

  await Promise.all([
    ...flatRoutes.map((r: any) => db.routeDefinition.create({ data: { frontendBlueprintVersionId: versionId, path: r.path ?? "/", label: r.label ?? r.path, layout: r.layout, auth: r.auth ?? true, roles: r.roles ?? [] } })),
    ...(pageData.pages ?? []).map((p: any) => db.pageSpec.create({
      data: {
        frontendBlueprintVersionId: versionId,
        name: p.name,
        route: p.route,
        purpose: p.purpose,
        layout: p.layout,
        components: p.components ?? [],
        dataNeeds: p.dataNeeds ?? [],
        notes: JSON.stringify({
          userFlows: p.userFlows ?? [],
          states: p.states ?? [],
          priority: p.priority ?? "P1",
          estimatedComplexity: p.estimatedComplexity ?? "medium",
          pageCategory: p.pageCategory ?? "user-app",
          destructiveActions: p.destructiveActions ?? [],
          accessibility: p.accessibility ?? null,
          responsive: p.responsive ?? null,
          microcopy: p.microcopy ?? null,
          performance: p.performance ?? null,
          qaChecks: p.qaChecks ?? [],
          accessibilityNotes: p.accessibilityNotes ?? "",
          performanceNotes: p.performanceNotes ?? "",
          uiUxStandards: {
            overlayProtection: "Floating actions & navigation over media use protective glass pills (bg-background/80 backdrop-blur-md border border-border/40) for 100% legibility on all backgrounds.",
            trustPlacement: `Ratings, verified social proof, and status signals are placed directly adjacent to ${p.name || "the primary title"} for immediate trust validation.`,
            ctaDynamics: "Primary actions sit beside quantity/tier selectors, use sentence case, and dynamically render calculated totals inside the button (e.g. 'Action • $Total').",
            mobilePattern: "Sticky bottom action bar on mobile viewports (<768px); scrollable card architecture where title transitions into a sticky top header on deep scroll.",
            frictionReduction: "1-tap predefined chips for common quantities/tiers alongside custom steppers to eliminate repetitive tapping friction.",
            visualHygiene: "Strict 24px grid alignment, single curated typeface family with body line-height >= 1.5, whisper-soft dividers (border-border/40), and zero redundant label prefixes.",
            smartDefaults: "Pre-fills common choices and active result counts; converts blank-form intimidation into effortless 'scan and adjust'.",
            goalGradient: "Onboarding/progress never starts at 0%; initialization is counted as Step 1 (progress >= 20%) to build immediate momentum.",
            reciprocity: "Delivers a genuine utility/analysis preview first, transforming sign-up/upgrade gates into a natural 'save report' prompt.",
            ikeaEffect: "Lets users customize/build an initial artifact before registration, instilling psychological ownership so leaving feels like abandonment.",
            lossAversion: "Upgrade and limit alerts highlight the immediate loss of active assets/features with explicit risk dismissals ('I'll risk it').",
            contrastAnchoring: "Addons and upgrades are anchored against larger reference purchases or presented as small percentages (e.g. 'Just 2.6% of order').",
          },
        }),
      },
    })),
    db.pageSpec.create({ data: { frontendBlueprintVersionId: versionId, name: "__meta__", route: "__meta__", purpose: "Blueprint metadata", components: pageData.layoutSystems ?? [], dataNeeds: Object.keys(designSystem).length > 0 ? [designSystem] : [], notes: JSON.stringify({ stateManagement: pageData.stateManagement ?? {}, contrast, routeGroups: (routeData.routeGroups ?? []).map((g: any) => ({ group: g.group, description: g.description, middleware: g.middleware ?? [] })) }) } }),
  ])

  await db.frontendBlueprintVersion.update({ where: { id: versionId }, data: { status: "complete" } })

  notifyFrontendBlueprintGenerated(userId, project.name, project.id)

  await chargeAndReturn({
    workspaceId: project.id ? project.workspaceId : project.workspaceId,
    action: "frontend-blueprint",
    projectId: project.id,
    userId,
  })

  console.log(`[frontend-blueprint] done: ${flatRoutes.length} routes, ${(pageData.pages ?? []).length} pages`)
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")

/**
 * The standard twenty screens, fitted to the decided scope. The fixed set
 * included an admin console, a team-and-roles screen and a billing screen for
 * every product — so a founder-run MVP with no admin roles got six admin
 * pages its PRD said it would not have. Screens the spine rules out are
 * replaced by the MVP modules' own main screens, keeping ten per half so the
 * two parallel calls still split the work evenly.
 */
function scopedPageSets(spine: import("@/lib/blueprint/spine").BlueprintSpine): { core: string[]; supporting: string[] } {
  const core = [...PAGE_SET_CORE]
  // The staff realm's screens are part of the platform baseline (lib/blueprint/
  // baseline.ts): a separate sign-in, the user list, Customer 360 and the audit
  // log replace the generic admin overview and the integrations screen.
  const STAFF_SCREENS = [
    "Admin — staff sign-in (separate realm from customers, MFA step)",
    "Admin — users list with search, filters and bulk actions",
    "Admin — Customer 360: one user's profile, accounts and roles, plan, billing, usage, full activity timeline, sessions and devices, tickets, notes — and every staff action on them",
    "Admin — activity & audit log (who did what, before and after)",
  ]
  let supporting = [
    ...PAGE_SET_SUPPORTING.filter(p => !p.startsWith("Admin") && !p.startsWith("Integrations") && !p.startsWith("Help")),
    ...STAFF_SCREENS,
  ]
  if (spine.userRoles.length <= 1) supporting = supporting.filter(p => !p.startsWith("Settings — team"))
  // Product modules only — the baseline modules already have their screens above.
  const baselineNames = new Set(BASELINE_MODULES.map(b => b.name))
  const moduleScreens = spine.mvpModules.filter(m => !baselineNames.has(m.name)).map(m => `${m.name} — main screen`)
  while (supporting.length < PAGE_SET_SUPPORTING.length && moduleScreens.length) supporting.push(moduleScreens.shift()!)
  return { core, supporting }
}

function buildContext(project: any) {
  const idea = project.idea
  const productDef = project.productDefinition
  const arch = project.architectureVersions?.[0]
  const feat = project.featureSpecVersions?.[0]
  const techDesign = project.technicalDesignVersions?.[0]
  const modules = arch?.nodes?.filter((n: any) => !n.parentId).map((n: any) => n.label).join(", ") ?? ""
  const features = feat?.specs?.slice(0, 8).map((s: any) => s.title).join(", ") ?? ""
  const dataModels = techDesign?.dataModels?.map((m: any) => m.name).join(", ") ?? ""
  const services = techDesign?.services?.map((s: any) => s.name).join(", ") ?? ""
  const userRoles = (productDef?.userRoles as string[] ?? []).join(", ")
  return `Product: ${project.name}\nCategory: ${project.category ?? "SaaS"}\nProblem: ${idea?.problemStatement ?? "N/A"}\nAudience: ${idea?.targetAudience ?? "N/A"}\nModules: ${modules || "N/A"}\nFeatures: ${features || "N/A"}\nData Models: ${dataModels || "N/A"}\nServices: ${services || "N/A"}\nUser Roles: ${userRoles || "user, admin"}`
}
