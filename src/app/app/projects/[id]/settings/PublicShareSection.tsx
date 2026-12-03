"use client"

/**
 * PublicShareSection
 *
 * Settings panel for the marketing-shareable surface (different from the
 * existing /api/share JSON export). Lets the founder:
 *   - Compute Plan Completeness and toggle public on/off; shows Idea Strength
 *     and the public tier the two earn together (src/lib/bcs/tier.ts)
 *   - Set privacy controls (codename, hide founder, per-stage hide, no-index)
 *   - Enable investor mode + fill in pitch/ask/traction
 *   - Copy public URL + see live OG preview
 *
 * Default-deny: every privacy-sensitive toggle defaults to the safer state.
 */

import { useEffect, useState } from "react"
import {
  Globe, Loader2, Copy, Check, ExternalLink, Eye, EyeOff,
  ShieldCheck, Briefcase, Sparkles, Award, FileText, Hash, Star,
} from "lucide-react"
import { TIER_RULES, type PublicTier } from "@/lib/bcs/tier"
import { alertDialog } from "@/components/shared/confirm-dialog"

const ACCENT = "#FF7A00"
const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  text: "var(--fg)", sub: "var(--muted-fg)",
}

interface PublishState {
  isPublic: boolean
  publicSlug: string | null
  publishedAt: string | null
  shareMode: "full" | "score-only"
  optInToFeatured: boolean
  featuredAt: string | null
  firstPremiumAt: string | null
  bcsScore: number | null
  bcsBreakdown: Record<string, number> | null
  bcsStrengths: string[]
  bcsGaps: string[]
  bcsComputedAt: string | null
  ideaStrengthScore: number | null
  tier: PublicTier
  publicCodename: string | null
  hideFounderName: boolean
  hiddenStages: string[]
  allowGoogleIndex: boolean
  investorModeOn: boolean
  investorAskAmount: string | null
  investorUseOfFunds: string | null
  investorTraction: string | null
  founderBio: string | null
  showAsk: boolean
  showTeam: boolean
  showTraction: boolean
}

const STAGE_OPTIONS: Array<{ key: string; label: string; sensitive: boolean }> = [
  { key: "idea",           label: "Idea + audience + business model", sensitive: false },
  { key: "analysis",       label: "Market analysis (PMF, TAM/SAM/SOM)", sensitive: false },
  { key: "architecture",   label: "Architecture",                       sensitive: true  },
  { key: "features",       label: "Feature specs",                       sensitive: true  },
  { key: "phases",         label: "Roadmap phases",                      sensitive: false },
  { key: "build-playbook", label: "Build playbook (Stage 8)",            sensitive: true  },
]

function bandFromScore(s: number | null) {
  if (s === null) return null
  if (s >= 90) return { band: "gold",   color: "#D4AF37", label: "Complete Plan" }
  if (s >= 70) return { band: "green",  color: "#22C55E", label: "Strong Plan"     }
  if (s >= 40) return { band: "yellow", color: "#EAB308", label: "Solid Foundation"}
  return         { band: "red",    color: "#EF4444", label: "Early Stage"     }
}

export default function PublicShareSection({ projectId }: { projectId: string }) {
  const [state, setState] = useState<PublishState | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [origin, setOrigin] = useState("")
  const [confirmingPublic, setConfirmingPublic] = useState(false)
  const [confirmingIndex, setConfirmingIndex] = useState(false)

  useEffect(() => {
    setOrigin(typeof window !== "undefined" ? window.location.origin : "")
    fetch(`/api/projects/${projectId}/publish`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data) setState(normalize(data))
      })
      .finally(() => setLoading(false))
  }, [projectId])

  function normalize(d: any): PublishState {
    return {
      isPublic:           !!d.isPublic,
      publicSlug:         d.publicSlug ?? null,
      publishedAt:        d.publishedAt ?? null,
      shareMode:          d.shareMode === "score-only" ? "score-only" : "full",
      optInToFeatured:    !!d.optInToFeatured,
      featuredAt:         d.featuredAt ?? null,
      firstPremiumAt:     d.firstPremiumAt ?? null,
      bcsScore:           typeof d.bcsScore === "number" ? d.bcsScore : null,
      bcsBreakdown:       d.bcsBreakdown ?? null,
      bcsStrengths:       Array.isArray(d.bcsStrengths) ? d.bcsStrengths : [],
      bcsGaps:            Array.isArray(d.bcsGaps) ? d.bcsGaps : [],
      bcsComputedAt:      d.bcsComputedAt ?? null,
      ideaStrengthScore:  typeof d.ideaStrengthScore === "number" ? d.ideaStrengthScore : null,
      tier:               d.tier === "premium" || d.tier === "featured" ? d.tier : null,
      publicCodename:     d.publicCodename ?? null,
      hideFounderName:    d.hideFounderName !== false,
      hiddenStages:       Array.isArray(d.hiddenStages) ? d.hiddenStages : [],
      allowGoogleIndex:   !!d.allowGoogleIndex,
      investorModeOn:     !!d.investorModeOn,
      investorAskAmount:  d.investorAskAmount ?? null,
      investorUseOfFunds: d.investorUseOfFunds ?? null,
      investorTraction:   d.investorTraction ?? null,
      founderBio:         d.founderBio ?? null,
      showAsk:            !!d.showAsk,
      showTeam:           !!d.showTeam,
      showTraction:       !!d.showTraction,
    }
  }

  async function update(patch: Partial<PublishState>) {
    if (!state) return
    setSaving(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error ?? "Failed to save")
      setState(normalize(data))
    } catch (err) {
      // eslint-disable-next-line no-alert
      await alertDialog({ title: "Could not save sharing settings", description: err instanceof Error ? err.message : "Your previous settings are unchanged. Try again in a moment.", tone: "danger" })
    } finally {
      setSaving(false)
    }
  }

  const publicUrl = state?.publicSlug ? `${origin}/plan/${state.publicSlug}` : ""

  if (loading || !state) {
    return (
      <Sec icon={Globe} title="Public share — Plan Completeness" description="Get a public, shareable URL with a single 0-100 score." color={ACCENT}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.sub }}>
          <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> Loading…
        </div>
      </Sec>
    )
  }

  const band = bandFromScore(state.bcsScore)
  // Premium and Featured need Idea Strength too — the server decides the tier.
  const isPremium = state.tier === "premium"

  return (
    <Sec
      icon={Globe}
      title="Public share — Plan Completeness"
      description="One scored, shareable URL. Default private — toggle on to publish."
      color={ACCENT}
    >
      {/* Score card (visible always when computed) */}
      {state.bcsScore !== null && band && (
        <div style={{
          padding: "16px 18px", borderRadius: 12,
          background: `${band.color}0E`,
          border: `1px solid ${band.color}40`,
          marginBottom: 18,
          display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap",
        }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 10, fontWeight: 800, color: band.color, letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Plan Completeness
            </span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
              <span style={{ fontSize: 36, fontWeight: 800, color: band.color, lineHeight: 1 }}>{state.bcsScore}</span>
              <span style={{ fontSize: 16, fontWeight: 700, color: C.sub }}>/100</span>
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              fontSize: 12, fontWeight: 800, color: band.color,
              padding: "3px 10px", borderRadius: 999,
              background: `${band.color}1A`, display: "inline-block",
              letterSpacing: "0.04em",
            }}>
              {band.label}
            </div>
            <div style={{ fontSize: 11, color: C.sub, marginTop: 8 }}>
              <strong style={{ color: C.text }}>Idea Strength:</strong>{" "}
              {state.ideaStrengthScore !== null
                ? `${state.ideaStrengthScore}/100`
                : "not scored yet — run Research and Analysis"}
            </div>
            {state.bcsStrengths.length > 0 && (
              <div style={{ fontSize: 11, color: C.sub, marginTop: 8 }}>
                <strong style={{ color: C.text }}>Strengths:</strong> {state.bcsStrengths.join(", ")}
              </div>
            )}
            {state.bcsGaps.length > 0 && (
              <div style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>
                <strong style={{ color: C.text }}>Gaps:</strong> {state.bcsGaps.join(", ")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Publish toggle */}
      <div style={{
        padding: "14px 16px", borderRadius: 10,
        border: `1px solid ${state.isPublic ? `${ACCENT}55` : C.border}`,
        background: state.isPublic ? `${ACCENT}06` : C.bg,
        marginBottom: 14,
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 3 }}>
              {state.isPublic ? "Published" : "Publish to public page"}
            </div>
            <div style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>
              {state.isPublic
                ? "Your plan has a public URL with the score above. Anyone with the link can view (privacy controls below)."
                : "Toggling on generates a public URL like /plan/abc123 with your Build Confidence Score. We recompute the score before publishing."}
            </div>
          </div>
          <button
            onClick={() => {
              if (!state.isPublic && !confirmingPublic) { setConfirmingPublic(true); return }
              update({ isPublic: !state.isPublic })
              setConfirmingPublic(false)
            }}
            disabled={saving}
            style={{
              padding: "8px 16px", borderRadius: 8,
              background: state.isPublic ? "#EF4444" : confirmingPublic ? "#16A34A" : ACCENT,
              color: "#fff", border: "none", fontSize: 12, fontWeight: 700,
              cursor: saving ? "wait" : "pointer", opacity: saving ? 0.6 : 1,
              flexShrink: 0,
            }}
          >
            {saving ? <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
              : state.isPublic ? "Unpublish"
              : confirmingPublic ? "Confirm publish" : "Publish"}
          </button>
        </div>

        {state.isPublic && publicUrl && (
          <div style={{ display: "flex", gap: 6, marginTop: 12, padding: 8, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8 }}>
            <code style={{ flex: 1, fontSize: 12, fontFamily: "monospace", color: C.text, padding: "4px 8px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {publicUrl}
            </code>
            <button onClick={async () => {
              try { await navigator.clipboard.writeText(publicUrl); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch {}
            }} style={btnSx}>
              {copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
            </button>
            <a href={publicUrl} target="_blank" rel="noopener noreferrer" style={btnSx}>
              <ExternalLink size={12} /> Open
            </a>
          </div>
        )}
      </div>

      {/* Share mode — picker between full + score-only */}
      {state.isPublic && (
        <>
          <SubHeader icon={FileText} title="Share mode" hint="Pick what visitors see when they open your public URL." />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginBottom: 14 }} className="pms-share-mode-grid">
            <ModeCard
              selected={state.shareMode === "full"}
              onClick={() => update({ shareMode: "full" })}
              disabled={saving}
              icon={FileText}
              title="Full plan"
              hint="Score + idea + market + roadmap. Everything that's not marked sensitive."
              tag="Recommended"
            />
            <ModeCard
              selected={state.shareMode === "score-only"}
              onClick={() => update({ shareMode: "score-only" })}
              disabled={saving}
              icon={Hash}
              title="Score only"
              hint="Just the big number + Premium badge + 1-line tagline. IP stays fully private."
              tag="Most private"
            />
          </div>
        </>
      )}

      {/* Privacy controls */}
      {state.isPublic && (
        <>
          <SubHeader icon={ShieldCheck} title="Privacy" hint="Control what's exposed on the public page. All defaults err toward private." />

          <Field label="Public codename (optional)" hint="Override the project name on the public page. Leave blank to use the real name.">
            <input value={state.publicCodename ?? ""} maxLength={80}
              onChange={(e) => setState({ ...state, publicCodename: e.target.value })}
              onBlur={() => update({ publicCodename: state.publicCodename ?? "" })}
              placeholder="e.g. Project Atlas"
              style={inputSx} />
          </Field>

          <ToggleField
            label="Hide founder name"
            hint="Show 'Solo founder' instead of your real name on the public page."
            value={state.hideFounderName}
            onChange={(v) => update({ hideFounderName: v })}
            disabled={saving}
          />

          <Field label="Stages to hide on public page" hint="Stages with 🛡 contain IP-sensitive details — kept hidden by default.">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {STAGE_OPTIONS.map((s) => {
                const isHidden = state.hiddenStages.includes(s.key)
                return (
                  <label key={s.key} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.text, cursor: "pointer" }}>
                    <input type="checkbox" checked={isHidden}
                      onChange={() => {
                        const next = isHidden ? state.hiddenStages.filter((x) => x !== s.key) : [...state.hiddenStages, s.key]
                        update({ hiddenStages: next })
                      }}
                      disabled={saving}
                      style={{ accentColor: ACCENT }} />
                    {isHidden ? <EyeOff size={12} color={C.sub} /> : <Eye size={12} color={ACCENT} />}
                    <span>{s.label}</span>
                    {s.sensitive && <span style={{ fontSize: 10, color: "#EF4444" }}>🛡 sensitive</span>}
                  </label>
                )
              })}
            </div>
          </Field>

          <div style={{
            padding: "10px 12px", borderRadius: 8,
            background: state.allowGoogleIndex ? "#EAB30810" : C.bg,
            border: `1px solid ${state.allowGoogleIndex ? "#EAB30855" : C.border}`,
            marginBottom: 14,
          }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
              <input type="checkbox"
                checked={state.allowGoogleIndex}
                onChange={(e) => {
                  if (e.target.checked && !confirmingIndex) {
                    setConfirmingIndex(true)
                    return
                  }
                  update({ allowGoogleIndex: e.target.checked })
                  setConfirmingIndex(false)
                }}
                disabled={saving}
                style={{ marginTop: 2, accentColor: ACCENT }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>
                  Allow Google to index this page {confirmingIndex && <span style={{ color: "#EAB308" }}>· click again to confirm</span>}
                </div>
                <div style={{ fontSize: 11, color: C.sub, marginTop: 3, lineHeight: 1.5 }}>
                  Default off — page has <code>noindex</code>. Turn on if you want SEO traction (e.g., for ranking on your project name).
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Investor mode */}
      {state.isPublic && (
        <>
          <SubHeader icon={Briefcase} title="Investor mode" hint="Add a pitch + ask section to your public page. Founders control which fields show." />

          <ToggleField
            label="Open to investment"
            hint="Adds an investor pitch section + 'Send inquiry' form to your public page. Inquiries email you directly — never us."
            value={state.investorModeOn}
            onChange={(v) => update({ investorModeOn: v })}
            disabled={saving}
          />

          {state.investorModeOn && (
            <>
              <Field label="Founder bio (1-2 lines)">
                <textarea value={state.founderBio ?? ""} maxLength={1000} rows={2}
                  onChange={(e) => setState({ ...state, founderBio: e.target.value })}
                  onBlur={() => update({ founderBio: state.founderBio ?? "" })}
                  placeholder="e.g. 12 years in payments. Built a fintech's reconciliation engine. Solo founder, remote."
                  style={{ ...inputSx, resize: "vertical", minHeight: 50 }} />
              </Field>

              <Field label="Ask amount" hint="Optional. e.g. '$500K seed' or '€400K pre-seed'.">
                <input value={state.investorAskAmount ?? ""} maxLength={100}
                  onChange={(e) => setState({ ...state, investorAskAmount: e.target.value })}
                  onBlur={() => update({ investorAskAmount: state.investorAskAmount ?? "" })}
                  placeholder="$500K seed"
                  style={inputSx} />
              </Field>

              <Field label="Use of funds (optional)" hint="What you'll spend the money on. Markdown supported.">
                <textarea value={state.investorUseOfFunds ?? ""} maxLength={5000} rows={3}
                  onChange={(e) => setState({ ...state, investorUseOfFunds: e.target.value })}
                  onBlur={() => update({ investorUseOfFunds: state.investorUseOfFunds ?? "" })}
                  placeholder="• 60% engineering hires&#10;• 25% growth + paid ads&#10;• 15% legal + ops"
                  style={{ ...inputSx, resize: "vertical", minHeight: 70 }} />
              </Field>

              <Field label="Traction (optional)" hint="Real numbers go a long way. MRR, signups, waitlist.">
                <textarea value={state.investorTraction ?? ""} maxLength={5000} rows={3}
                  onChange={(e) => setState({ ...state, investorTraction: e.target.value })}
                  onBlur={() => update({ investorTraction: state.investorTraction ?? "" })}
                  placeholder="200 paid users at $39/mo. 18% MoM growth. 1.4M ARR run-rate."
                  style={{ ...inputSx, resize: "vertical", minHeight: 70 }} />
              </Field>

              <div style={{
                padding: "10px 12px", borderRadius: 8,
                background: C.bg, border: `1px solid ${C.border}`, marginBottom: 14,
              }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.sub, marginBottom: 8, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                  Show on public page
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <CheckboxRow label="Show ask amount + use of funds" value={state.showAsk}      onChange={(v) => update({ showAsk: v })} disabled={saving} />
                  <CheckboxRow label="Show team / founder name"          value={state.showTeam}     onChange={(v) => update({ showTeam: v })} disabled={saving} />
                  <CheckboxRow label="Show traction"                      value={state.showTraction} onChange={(v) => update({ showTraction: v })} disabled={saving} />
                </div>
              </div>
            </>
          )}
        </>
      )}

      {!state.isPublic && state.bcsScore === null && (
        <div style={{
          padding: "12px 14px", borderRadius: 8,
          background: C.bg, border: `1px dashed ${C.border}`,
          fontSize: 12, color: C.sub, lineHeight: 1.5,
        }}>
          <Sparkles size={12} style={{ display: "inline", verticalAlign: "-2px", color: ACCENT, marginRight: 6 }} />
          Score will be computed when you publish. The more stages you complete (idea, research, analysis, architecture, features, phases, build playbook), the higher your Plan Completeness.
        </div>
      )}

      {state.isPublic && publicUrl && isPremium && (
        <div style={{
          marginTop: 16, padding: "12px 14px", borderRadius: 8,
          background: "linear-gradient(90deg, #D4AF3722, #F4D03F22)",
          border: "1px solid #D4AF37AA",
          fontSize: 12, color: C.text, fontWeight: 600,
          display: "flex", alignItems: "center", gap: 10,
        }}>
          <Award size={14} style={{ color: "#D4AF37", flexShrink: 0 }} />
          <span>Your plan qualifies as a <strong>Premium Idea</strong>. The badge appears on your public page + OG card — major trust signal for investors.</span>
        </div>
      )}
    </Sec>
  )
}

// ── UI subcomponents ─────────────────────────────────────────────────────────

function Sec({ icon: Icon, title, description, children, color = ACCENT }: any) {
  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
      <div style={{ padding: "14px 18px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon style={{ width: 15, height: 15, color }} />
        </div>
        <div>
          <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{title}</p>
          {description && <p style={{ fontSize: 11, color: C.sub, marginTop: 1 }}>{description}</p>}
        </div>
      </div>
      <div style={{ padding: 18 }}>{children}</div>
    </div>
  )
}

function SubHeader({ icon: Icon, title, hint }: { icon: any; title: string; hint?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "12px 0 8px", borderTop: `1px solid ${C.border}`, marginTop: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Icon size={13} style={{ color: ACCENT }} />
        <span style={{ fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: "-0.005em" }}>{title}</span>
      </div>
      {hint && <span style={{ fontSize: 11, color: C.sub, lineHeight: 1.5 }}>{hint}</span>}
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={{ fontSize: 11, fontWeight: 700, color: C.sub, display: "block", marginBottom: 5, letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</label>
      {children}
      {hint && <p style={{ fontSize: 11, color: C.sub, marginTop: 4, lineHeight: 1.5 }}>{hint}</p>}
    </div>
  )
}

function ToggleField({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, padding: "10px 0", marginBottom: 6 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>{label}</div>
        {hint && <div style={{ fontSize: 11, color: C.sub, marginTop: 3, lineHeight: 1.5 }}>{hint}</div>}
      </div>
      <button
        onClick={() => onChange(!value)}
        disabled={disabled}
        role="switch"
        aria-checked={value}
        style={{
          width: 36, height: 20, borderRadius: 999,
          background: value ? ACCENT : "var(--muted)",
          border: "none", cursor: disabled ? "wait" : "pointer",
          position: "relative", flexShrink: 0,
          transition: "background 150ms",
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <span style={{
          position: "absolute", top: 2, left: value ? 18 : 2,
          width: 16, height: 16, borderRadius: "50%", background: "#fff",
          transition: "left 150ms",
        }} />
      </button>
    </div>
  )
}

function ModeCard({ selected, onClick, disabled, icon: Icon, title, hint, tag }: {
  selected: boolean
  onClick: () => void
  disabled?: boolean
  icon: any
  title: string
  hint: string
  tag?: string
}) {
  return (
    <button onClick={onClick} disabled={disabled} type="button"
      style={{
        textAlign: "left",
        padding: "14px 16px",
        borderRadius: 10,
        background: selected ? `${ACCENT}0E` : C.bg,
        border: `1px solid ${selected ? `${ACCENT}80` : C.border}`,
        boxShadow: selected ? `0 0 0 3px ${ACCENT}1A` : "none",
        cursor: disabled ? "wait" : "pointer",
        opacity: disabled ? 0.7 : 1,
        transition: "all 150ms",
        display: "flex", flexDirection: "column", gap: 8,
        fontFamily: "inherit",
      }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon size={14} style={{ color: selected ? ACCENT : C.sub }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: C.text, flex: 1 }}>{title}</span>
        {tag && (
          <span style={{
            fontSize: 9, fontWeight: 800, color: ACCENT,
            padding: "2px 7px", borderRadius: 999,
            border: `1px solid ${ACCENT}55`,
            background: `${ACCENT}1A`,
            letterSpacing: "0.05em", textTransform: "uppercase",
          }}>{tag}</span>
        )}
      </div>
      <div style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.45 }}>{hint}</div>
    </button>
  )
}

function CheckboxRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.text, cursor: "pointer" }}>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} disabled={disabled} style={{ accentColor: ACCENT }} />
      {label}
    </label>
  )
}

const inputSx: React.CSSProperties = {
  width: "100%", padding: "8px 11px", backgroundColor: C.bg,
  border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13,
  color: C.text, outline: "none", boxSizing: "border-box", fontFamily: "inherit",
}

const btnSx: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 4,
  padding: "5px 10px", fontSize: 11, fontWeight: 700,
  background: "var(--bg)", border: `1px solid ${C.border}`,
  borderRadius: 6, color: C.text, cursor: "pointer",
  textDecoration: "none",
}
