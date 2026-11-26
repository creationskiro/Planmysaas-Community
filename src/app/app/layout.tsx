import { ThemeProvider } from "@/components/providers/theme-provider"
import { CurrentUserProvider } from "@/components/providers/current-user"
import { db } from "@/lib/db"
import { getUser } from "@/lib/auth"
import { getActiveWorkspaceEntitlement } from "@/lib/subscription"
import { AppShell } from "@/components/layout/app-shell-v3"
import { WelcomeModal } from "@/components/onboarding/WelcomeModal"
import { MilestoneToast } from "@/components/app/MilestoneToast"
import { PresenceHeartbeat } from "@/components/app/presence-heartbeat"
import { MobileExperienceBanner } from "@/components/app/mobile-experience-banner"
import { NewProjectModalProvider } from "@/app/app/projects/new-project-button"
import { PipelineProvider } from "@/components/autopilot/pipeline-context"

// NO force-dynamic — cookies already make this dynamic automatically.
// force-dynamic was overriding staleTimes.dynamic=30 to 0, killing Router Cache.

// Hard noindex for the entire authenticated app surface (/app/*). robots.txt
// already blocks /app/ for compliant crawlers; this layer covers:
//   • Slack / Twitter / iMessage link unfurlers (which often ignore robots.txt)
//   • LLM scrapers + archive.org bots that follow noindex but ignore robots
//   • Anyone who pastes a workspace URL — should produce ZERO preview leak
// Cascades to every nested page (outreach, projects, settings, etc.) via
// Next.js metadata merging. We omit description / openGraph / twitter on
// purpose — authenticated URLs should produce zero unfurl content if they
// ever escape into a chat / social channel.
export const metadata = {
  title: "Plan My SaaS",
  robots: {
    index: false, follow: false,
    nocache: true, noarchive: true, nosnippet: true, noimageindex: true,
    googleBot: { index: false, follow: false },
  },
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId } = await getUser()
  const access = await getActiveWorkspaceEntitlement(userId)

  // First-visit welcome modal — server-side gated on User.welcomeShownAt
  // so it fires exactly once per account regardless of which onboarding
  // exit path the user took (skip / seed-project / redirect_url). Covers
  // all three paths the old `?welcome=1` banner missed.
  let showWelcome: { userName: string | null } | null = null
  if (userId) {
    const u = await db.user.findUnique({
      where: { id: userId },
      select: { name: true, welcomeShownAt: true, onboardingDone: true },
    }).catch(() => null)
    if (u && !u.welcomeShownAt && u.onboardingDone) {
      showWelcome = { userName: u.name }
    }
  }

  return (
    // One screen-high column: the banners take their height, the shell the rest.
    <div className="flex h-screen flex-col overflow-hidden supports-[height:100dvh]:h-dvh">
      {/* Mobile-experience hint — banner only renders when the viewport
          is <=768px AND the user hasn't dismissed it. Renders nothing on
          desktop / dismissed-state, so it doesn't affect the wider-screen
          layout at all. Lives above the AppShell so the sidebar collapse
          and main content reflow naturally below it on mobile. */}
      <MobileExperienceBanner />
      {showWelcome && <WelcomeModal userName={showWelcome.userName} />}
      <MilestoneToast />
      <PresenceHeartbeat />
      {/* NewProjectModalProvider wraps the shell so every "New Project"
          CTA in the app (projects page, dashboard hero, sidebar, sabha
          portfolio, Cmd-K palette) can call useNewProjectModal().openModal()
          and the picker mounts ONCE inside this provider. Old direct links
          to /app/projects/new still work (that route redirects to
          /app/ideas?next=create) — but the new CTAs route here for the
          richer popup UX. */}
      {/* The theme lives here rather than in the root layout: this is one of
          only two surfaces that can switch theme, and keeping next-themes off
          the public pages keeps them free of its injected boot script. */}
      <ThemeProvider>
        {/* Who is signed in, for private things kept in the browser — Nova's
            conversations, Growth settings — so each account sees only its own. */}
        <CurrentUserProvider userId={userId ?? null}>
          <NewProjectModalProvider>
            {/* Generate All state, around the shell: the project sidebar (in the
                shell) and the project pages (inside it) must share one run. */}
            <PipelineProvider>
              <AppShell access={access}>{children}</AppShell>
            </PipelineProvider>
          </NewProjectModalProvider>
        </CurrentUserProvider>
      </ThemeProvider>
    </div>
  )
}
