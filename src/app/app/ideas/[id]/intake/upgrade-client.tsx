"use client"

/**
 * UpgradeIntakeClient — single-page form for `Idea.kind="upgrade"`.
 *
 * The greenfield IntakeClient is a 5-step conversational flow that
 * infers target user / geography from the rawInput. That makes no sense
 * for a v2 plan, where the user has a concrete repo + a concrete v2
 * goal — both are explicit inputs, not inferences.
 *
 * Form layout:
 *   1. Connect repo — GitHub OAuth (Connect App) or paste a public URL.
 *   2. (Optional) Live URL — used by the URL probe at scan time.
 *   3. "Why v2?" — required textarea (40–2000 chars).
 *   4. (Optional, collapsed) goal dimensions chips · must-keep · must-change.
 *   5. (Optional, collapsed) budget · timeline.
 *
 *   Final CTA → PATCH /api/ideas/[id]/intake?finalize=true, then push to
 *   /app/ideas/[id] where the user can trigger the upgrade analysis run.
 *
 * Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §6.
 */

import { useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import {
  ArrowLeft, ArrowRight, ChevronDown, ChevronRight, GitBranch,
  Globe, Loader2, Trash2, Sparkles, AlertCircle, CheckCircle2,
} from "lucide-react"
// Detected-stack preview rendered just below the connect block when a scan
// has run. Gives the founder visible evidence the scanner picked up real
// facts (framework, prisma models, deps) before they spend credits on the
// validation pipeline. 2026-05-30.
import { DetectedStackCard } from "./detected-stack-card"
import { confirmAction } from "@/components/shared/confirm-dialog"

const ACCENT = "#FF7A00"
const ACCENT_DARK = "#E86E00"

const UPGRADE_GOAL_MIN = 40
const UPGRADE_GOAL_MAX = 2000

interface Connection {
  id: string
  provider: "github"
  externalId: string
  displayName: string
  status: "active" | "disconnected" | "revoked" | "error"
  createdAt: string
}

interface UpgradeAnswers {
  github?: { installationId: number; repoOwner: string; repoName: string; repoUrl: string; defaultBranch: string }
  publicRepo?: { repoUrl: string }
  liveUrl?: string
  upgradeGoal?: string
  goalDimensions?: string[]
  mustKeep?: string
  mustChange?: string
  budget?: "<5k" | "5-25k" | "25-100k" | "100k+"
  timeline?: "this-month" | "3mo" | "6mo" | "flexible"
}

const GOAL_DIMENSIONS = [
  { key: "new-audience",       label: "New audience",       hint: "Open to a new persona / market" },
  { key: "new-revenue-model",  label: "Revenue model",      hint: "Free → paid, new tier, pricing change" },
  { key: "performance",        label: "Performance",        hint: "Make it faster / cheaper / leaner" },
  { key: "platform-expansion", label: "Platform expansion", hint: "Add iOS / Android / API / mobile" },
  { key: "feature-depth",      label: "Feature depth",      hint: "Double down on existing job-to-be-done" },
  { key: "tech-debt",          label: "Tech debt",          hint: "Rewrite for maintainability / DX" },
  { key: "compliance",         label: "Compliance",         hint: "SOC2 / HIPAA / GDPR readiness" },
] as const

const BUDGET_OPTIONS = [
  { value: "<5k",      label: "Under $5k" },
  { value: "5-25k",    label: "$5k – $25k" },
  { value: "25-100k",  label: "$25k – $100k" },
  { value: "100k+",    label: "$100k+" },
] as const

const TIMELINE_OPTIONS = [
  { value: "this-month", label: "This month" },
  { value: "3mo",        label: "3 months" },
  { value: "6mo",        label: "6 months" },
  { value: "flexible",   label: "Flexible" },
] as const

interface Props {
  ideaId: string
  rawInput: string
  initialAnswers: Record<string, unknown>
  initialStatus: string
}

export function UpgradeIntakeClient({ ideaId, rawInput, initialAnswers, initialStatus }: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const connectError = searchParams.get("connect_error")
  const justConnected = searchParams.get("connected")

  const seed = initialAnswers as UpgradeAnswers

  const [publicRepoUrl, setPublicRepoUrl] = useState(seed.publicRepo?.repoUrl ?? "")
  const [liveUrl, setLiveUrl] = useState(seed.liveUrl ?? "")
  const [upgradeGoal, setUpgradeGoal] = useState(seed.upgradeGoal ?? "")
  const [goalDims, setGoalDims] = useState<string[]>(seed.goalDimensions ?? [])
  const [mustKeep, setMustKeep] = useState(seed.mustKeep ?? "")
  const [mustChange, setMustChange] = useState(seed.mustChange ?? "")
  const [budget, setBudget] = useState<UpgradeAnswers["budget"]>(seed.budget)
  const [timeline, setTimeline] = useState<UpgradeAnswers["timeline"]>(seed.timeline)

  const [connections, setConnections] = useState<Connection[] | null>(null)
  const [showOptional, setShowOptional] = useState(false)
  const [savingPublicRepo, setSavingPublicRepo] = useState(false)
  const [publicRepoErr, setPublicRepoErr] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitErr, setSubmitErr] = useState<string | null>(null)

  // Load current connections so the user sees their connected repo (and
  // can disconnect / swap before submitting).
  async function refreshConnections() {
    try {
      const res = await fetch(`/api/ideas/${ideaId}/upgrade/connections`)
      if (!res.ok) { setConnections([]); return }
      const data = (await res.json()) as Connection[]
      setConnections(data)
    } catch { setConnections([]) }
  }
  useEffect(() => { void refreshConnections() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ideaId])

  const activeConn = useMemo(
    () => connections?.find((c) => c.status === "active") ?? null,
    [connections],
  )

  const goalLen = upgradeGoal.trim().length
  const goalReady = goalLen >= UPGRADE_GOAL_MIN && goalLen <= UPGRADE_GOAL_MAX

  async function attachPublicRepo() {
    setPublicRepoErr(null)
    if (!publicRepoUrl.trim()) {
      setPublicRepoErr("Paste the https://github.com/owner/repo URL first.")
      return
    }
    setSavingPublicRepo(true)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/upgrade/connections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: publicRepoUrl.trim() }),
      })
      const body = await res.json().catch(() => ({} as { error?: string }))
      if (!res.ok) {
        setPublicRepoErr(body?.error ?? `Failed to attach repo (${res.status})`)
        return
      }
      await refreshConnections()
    } catch (e) {
      setPublicRepoErr(e instanceof Error ? e.message : "Network error")
    } finally {
      setSavingPublicRepo(false)
    }
  }

  async function disconnect(connId: string) {
    const { confirmed } = await confirmAction({
      title: "Disconnect this repo?",
      description: "Stored credentials are purged immediately.",
      details: ["Past scan results are kept.", "Reconnecting means authorising again."],
      confirmLabel: "Disconnect repo",
      tone: "danger",
    })
    if (!confirmed) return
    await fetch(`/api/ideas/${ideaId}/upgrade/connections/${connId}`, { method: "DELETE" })
    await refreshConnections()
  }

  function toggleDim(key: string) {
    setGoalDims((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])
  }

  async function saveAndContinue() {
    setSubmitErr(null)
    if (!goalReady) {
      setSubmitErr(`Tell us why v2 — ${UPGRADE_GOAL_MIN}+ characters.`)
      return
    }
    setSubmitting(true)

    // Build the PATCH body. Connection itself is stored as a separate row
    // (ProviderConnection); we don't echo it back into intakeAnswers — the
    // scan endpoint reads the connection table directly. We DO surface
    // publicRepo here when the user pasted a URL but the connection row
    // hasn't been written yet (graceful fallback so the upgrade goal
    // survives a refresh).
    const body: UpgradeAnswers = {
      upgradeGoal: upgradeGoal.trim(),
      ...(goalDims.length > 0 ? { goalDimensions: goalDims } : {}),
      ...(mustKeep.trim() ? { mustKeep: mustKeep.trim() } : {}),
      ...(mustChange.trim() ? { mustChange: mustChange.trim() } : {}),
      ...(budget ? { budget } : {}),
      ...(timeline ? { timeline } : {}),
      ...(liveUrl.trim() ? { liveUrl: liveUrl.trim() } : {}),
      ...(publicRepoUrl.trim() && !activeConn
        ? { publicRepo: { repoUrl: publicRepoUrl.trim() } }
        : {}),
    }

    try {
      const res = await fetch(`/api/ideas/${ideaId}/intake?finalize=true`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const j = await res.json().catch(() => ({} as { error?: string }))
      if (!res.ok) {
        setSubmitErr(j?.error ?? `Save failed (${res.status})`)
        return
      }
      router.push(`/app/ideas/${ideaId}`)
    } catch (e) {
      setSubmitErr(e instanceof Error ? e.message : "Network error")
    } finally {
      setSubmitting(false)
    }
  }

  // The page already redirects users away if the idea is in a terminal
  // state; we leave initialStatus untouched (no further branching needed
  // on the client). But suppress unused-var warning explicitly.
  void initialStatus

  return (
    <div className="app-page-body" style={{ height: "100%" }}>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "32px 20px 80px", width: "100%" }}>

        <Link
          href="/app/ideas"
          style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            fontSize: 12, color: "var(--muted-fg)", textDecoration: "none", marginBottom: 18,
          }}
        >
          <ArrowLeft style={{ width: 13, height: 13 }} />
          Back to Ideas
        </Link>

        <div style={{ marginBottom: 26 }}>
          <span
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "4px 10px", borderRadius: 99, marginBottom: 10,
              background: `${ACCENT}15`, color: ACCENT,
              fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase",
            }}
          >
            <GitBranch style={{ width: 11, height: 11 }} />
            Upgrade Mode
          </span>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "var(--fg)", letterSpacing: "-0.02em", margin: "0 0 6px" }}>
            Plan your v2
          </h1>
          <p style={{ fontSize: 13.5, color: "var(--muted-fg)", lineHeight: 1.55, margin: 0 }}>
            Tell us about your current product and what v2 needs to do. We&apos;ll read your repo (just manifest files,
            never source code or secrets — <Link href="/security/upgrade-mode" style={{ color: ACCENT, textDecoration: "none", fontWeight: 600 }}>boundary spec</Link>) and propose an honest upgrade path.
          </p>
        </div>

        {connectError && (
          <Banner tone="err" icon={AlertCircle}>
            Connect failed: <code style={{ fontSize: 12 }}>{connectError}</code>
          </Banner>
        )}
        {justConnected && (
          <Banner tone="ok" icon={CheckCircle2}>
            Connected <b>{justConnected}</b>. Continue below.
          </Banner>
        )}

        {/* ── Block 1: Recap of the rawInput user typed in IdeaHero ─── */}
        <div style={card("18px 22px", true)}>
          <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: ACCENT, textTransform: "uppercase", margin: "0 0 6px" }}>
            Your v2 brief (so far)
          </p>
          <p style={{ fontSize: 13.5, color: "var(--fg)", lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap" }}>
            {rawInput}
          </p>
        </div>

        {/* ── Block 2: Connect the repo ─────────────────────────────── */}
        <div style={card("18px 22px")}>
          <p style={{ ...labelText }}>① Connect your repo</p>
          {connections === null ? (
            <p style={{ fontSize: 12, color: "var(--muted-fg)" }}>Loading connections…</p>
          ) : activeConn ? (
            <div style={{ padding: "12px 14px", border: "1px solid var(--border)", borderRadius: 10, background: "var(--bg)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <CheckCircle2 style={{ width: 16, height: 16, color: "#16a34a", flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13.5, fontWeight: 600, color: "var(--fg)", margin: 0 }}>
                    {activeConn.displayName}
                  </p>
                  <p style={{ fontSize: 11.5, color: "var(--muted-fg)", margin: "2px 0 0" }}>
                    Connected {new Date(activeConn.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={() => disconnect(activeConn.id)}
                  style={{
                    background: "none", border: "none", cursor: "pointer",
                    color: "var(--muted-fg)", fontSize: 11.5,
                    display: "inline-flex", alignItems: "center", gap: 4, padding: 0,
                  }}
                  title="Disconnect & purge credentials"
                >
                  <Trash2 style={{ width: 12, height: 12 }} />
                  Disconnect
                </button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                <Link
                  href={`/api/upgrade/github/install?ideaId=${encodeURIComponent(ideaId)}`}
                  // prefetch={false} — the install route redirects (307) to
                  // github.com which can't be fetched cross-origin; Next's
                  // RSC prefetch was throwing "TypeError: Failed to fetch"
                  // on hover. Disabling prefetch removes the noise.
                  prefetch={false}
                  style={{
                    padding: "12px 14px", borderRadius: 10,
                    border: "1.5px solid var(--border)", background: "var(--card)",
                    textDecoration: "none", color: "var(--fg)",
                    display: "flex", flexDirection: "column", gap: 6,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700 }}>
                    <GitBranch style={{ width: 14, height: 14, color: ACCENT }} />
                    Install GitHub App
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--muted-fg)", lineHeight: 1.5 }}>
                    Per-repo permission, no personal token. Best for private repos.
                  </span>
                </Link>

                <div
                  style={{
                    padding: "12px 14px", borderRadius: 10,
                    border: "1px dashed var(--border)", background: "var(--card)",
                    display: "flex", flexDirection: "column", gap: 6,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>
                    <Globe style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
                    Paste a public URL
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--muted-fg)", lineHeight: 1.5 }}>
                    For OSS / public repos. Rate-limited; no auth needed.
                  </span>
                </div>
              </div>

              <label style={{ ...subLabel }}>Public repo URL</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  value={publicRepoUrl}
                  onChange={(e) => setPublicRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  style={textInput}
                  disabled={savingPublicRepo}
                />
                <button
                  onClick={attachPublicRepo}
                  disabled={savingPublicRepo || !publicRepoUrl.trim()}
                  style={{
                    padding: "10px 16px", borderRadius: 8, border: "1px solid var(--border)",
                    background: savingPublicRepo ? "var(--muted)" : "var(--card)",
                    color: "var(--fg)", fontSize: 12.5, fontWeight: 600, cursor: savingPublicRepo ? "not-allowed" : "pointer",
                    display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap",
                  }}
                >
                  {savingPublicRepo ? <Loader2 style={{ width: 13, height: 13, animation: "spin 1s linear infinite" }} /> : null}
                  Attach
                </button>
              </div>
              {publicRepoErr && <p style={errorText}>{publicRepoErr}</p>}
            </>
          )}
        </div>

        {/* ── Detected stack preview (renders when a scan exists) ───── */}
        <DetectedStackCard
          ideaId={ideaId}
          hasConnection={!!activeConn || publicRepoUrl.trim().length > 0}
        />

        {/* ── Block 3: Live URL (optional) ──────────────────────────── */}
        <div style={card("18px 22px")}>
          <p style={{ ...labelText }}>② Live product URL <span style={optional}>optional</span></p>
          <p style={{ ...hintText, marginBottom: 10 }}>
            We&apos;ll probe the homepage (HEAD + first 64KB) to detect your live framework and read the page
            title. No login flows, no API calls — just what a visitor would see.
          </p>
          <input
            value={liveUrl}
            onChange={(e) => setLiveUrl(e.target.value)}
            placeholder="https://your-product.com"
            style={textInput}
          />
        </div>

        {/* ── Block 4: Why v2? (required) ───────────────────────────── */}
        <div style={card("18px 22px")}>
          <p style={{ ...labelText }}>③ Why v2? <span style={requiredBadge}>required</span></p>
          <p style={{ ...hintText, marginBottom: 10 }}>
            What&apos;s broken or missing, what does success look like, and what would you change about the
            current version? Be specific — the more concrete, the better the upgrade plan.
          </p>
          <textarea
            value={upgradeGoal}
            onChange={(e) => setUpgradeGoal(e.target.value.slice(0, UPGRADE_GOAL_MAX + 200))}
            placeholder="Example: We have ~2k MAUs on the free plan but only 1% convert. Team-tier billing + role-based collaboration would unlock 5-seat orgs. AI-block suggestions on the editor surface have been requested 30+ times. Auth is a creaky NextAuth-3 install — happy to rebuild that piece if it's holding back team mode."
            rows={6}
            style={{ ...textareaInput, minHeight: 156 }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--muted-fg)", marginTop: 6 }}>
            <span>
              {goalLen === 0
                ? `Need ${UPGRADE_GOAL_MIN}+ characters to continue.`
                : goalLen < UPGRADE_GOAL_MIN
                  ? `${UPGRADE_GOAL_MIN - goalLen} more characters required.`
                  : "Looks good."}
            </span>
            <span style={{ color: goalLen > UPGRADE_GOAL_MAX ? "#ef4444" : goalReady ? ACCENT : "var(--muted-fg)", fontWeight: goalReady ? 600 : 400 }}>
              {goalLen} / {UPGRADE_GOAL_MAX}
            </span>
          </div>
        </div>

        {/* ── Block 5: Optional context (collapsible) ──────────────── */}
        <div style={card("0", false)}>
          <button
            onClick={() => setShowOptional((v) => !v)}
            style={{
              width: "100%", padding: "14px 22px", textAlign: "left",
              background: "none", border: "none", cursor: "pointer",
              display: "flex", alignItems: "center", gap: 8,
              fontSize: 13, fontWeight: 600, color: "var(--fg)", fontFamily: "inherit",
            }}
          >
            {showOptional ? <ChevronDown style={{ width: 14, height: 14 }} /> : <ChevronRight style={{ width: 14, height: 14 }} />}
            More context <span style={{ ...optional, marginLeft: 4 }}>optional</span>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 11.5, color: "var(--muted-fg)", fontWeight: 400 }}>
              Goal dimensions · must-keep · must-change · budget · timeline
            </span>
          </button>

          {showOptional && (
            <div style={{ padding: "0 22px 18px", display: "flex", flexDirection: "column", gap: 16, borderTop: "1px solid var(--border)" }}>
              {/* Goal dimensions */}
              <div style={{ paddingTop: 14 }}>
                <p style={subLabel}>What dimensions matter for v2?</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {GOAL_DIMENSIONS.map((d) => {
                    const active = goalDims.includes(d.key)
                    return (
                      <button
                        key={d.key}
                        onClick={() => toggleDim(d.key)}
                        title={d.hint}
                        style={{
                          padding: "5px 11px", borderRadius: 99,
                          border: `1px solid ${active ? ACCENT : "var(--border)"}`,
                          background: active ? `${ACCENT}15` : "transparent",
                          color: active ? ACCENT : "var(--muted-fg)",
                          fontSize: 11.5, fontWeight: 600, cursor: "pointer",
                          fontFamily: "inherit",
                        }}
                      >
                        {d.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <p style={subLabel}>What must we keep?</p>
                <textarea
                  value={mustKeep}
                  onChange={(e) => setMustKeep(e.target.value.slice(0, 2000))}
                  placeholder="e.g. The current editor UX, single-tenant deployment option, existing customer URLs"
                  rows={2}
                  style={{ ...textareaInput, minHeight: 64 }}
                />
              </div>

              <div>
                <p style={subLabel}>What must we change / remove?</p>
                <textarea
                  value={mustChange}
                  onChange={(e) => setMustChange(e.target.value.slice(0, 2000))}
                  placeholder="e.g. Replace NextAuth with a session-cookie-based auth; drop the free-only tier"
                  rows={2}
                  style={{ ...textareaInput, minHeight: 64 }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div>
                  <p style={subLabel}>Budget for v2</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {BUDGET_OPTIONS.map((o) => {
                      const active = budget === o.value
                      return (
                        <button
                          key={o.value}
                          onClick={() => setBudget(active ? undefined : o.value)}
                          style={chipBtn(active)}
                        >
                          {o.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div>
                  <p style={subLabel}>Timeline</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {TIMELINE_OPTIONS.map((o) => {
                      const active = timeline === o.value
                      return (
                        <button
                          key={o.value}
                          onClick={() => setTimeline(active ? undefined : o.value)}
                          style={chipBtn(active)}
                        >
                          {o.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Submit ─────────────────────────────────────────────── */}
        {submitErr && <Banner tone="err" icon={AlertCircle}>{submitErr}</Banner>}

        <div style={{ marginTop: 22, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <p style={{ fontSize: 11.5, color: "var(--muted-fg)", margin: 0, maxWidth: 480, lineHeight: 1.55 }}>
            <Sparkles style={{ width: 12, height: 12, color: ACCENT, marginRight: 4, verticalAlign: -1 }} />
            Saving takes you to the validation report, where you can trigger the 5-section upgrade analysis (~5 min).
          </p>
          <button className="btn-std"
            onClick={saveAndContinue}
            disabled={!goalReady || submitting}
            style={{
              padding: "11px 22px", fontSize: 13, fontWeight: 700,
              display: "inline-flex", alignItems: "center", gap: 8,
              whiteSpace: "nowrap" }}
          >
            {submitting ? (
              <>
                <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
                Saving…
              </>
            ) : (
              <>
                Save and continue
                <ArrowRight style={{ width: 14, height: 14 }} />
              </>
            )}
          </button>
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

// ─── Style helpers ────────────────────────────────────────────────────

function card(padding: string, accent = false): React.CSSProperties {
  return {
    padding,
    borderRadius: 14,
    background: "var(--card)",
    border: accent ? `1.5px solid ${ACCENT}30` : "1px solid var(--border)",
    marginBottom: 14,
  }
}

const labelText: React.CSSProperties = {
  fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: "0 0 6px",
  display: "flex", alignItems: "center", gap: 8,
}
const subLabel: React.CSSProperties = {
  fontSize: 11.5, fontWeight: 600, color: "var(--muted-fg)", margin: "0 0 6px",
  letterSpacing: "0.04em", textTransform: "uppercase",
}
const hintText: React.CSSProperties = {
  fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.55, margin: 0,
}
const optional: React.CSSProperties = {
  fontSize: 10.5, fontWeight: 500, color: "var(--muted-fg)",
  letterSpacing: "0.06em", textTransform: "uppercase",
  padding: "1px 6px", borderRadius: 99, border: "1px solid var(--border)",
}
const requiredBadge: React.CSSProperties = {
  fontSize: 10.5, fontWeight: 700, color: ACCENT,
  letterSpacing: "0.06em", textTransform: "uppercase",
  padding: "1px 6px", borderRadius: 99, background: `${ACCENT}15`,
}
const textInput: React.CSSProperties = {
  flex: 1, padding: "10px 12px", borderRadius: 8,
  background: "var(--bg)", border: "1px solid var(--border)",
  color: "var(--fg)", fontSize: 13.5, fontFamily: "ui-monospace, SFMono-Regular, monospace",
  outline: "none", width: "100%", boxSizing: "border-box",
}
const textareaInput: React.CSSProperties = {
  width: "100%", padding: "12px 14px", borderRadius: 10,
  background: "var(--bg)", border: "1px solid var(--border)",
  color: "var(--fg)", fontSize: 13.5, fontFamily: "inherit",
  lineHeight: 1.55, resize: "vertical", outline: "none", boxSizing: "border-box",
}
const errorText: React.CSSProperties = {
  fontSize: 12, color: "#ef4444", margin: "6px 0 0",
}

function chipBtn(active: boolean): React.CSSProperties {
  return {
    padding: "8px 12px", borderRadius: 8,
    border: `1px solid ${active ? ACCENT : "var(--border)"}`,
    background: active ? `${ACCENT}15` : "transparent",
    color: active ? ACCENT : "var(--fg)",
    fontSize: 12.5, fontWeight: active ? 600 : 500,
    cursor: "pointer", fontFamily: "inherit", textAlign: "left",
  }
}

function Banner({
  tone, icon: Icon, children,
}: {
  tone: "err" | "ok"
  icon: React.ComponentType<{ style?: React.CSSProperties }>
  children: React.ReactNode
}) {
  const color = tone === "err" ? "#ef4444" : "#16a34a"
  return (
    <div
      style={{
        padding: "10px 14px", borderRadius: 10, marginBottom: 14,
        background: `${color}10`, border: `1px solid ${color}40`,
        fontSize: 12.5, color: "var(--fg)",
        display: "flex", alignItems: "center", gap: 10,
      }}
      role="status"
    >
      <Icon style={{ width: 14, height: 14, color, flexShrink: 0 }} />
      <span>{children}</span>
    </div>
  )
}
