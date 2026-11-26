import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"

import { getSessionPayload, createSessionCookie, setSessionCookieOnResponse, isImpersonating } from "@/lib/jwt"
import { deriveDefaultWorkspaceName } from "@/lib/workspaces/default-name"
import { workspaceTypeToMode } from "@/lib/workspaces/types"

export async function GET() { return NextResponse.json({ ok: true }) }

export async function POST(req: NextRequest) {
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const userId = payload.sub

  try {
    const {
      displayName,
      role,
      workspaceName,
      workspaceType,
      primaryUseCase,
      experience,
      firstProjectName,
      firstProjectSummary,
      firstProjectIdea,
    } = await req.json()

    // 1. Update user profile
    // onboardingDone is always flipped to true on submit — the UI's "Skip
    // for now" button now advances the wizard locally and only the final
    // "Get started" click calls this endpoint. Empty fields fall back to
    // smart defaults (see deriveDefaultWorkspaceName below + P0-5). This
    // matches the product decision "skip kare to default dikhega" —
    // users walk through the wizard, skipping whatever they want, and
    // still land on the dashboard with a clean workspace.
    const updatedUser = await db.user.update({
      where: { id: userId },
      data: {
        name:           displayName?.trim()  || undefined,
        persona:        role                 || undefined,
        experience:     experience           || undefined,
        primaryUseCase: primaryUseCase       || undefined,
        onboardingDone: true,
      },
    })

    // 2. Find existing workspace or create new one
    let workspace = await db.workspace.findFirst({
      where: { ownerId: userId },
      orderBy: { createdAt: "asc" },
    })

    // Naming rule (userflow audit P0-5):
    //   - user typed a name in Step 2            → use exactly that
    //   - user skipped Step 2 BUT picked persona /
    //     workspaceType in earlier steps         → re-derive a smarter
    //                                              default (e.g. "Alex's
    //                                              Studio") than the
    //                                              signup placeholder
    //   - user skipped everything                → keep existing name
    //                                              (don't regress to
    //                                              "My Workspace")
    const explicitName = workspaceName?.trim() || null
    const derivedName  = deriveDefaultWorkspaceName({
      name: updatedUser.name,
      persona: updatedUser.persona,
      workspaceType,
    })
    const wsName = explicitName ?? derivedName
    // Canonical mode mapping (userflow audit F04) — previously this was a
    // binary solo-vs-team split that silently dropped Agency + Corporate
    // distinctions. The shared registry preserves all 4 categorical values.
    const mode = workspaceTypeToMode(workspaceType)

    if (workspace) {
      // Only rewrite the name when the user gave us a non-placeholder signal
      // (explicit input, OR a persona/workspaceType that yields a smarter
      // default than what's on disk). Never clobber with "My Workspace".
      const shouldRewrite = !!explicitName || (derivedName !== "My Workspace" && derivedName !== workspace.name)
      workspace = await db.workspace.update({
        where: { id: workspace.id },
        data: shouldRewrite ? { name: wsName, mode } : { mode },
      })
    } else {
      const slug = wsName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) + "-" + Date.now().toString(36)

      workspace = await db.workspace.create({
        data: { name: wsName, slug, ownerId: userId, mode },
      })

      await db.workspaceMember.create({
        data: { workspaceId: workspace.id, userId, role: "owner" },
      }).catch(e => {
        // Silent catch used to swallow drift — now logs at minimum so the
        // invariant "every workspace has a matching WorkspaceMember row"
        // can be spotted in server logs (userflow audit P2-6). The ws
        // access self-heal path in lib/workspaces/access.ts fixes this
        // lazily on next read but we want visibility at write time.
        console.error("[auth/sync] workspaceMember seed failed:", e?.message)
      })
    }

    // 3. Create first project only if name provided and no project exists yet.
    //    Return its id so the onboarding client can send the user straight
    //    to the premium Idea page — continuity from onboarding → project
    //    build, same pattern as /app/projects/new wizard uses.
    let firstProjectId: string | null = null
    if (firstProjectName?.trim()) {
      const existingProject = await db.project.findFirst({
        where: { workspaceId: workspace.id },
      })

      if (existingProject) {
        firstProjectId = existingProject.id
      } else {
        const projectSlug =
          firstProjectName
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 40) +
          "-" +
          (Date.now() + 1).toString(36) // +1 to avoid same ms as workspace slug

        const project = await db.project.create({
          data: {
            workspaceId: workspace.id,
            name:        firstProjectName.trim(),
            slug:        projectSlug,
            description: firstProjectIdea?.trim() || null,
            // Deliberately NOT setting `category` here (userflow audit F07).
            // The previous code mapped `primaryUseCase` ("Plan a new SaaS
            // from scratch" / "Research competitors & market" / etc.) into
            // `Project.category` — but category is a DOMAIN tag
            // (productivity / fintech / health) while primaryUseCase is a
            // GOAL. Conflating them broke the project-list filter and
            // search facet. primaryUseCase is stored on User for
            // personalization; the wizard/idea-page asks for the real
            // category separately.
          },
        })
        firstProjectId = project.id

        // Persist both fields if provided (userflow audit F13). Previously
        // onboarding captured ONLY a brief idea and the idea page opened
        // with a single populated field; users then saw 16 empty required-
        // looking inputs. Now Step 4 also collects `oneLineSummary` which
        // maps to the idea-page's most prominent hero field.
        if (firstProjectIdea?.trim() || firstProjectSummary?.trim()) {
          const problemTrim = firstProjectIdea?.trim() || null
          const summaryTrim = firstProjectSummary?.trim() || null
          await db.projectIdea.create({
            data: {
              projectId:        project.id,
              problemStatement: problemTrim,
              oneLineSummary:   summaryTrim,
              completenessScore: (problemTrim ? 30 : 0) + (summaryTrim ? 20 : 0),
            },
          }).catch(e => console.error("[auth/sync] projectIdea create failed:", e?.message))
        }
      }
    }

    // Refresh the session cookie so the onboardingDone=true claim reaches
    // the middleware on the very next request. Without this, the proxy
    // keeps redirecting /app/** to /onboarding until the user re-logs in
    // and the old JWT expires (24h).
    //
    // EXCEPT under impersonation: createSessionCookie() mints a plain 24h
    // login token with no `imp` claim, so refreshing here would convert an
    // admin's 1-hour supervised session into an ordinary day-long login as
    // the customer — losing both the expiry and every "this is an
    // impersonation" signal. Leave the short token in place instead.
    const res = NextResponse.json({ ok: true, firstProjectId })
    if (!(await isImpersonating())) {
      const freshToken = await createSessionCookie(updatedUser)
      setSessionCookieOnResponse(res, freshToken)
    }
    return res
  } catch (err: any) {
    console.error("[auth/sync]", err?.message)
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}
