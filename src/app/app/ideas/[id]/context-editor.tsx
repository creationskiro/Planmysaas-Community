"use client"

/**
 * ContextEditor — minimal modal to edit an idea's intake context after first run.
 * ───────────────────────────────────────────────────────────────────────────
 * Renders via createPortal to document.body so it sits OUTSIDE the
 * IdeaCardMenu tree. Without the portal, the modal mounts inside the menu's
 * ref subtree — closing it triggers a removeChild race between React and
 * the menu's outside-click handler, producing the `Failed to execute
 * 'removeChild' on 'Node'` runtime error seen 2026-05-28.
 * Built for the common founder pain: they validated WITHOUT a GitHub repo
 * (or with a vague upgrade goal), results were weak, and now they want to
 * add the missing context + re-run affected sections instead of creating a
 * fresh idea from scratch (which would waste credits + lose the existing
 * report).
 *
 * Editable inputs (2026-08-29 "edit everything"):
 *   Greenfield (kind "new"): idea description, target user (model/role/
 *     industry), geography, founder advantage, budget, timeline, competitor.
 *   Upgrade (kind "upgrade"): GitHub repo, upgrade goal, geography, founder
 *     advantage.
 *
 * After save:
 *   - PATCH /api/ideas/[id] diffs the fields, flags the affected ALREADY-
 *     COMPLETE sections `stale`, and returns { affectedSections, staleSections }
 *   - Toast points the founder at the report's "Re-run updated sections" banner
 *   - Modal closes + parent re-renders (router.refresh)
 *
 * The founder then re-runs only the affected sections IN PLACE (cheap — per
 * section, not a full re-validate). See run-v2 { reRunSections } + the report
 * banners. Reachable from the ideas-list card menu AND the report top bar.
 */

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { X, Save, Loader2, GitBranch, Globe2, Target, Sparkles, Lightbulb, Users, Wallet, Clock, Swords, RefreshCcw, ArrowRight } from "lucide-react"
import { toast } from "@/lib/toast"
import { getPortalRoot } from "@/lib/portal-root"

const ACCENT = "#FF7A00"

export interface ContextEditorInitial {
  // Greenfield idea text (top-level Idea.rawInput).
  rawInput: string
  upgradeGoal: string
  scanContextRepo: string
  geography: string
  founderAdvantage: string
  // Greenfield intake — "edit everything" (2026-08-29).
  targetUserType: string
  targetUserRole: string
  targetUserIndustry: string
  budget: string
  timeline: string
  competitorWatch: string
}

interface ContextEditorProps {
  ideaId: string
  kind: "new" | "upgrade"
  initial: ContextEditorInitial
  onClose: () => void
}

export function ContextEditor({ ideaId, kind, initial, onClose }: ContextEditorProps) {
  const router = useRouter()
  const [rawInput, setRawInput] = useState(initial.rawInput)
  const [upgradeGoal, setUpgradeGoal] = useState(initial.upgradeGoal)
  const [scanRepo, setScanRepo] = useState(initial.scanContextRepo)
  const [geography, setGeography] = useState(initial.geography)
  const [founderAdvantage, setFounderAdvantage] = useState(initial.founderAdvantage)
  const [targetType, setTargetType] = useState(initial.targetUserType)
  const [targetRole, setTargetRole] = useState(initial.targetUserRole)
  const [targetIndustry, setTargetIndustry] = useState(initial.targetUserIndustry)
  const [budget, setBudget] = useState(initial.budget)
  const [timeline, setTimeline] = useState(initial.timeline)
  const [competitorWatch, setCompetitorWatch] = useState(initial.competitorWatch)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)
  // After a save that flags sections stale, the modal switches to a choice:
  // re-run just the affected blocks (cheap) vs re-validate the whole idea.
  // Customer feedback: the cheap option was buried in the report, so
  // offer it right here where they just edited.
  const [choice, setChoice] = useState<string[] | null>(null)
  const [acting, setActing] = useState<null | "rerun" | "revalidate">(null)
  const cardRef = useRef<HTMLDivElement>(null)

  // Mount guard — createPortal needs document.body which doesn't exist on
  // the server side render. Defer the portal call until after first mount.
  useEffect(() => {
    setMounted(true)
  }, [])

  // Esc to close + click-outside.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, saving])

  // Detect changes — drives Save button enabled state.
  const hasChanges =
    rawInput !== initial.rawInput
    || upgradeGoal !== initial.upgradeGoal
    || scanRepo !== initial.scanContextRepo
    || geography !== initial.geography
    || founderAdvantage !== initial.founderAdvantage
    || targetType !== initial.targetUserType
    || targetRole !== initial.targetUserRole
    || targetIndustry !== initial.targetUserIndustry
    || budget !== initial.budget
    || timeline !== initial.timeline
    || competitorWatch !== initial.competitorWatch

  async function handleSave() {
    setSaving(true)
    setErr(null)
    try {
      // Only send fields the user changed — server diffs again but this
      // keeps the payload minimal + the audit log clean.
      const patch: Record<string, unknown> = {}
      if (rawInput !== initial.rawInput) patch.rawInput = rawInput
      if (upgradeGoal !== initial.upgradeGoal) patch.upgradeGoal = upgradeGoal
      if (scanRepo !== initial.scanContextRepo) patch.scanContext = { repo: scanRepo }
      if (geography !== initial.geography) patch.geography = geography
      if (founderAdvantage !== initial.founderAdvantage) patch.founderAdvantage = founderAdvantage
      if (
        targetType !== initial.targetUserType
        || targetRole !== initial.targetUserRole
        || targetIndustry !== initial.targetUserIndustry
      ) {
        patch.targetUser = { type: targetType, role: targetRole, industry: targetIndustry }
      }
      if (budget !== initial.budget) patch.budget = budget
      if (timeline !== initial.timeline) patch.timeline = timeline
      if (competitorWatch !== initial.competitorWatch) patch.competitorWatch = competitorWatch

      const res = await fetch(`/api/ideas/${ideaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      })
      const body = await res.json().catch(() => ({} as Record<string, unknown>))
      if (!res.ok) {
        const msg = typeof body.error === "string" ? body.error : `Save failed (HTTP ${res.status})`
        setErr(msg)
        setSaving(false)
        return
      }

      // `staleSections` = the affected sections that already completed and were
      // flagged for re-run. That's what the report's re-run banner acts on.
      const stale = Array.isArray(body.staleSections) ? body.staleSections as string[] : []
      const affected = Array.isArray(body.affectedSections) ? body.affectedSections as string[] : []
      if (stale.length > 0) {
        // Don't close — offer the re-run-vs-re-validate choice right here.
        setChoice(stale)
        setSaving(false)
        return
      } else if (affected.length > 0) {
        toast({
          kind: "success",
          title: "Context updated",
          message: "Saved. The affected sections will use the new details the next time they run.",
        })
      } else {
        toast({
          kind: "success",
          title: "Context updated",
          message: "Saved.",
        })
      }
      onClose()
      router.refresh()
    } catch (e) {
      setErr((e as Error)?.message ?? "Network error")
      setSaving(false)
    }
  }

  // Cheap path — re-run only the sections the edit affected, in place.
  async function handleReRun() {
    if (!choice || acting) return
    setActing("rerun")
    setErr(null)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/run-v2`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reRunSections: choice }),
      })
      if (!res.ok) {
        const b = await res.json().catch(() => ({} as Record<string, unknown>))
        setErr(typeof b.error === "string" ? b.error : `Re-run failed (HTTP ${res.status})`)
        setActing(null)
        return
      }
      onClose()
      router.push(`/app/ideas/${ideaId}`)
      router.refresh()
    } catch (e) {
      setErr((e as Error)?.message ?? "Network error")
      setActing(null)
    }
  }

  // Full path — regenerate the WHOLE report in place with the edited inputs
  // and snapshot it as a new "Re-validated" report version. Prior versions
  // stay browsable via the version switcher (no Idea clone, nothing to merge).
  async function handleReValidate() {
    if (acting) return
    setActing("revalidate")
    setErr(null)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/run-v2`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revalidate: true }),
      })
      const b = await res.json().catch(() => ({} as Record<string, unknown>))
      if (!res.ok) {
        setErr(typeof b.error === "string" ? b.error : `Re-validation failed (HTTP ${res.status})`)
        setActing(null)
        return
      }
      onClose()
      router.push(`/app/ideas/${ideaId}`)
      router.refresh()
    } catch (e) {
      setErr((e as Error)?.message ?? "Network error")
      setActing(null)
    }
  }

  if (!mounted || typeof document === "undefined") return null

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ctx-editor-title"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "rgba(0,0,0,0.55)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        ref={cardRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 520,
          maxHeight: "calc(100vh - 32px)",
          overflowY: "auto",
          background: "var(--card)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          boxShadow: "0 24px 48px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,122,0,0.08)",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "18px 22px 14px",
            borderBottom: "1px solid var(--border)",
            position: "relative",
            display: "flex",
            alignItems: "center",
            gap: 12,
            background: `linear-gradient(135deg, rgba(255,122,0,0.08), rgba(255,154,53,0.03))`,
          }}
        >
          <span
            style={{
              width: 36, height: 36, borderRadius: 10,
              background: `${ACCENT}1A`,
              border: `1px solid ${ACCENT}40`,
              color: ACCENT,
              display: "inline-flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Sparkles size={16} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2
              id="ctx-editor-title"
              style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", margin: 0, lineHeight: 1.3 }}
            >
              {choice ? "How do you want to refresh?" : "Edit idea context"}
            </h2>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0" }}>
              {choice
                ? "Your edits are saved. Pick the cheap targeted re-run, or a full re-validate."
                : "Update what you know about this idea. Affected sections can be re-run from the report."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            style={{
              background: "transparent",
              border: "none",
              cursor: saving ? "not-allowed" : "pointer",
              color: "var(--muted-fg)",
              padding: 4,
              borderRadius: 6,
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Post-save choice — cheap targeted re-run vs full re-validate. */}
        {choice && (
          <div style={{ padding: "16px 22px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
            <p style={{ fontSize: 13, color: "var(--fg)", margin: 0, lineHeight: 1.5 }}>
              <strong>{choice.length} block{choice.length !== 1 ? "s" : ""}</strong> {choice.length !== 1 ? "are" : "is"} now out of date from your edit.
            </p>

            {/* Cheap option — recommended */}
            <button
              type="button"
              onClick={handleReRun}
              disabled={!!acting}
              style={{
                display: "flex", alignItems: "center", gap: 12, textAlign: "left",
                padding: "13px 15px", borderRadius: 11, cursor: acting ? "default" : "pointer",
                background: `${ACCENT}0D`, border: `1.5px solid ${ACCENT}`, opacity: acting && acting !== "rerun" ? 0.5 : 1,
              }}
            >
              <span style={{ width: 34, height: 34, borderRadius: 9, background: `${ACCENT}1A`, color: ACCENT, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {acting === "rerun" ? <Loader2 size={16} className="iv-ctx-spin" /> : <RefreshCcw size={16} />}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: "var(--fg)" }}>
                  Re-run {choice.length} affected block{choice.length !== 1 ? "s" : ""} · cheaper
                </span>
                <span style={{ display: "block", fontSize: 11.5, color: "var(--muted-fg)", marginTop: 2, lineHeight: 1.4 }}>
                  Only these regenerate, in place. Uses far fewer AI tokens. Recommended.
                </span>
              </span>
              <ArrowRight size={16} color="var(--muted-fg)" style={{ flexShrink: 0 }} />
            </button>

            {/* Full option */}
            <button
              type="button"
              onClick={handleReValidate}
              disabled={!!acting}
              style={{
                display: "flex", alignItems: "center", gap: 12, textAlign: "left",
                padding: "13px 15px", borderRadius: 11, cursor: acting ? "default" : "pointer",
                background: "var(--bg)", border: "1px solid var(--border)", opacity: acting && acting !== "revalidate" ? 0.5 : 1,
              }}
            >
              <span style={{ width: 34, height: 34, borderRadius: 9, background: "var(--muted)", color: "var(--muted-fg)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {acting === "revalidate" ? <Loader2 size={16} className="iv-ctx-spin" /> : <Sparkles size={16} />}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: "var(--fg)" }}>
                  Re-validate the whole idea
                </span>
                <span style={{ display: "block", fontSize: 11.5, color: "var(--muted-fg)", marginTop: 2, lineHeight: 1.4 }}>
                  A brand-new version, everything re-run. Costs more; original stays saved.
                </span>
              </span>
              <ArrowRight size={16} color="var(--muted-fg)" style={{ flexShrink: 0 }} />
            </button>

            {err && (
              <div role="alert" style={{ padding: "8px 10px", borderRadius: 8, background: "rgba(224,122,122,0.08)", border: "1px solid rgba(224,122,122,0.30)", color: "#e07a7a", fontSize: 12 }}>
                {err}
              </div>
            )}
          </div>
        )}

        {/* Body — form fields */}
        <div style={{ padding: "16px 22px 18px", display: choice ? "none" : "flex", flexDirection: "column", gap: 14 }}>
          {kind === "new" && (
            <Field
              icon={Lightbulb}
              label="Idea description"
              hint={`The core idea. Editing this marks the whole report out of date. ${rawInput.length} chars.`}
            >
              <textarea
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder="An AI bookkeeping assistant for freelance accountants that auto-drafts tax filings from bank statements…"
                rows={4}
                style={{ ...inputStyle(), resize: "vertical", minHeight: 88, fontFamily: "inherit" }}
              />
            </Field>
          )}

          {kind === "upgrade" && (
            <Field
              icon={GitBranch}
              label="GitHub repo"
              hint='owner/repo — drives the upgrade scanner. Skip if private or none.'
            >
              <input
                value={scanRepo}
                onChange={(e) => setScanRepo(e.target.value)}
                placeholder="owner/repo"
                spellCheck={false}
                style={inputStyle()}
              />
            </Field>
          )}

          {kind === "upgrade" && (
            <Field
              icon={Target}
              label="Upgrade goal"
              hint={`What v2/v3 should do. Min 40 chars — current: ${upgradeGoal.length}.`}
            >
              <textarea
                value={upgradeGoal}
                onChange={(e) => setUpgradeGoal(e.target.value)}
                placeholder="Rebuild as multi-tenant SaaS, add team billing + AI block suggestions, replace the free-only flow that's hurting retention."
                rows={4}
                style={{ ...inputStyle(), resize: "vertical", minHeight: 88, fontFamily: "inherit" }}
              />
            </Field>
          )}

          <Field
            icon={Globe2}
            label="Geography"
            hint="Primary market — drives legal + TAM/SAM/SOM sections."
          >
            <select
              value={geography}
              onChange={(e) => setGeography(e.target.value)}
              style={inputStyle()}
            >
              <option value="">— Pick one —</option>
              <option value="global">Global</option>
              <option value="us">United States</option>
              <option value="eu">Europe</option>
              <option value="uk">United Kingdom</option>
              <option value="india">India</option>
              <option value="sea">Southeast Asia</option>
              <option value="latam">Latin America</option>
              <option value="africa">Africa</option>
            </select>
          </Field>

          <Field
            icon={Sparkles}
            label="Founder advantage"
            hint="Why YOU are the right person to build this. Drives founder-market-fit + verdict."
          >
            <textarea
              value={founderAdvantage}
              onChange={(e) => setFounderAdvantage(e.target.value)}
              placeholder="10 years in fintech, built and exited a payment infra startup, currently consult for 3 Series A SaaS founders."
              rows={3}
              style={{ ...inputStyle(), resize: "vertical", minHeight: 72, fontFamily: "inherit" }}
            />
          </Field>

          {kind === "new" && (
            <Field
              icon={Users}
              label="Target user"
              hint="Who this is for — drives personas, market sizing, demand + GTM sections."
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <select value={targetType} onChange={(e) => setTargetType(e.target.value)} style={inputStyle()}>
                  <option value="">— Business model —</option>
                  <option value="B2B">B2B — sell to businesses</option>
                  <option value="B2C">B2C — sell to consumers</option>
                  <option value="B2B2C">B2B2C — via a business to its users</option>
                </select>
                <input
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="Role — e.g. CTO, freelance writer, small-clinic owner"
                  spellCheck={false}
                  style={inputStyle()}
                />
                <input
                  value={targetIndustry}
                  onChange={(e) => setTargetIndustry(e.target.value)}
                  placeholder="Industry — e.g. fintech, education, healthcare"
                  spellCheck={false}
                  style={inputStyle()}
                />
              </div>
            </Field>
          )}

          {kind === "new" && (
            <Field
              icon={Wallet}
              label="Budget"
              hint="Money you can put in — drives unit economics + business model."
            >
              <select value={budget} onChange={(e) => setBudget(e.target.value)} style={inputStyle()}>
                <option value="">— Pick one —</option>
                <option value="<5k">Under $5k</option>
                <option value="5-25k">$5k – $25k</option>
                <option value="25-100k">$25k – $100k</option>
                <option value="100k+">$100k+</option>
              </select>
            </Field>
          )}

          {kind === "new" && (
            <Field
              icon={Clock}
              label="Timeline"
              hint="When you want to launch — drives the experiment plan + timing."
            >
              <select value={timeline} onChange={(e) => setTimeline(e.target.value)} style={inputStyle()}>
                <option value="">— Pick one —</option>
                <option value="this-month">This month</option>
                <option value="3mo">~3 months</option>
                <option value="6mo">~6 months</option>
                <option value="flexible">Flexible</option>
              </select>
            </Field>
          )}

          {kind === "new" && (
            <Field
              icon={Swords}
              label="Competitor to watch"
              hint="The one rival you're most worried about — drives competitive analysis. Leave blank if none."
            >
              <input
                value={competitorWatch}
                onChange={(e) => setCompetitorWatch(e.target.value)}
                placeholder="e.g. ClearTax, or “none”"
                spellCheck={false}
                style={inputStyle()}
              />
            </Field>
          )}

          {err && (
            <div
              role="alert"
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(224,122,122,0.08)",
                border: "1px solid rgba(224,122,122,0.30)",
                color: "#e07a7a",
                fontSize: 12,
              }}
            >
              {err}
            </div>
          )}
        </div>

        {/* Footer — decide later (choice mode): close + let the report's
            prompt carry the same two options. */}
        {choice && (
          <div style={{ padding: "12px 22px 18px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => { onClose(); router.refresh() }}
              disabled={!!acting}
              style={{
                padding: "9px 16px", borderRadius: 9, background: "transparent",
                border: "1px solid var(--border)", color: "var(--muted-fg)",
                fontSize: 13, fontWeight: 600, cursor: acting ? "not-allowed" : "pointer",
              }}
            >
              Decide later
            </button>
          </div>
        )}

        {/* Footer — Cancel + Save */}
        <div
          style={{
            padding: "12px 22px 18px",
            borderTop: "1px solid var(--border)",
            display: choice ? "none" : "flex",
            justifyContent: "flex-end",
            gap: 10,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            style={{
              padding: "9px 16px",
              borderRadius: 9,
              background: "transparent",
              border: "1px solid var(--border)",
              color: "var(--muted-fg)",
              fontSize: 13,
              fontWeight: 600,
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !hasChanges}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "9px 18px",
              borderRadius: 9,
              background: !hasChanges
                ? "var(--muted)"
                : `linear-gradient(135deg, ${ACCENT}, #e86e00)`,
              color: !hasChanges ? "var(--muted-fg)" : "#fff",
              border: "none",
              fontSize: 13,
              fontWeight: 700,
              cursor: saving || !hasChanges ? "not-allowed" : "pointer",
              boxShadow: hasChanges && !saving ? `0 4px 12px -2px ${ACCENT}55` : "none",
            }}
          >
            {saving ? (
              <>
                <Loader2 size={13} className="iv-ctx-spin" />
                Saving…
              </>
            ) : (
              <>
                <Save size={13} />
                Save changes
              </>
            )}
          </button>
        </div>

        <style>{`
          @keyframes iv-ctx-spin { to { transform: rotate(360deg); } }
          .iv-ctx-spin { animation: iv-ctx-spin 1s linear infinite; }
        `}</style>
      </div>
    </div>
  )

  // Portal to body so the modal sits outside the IdeaCardMenu tree —
  // prevents the removeChild race that fires when both the menu's
  // outside-click handler and React try to unmount the same subtree.
  return createPortal(modal, getPortalRoot() ?? document.body)
}

// ── Sub-components ─────────────────────────────────────────────────────

function Field({
  icon: Icon,
  label,
  hint,
  children,
}: {
  icon: typeof X
  label: string
  hint: string
  children: React.ReactNode
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--fg)" }}>
        <Icon size={12} color={ACCENT} />
        {label}
      </span>
      {children}
      <span style={{ fontSize: 11, color: "var(--muted-fg)", lineHeight: 1.4 }}>{hint}</span>
    </label>
  )
}

function inputStyle(): React.CSSProperties {
  return {
    width: "100%",
    padding: "9px 12px",
    borderRadius: 8,
    background: "var(--bg)",
    border: "1px solid var(--border)",
    color: "var(--fg)",
    fontSize: 13,
    fontFamily: "inherit",
    outline: "none",
    transition: "border-color 0.15s ease",
  }
}
