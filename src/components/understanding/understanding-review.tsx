"use client"

// The reading, laid out so a wrong one is obvious at a glance.
//
// Assumptions and Still open are given their own emphasis because they are the
// only two fields that can catch a misreading. A founder skims a flattering
// summary and nods; they stop dead at "I assumed you're selling to procurement
// teams" when they are selling to engineers. Everything else here is the
// model agreeing with itself.

import { useCallback, useState } from "react"
import { useRouter } from "next/navigation"
import {
  Check, Loader2, AlertCircle, RefreshCw, FileText,
  CircleHelp, Lightbulb, ArrowRight,
} from "lucide-react"
import type { IdeaUnderstanding } from "@/lib/idea-validation/understanding"

const ACCENT = "#FF7A00"

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p style={{
        margin: "0 0 4px", fontSize: 11, fontWeight: 700, letterSpacing: "0.07em",
        textTransform: "uppercase", color: "var(--muted-fg)",
      }}>{label}</p>
      <p style={{ margin: 0, fontSize: 14, color: "var(--fg)", lineHeight: 1.6 }}>{value}</p>
    </div>
  )
}

function Chips({ label, items, tone = "neutral" }: {
  label: string; items: string[]; tone?: "neutral" | "muted"
}) {
  if (!items.length) return null
  return (
    <div>
      <p style={{
        margin: "0 0 7px", fontSize: 11, fontWeight: 700, letterSpacing: "0.07em",
        textTransform: "uppercase", color: "var(--muted-fg)",
      }}>{label}</p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: 6 }}>
        {items.map((it, i) => (
          <li key={i} style={{
            fontSize: 12.5, lineHeight: 1.45, padding: "5px 11px", borderRadius: 999,
            border: "1px solid var(--border)",
            background: tone === "muted" ? "transparent" : "var(--card)",
            color: tone === "muted" ? "var(--muted-fg)" : "var(--fg)",
            textDecoration: tone === "muted" ? "line-through" : "none",
          }}>{it}</li>
        ))}
      </ul>
    </div>
  )
}

function Callout({ icon: Icon, title, hint, items, color }: {
  icon: typeof Lightbulb; title: string; hint: string; items: string[]; color: string
}) {
  if (!items.length) return null
  return (
    <div style={{
      padding: "14px 16px", borderRadius: 12,
      border: `1px solid ${color}44`, background: `${color}0F`,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 4 }}>
        <Icon size={14} style={{ color }} />
        <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>{title}</p>
      </div>
      <p style={{ margin: "0 0 9px", fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.55 }}>{hint}</p>
      <ul style={{ margin: 0, paddingLeft: 17, display: "grid", gap: 5 }}>
        {items.map((it, i) => (
          <li key={i} style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.55 }}>{it}</li>
        ))}
      </ul>
    </div>
  )
}

export interface UnderstandingReviewProps {
  /** Endpoint that reads, revises and confirms. Both flows expose the same
   *  three actions, so the component only needs to know where to send them. */
  apiPath: string
  /** What the founder originally wrote, shown under "what you originally wrote". */
  rawInput: string
  initial: IdeaUnderstanding | null
  initialConfirmedAt: string | null
  /** Where confirming takes them. */
  nextHref: string
  /** Optional POST fired on confirm — the idea flow starts the validation run
   *  here, because confirming is what should start it. Fire-and-forget. */
  startOnConfirm?: string
  /** One line naming what is about to be generated from this reading. */
  stakesLine: string
  /** Label on the confirm button once it has been confirmed once. */
  continueLabel: string
  /**
   * What is attached, named before anything runs.
   *
   * The empty state promised to read "everything you attached" without saying
   * what that was, which is the one fact the founder needs to check before
   * spending on a reading — a file they forgot to attach, or one they did not
   * mean to, is invisible until the money is gone.
   */
  attachments?: { filename: string; sizeBytes: number }[]
}

export default function UnderstandingReview({
  apiPath,
  rawInput,
  initial,
  initialConfirmedAt,
  nextHref,
  startOnConfirm,
  stakesLine,
  continueLabel,
  attachments = [],
}: UnderstandingReviewProps) {
  const router = useRouter()
  const [u, setU] = useState<IdeaUnderstanding | null>(initial)
  const [confirmedAt, setConfirmedAt] = useState<string | null>(initialConfirmedAt)
  const [busy, setBusy] = useState<null | "read" | "revise" | "confirm">(null)
  const [error, setError] = useState<string | null>(null)
  const [correction, setCorrection] = useState("")
  const [showCorrection, setShowCorrection] = useState(false)

  const post = useCallback(async (body: Record<string, unknown>, kind: "read" | "revise" | "confirm") => {
    setBusy(kind)
    setError(null)
    try {
      const res = await fetch(apiPath, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(body),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setError(data?.error ?? `Request failed (${res.status}).`)
        return null
      }
      if (data?.understanding) setU(data.understanding as IdeaUnderstanding)
      setConfirmedAt(data?.confirmedAt ?? null)
      return data
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
      return null
    } finally {
      setBusy(null)
    }
  }, [apiPath])

  const confirm = async () => {
    const data = await post({ confirm: true }, "confirm")
    if (!data?.confirmedAt) return

    // Confirming is what starts the work. The idea flow used to fire its run
    // on intake save, so the founder paid for thirty sections before anyone
    // had checked the reading they were all written from. Fire-and-forget: the
    // destination shows its own pre-run CTA if this never lands, so a dropped
    // connection costs a click rather than a stuck idea.
    if (startOnConfirm) void fetch(startOnConfirm, { method: "POST" }).catch(() => {})
    router.push(nextHref)
  }

  const revise = async () => {
    if (!correction.trim()) return
    const data = await post({ correction: correction.trim() }, "revise")
    if (data?.understanding) setCorrection("")
  }

  return (
    // Three parts, because the project shell sets overflow:hidden and hands
    // each page its own scrolling. This page rendered one tall column, so a
    // long reading simply ran off the bottom and the confirm control — the
    // one thing the page exists for — could not be reached at all.
    <div style={{
      height: "100%", display: "flex", flexDirection: "column",
      overflow: "hidden", background: "var(--bg)",
    }}>
      <div style={{ flexShrink: 0, padding: "24px 24px 16px", maxWidth: 940, margin: "0 auto", width: "100%", boxSizing: "border-box" }}>
      <header style={{ marginBottom: 14 }}>
        <p style={{
          margin: "0 0 6px", fontSize: 11, fontWeight: 700, letterSpacing: "0.1em",
          textTransform: "uppercase", color: ACCENT,
        }}>
          Before we generate anything
        </p>
        <h1 style={{
          margin: "0 0 8px", fontSize: 26, fontWeight: 700, letterSpacing: "-0.025em",
          color: "var(--fg)",
        }}>
          Here&apos;s what we understood
        </h1>
        <p style={{ margin: 0, fontSize: 14, color: "var(--muted-fg)", lineHeight: 1.6, maxWidth: 620 }}>
          {stakesLine}
        </p>
      </header>

      {error && (
        <div role="alert" style={{
          display: "flex", alignItems: "flex-start", gap: 8,
          padding: "11px 14px", borderRadius: 10, marginBottom: 16,
          background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.32)",
          color: "#ef4444", fontSize: 13, lineHeight: 1.5,
        }}>
          <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}
      </div>

      {/* The reading itself is the only part that scrolls. */}
      <div style={{
        flex: 1, minHeight: 0, overflowY: "auto",
        padding: "0 24px 24px", maxWidth: 940, margin: "0 auto", width: "100%", boxSizing: "border-box",
      }}>

      {!u ? (
        <div style={{
          padding: "30px 26px", borderRadius: 14, textAlign: "center",
          border: "1px dashed var(--border)", background: "var(--card)",
        }}>
          <p style={{ margin: "0 0 6px", fontSize: 15, fontWeight: 600, color: "var(--fg)" }}>
            Nothing read yet
          </p>
          <p style={{ margin: "0 auto 18px", fontSize: 13, color: "var(--muted-fg)", lineHeight: 1.6, maxWidth: 440 }}>
            We&apos;ll read what you wrote{attachments.length > 0 ? ", and the files below," : ""} then
            write back what we took from it — including anything we had to assume.
          </p>

          {attachments.length > 0 && (
            <ul style={{
              listStyle: "none", margin: "0 auto 18px", padding: 0,
              display: "flex", flexWrap: "wrap", gap: 7, justifyContent: "center", maxWidth: 520,
            }}>
              {attachments.map((f) => (
                <li key={f.filename} style={{
                  display: "inline-flex", alignItems: "center", gap: 7,
                  padding: "6px 12px", borderRadius: 999,
                  border: "1px solid var(--border)", background: "var(--bg)",
                }}>
                  <FileText size={12} style={{ color: ACCENT, flexShrink: 0 }} />
                  <span style={{ fontSize: 12.5, color: "var(--fg)", fontWeight: 500 }}>{f.filename}</span>
                  <span style={{ fontSize: 11.5, color: "var(--muted-fg)" }}>
                    {f.sizeBytes >= 1024 * 1024
                      ? `${(f.sizeBytes / 1024 / 1024).toFixed(1)} MB`
                      : `${Math.max(1, Math.round(f.sizeBytes / 1024))} KB`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button className="btn-std"
            onClick={() => post({}, "read")}
            disabled={busy !== null}
            style={{
              display: "inline-flex", alignItems: "center", gap: 7,
              padding: "11px 20px", fontSize: 13.5, fontWeight: 700,
              cursor: busy ? "not-allowed" : "pointer", fontFamily: "inherit" }}
          >
            {busy === "read" ? <Loader2 size={14} className="animate-spin" /> : <Lightbulb size={14} />}
            {busy === "read" ? "Reading your idea…" : "Read my idea"}
          </button>
        </div>
      ) : (
        <>
          {/* The one line that has to be right */}
          <div style={{
            padding: "18px 20px", borderRadius: 14, marginBottom: 14,
            border: `1px solid ${ACCENT}3D`,
            background: `linear-gradient(180deg, ${ACCENT}0F, transparent)`,
          }}>
            <p style={{
              margin: "0 0 5px", fontSize: 11, fontWeight: 700, letterSpacing: "0.07em",
              textTransform: "uppercase", color: ACCENT,
            }}>In one line</p>
            <p style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "var(--fg)", lineHeight: 1.5 }}>
              {u.oneLine}
            </p>
          </div>

          <div style={{
            display: "grid", gap: 18, padding: "20px",
            borderRadius: 14, border: "1px solid var(--border)", background: "var(--card)",
            marginBottom: 14,
          }}>
            <Field label="The problem" value={u.problem} />
            <Field label="Who it's for" value={u.who} />
            <Field label="The job it does" value={u.job} />
            <Field label="How it works" value={u.how} />
            {u.businessModel && <Field label="Business model" value={u.businessModel} />}
            <Chips label="In scope" items={u.inScope} />
            <Chips label="Out of scope" items={u.outOfScope} tone="muted" />
            <Chips label="Constraints you set" items={u.constraints} />
          </div>

          <div style={{ display: "grid", gap: 12, marginBottom: 14 }}>
            <Callout
              icon={Lightbulb}
              color={ACCENT}
              title="Things we assumed"
              hint="You didn't say these — we filled them in. This is where a wrong reading usually hides."
              items={u.assumptions}
            />
            <Callout
              icon={CircleHelp}
              color="#6366f1"
              title="Still unclear to us"
              hint="We couldn't settle these from what you wrote. Answering them makes the report sharper."
              items={u.unclear}
            />
          </div>

          {u.fromFiles.length > 0 && (
            <div style={{
              padding: "16px 18px", borderRadius: 12, marginBottom: 20,
              border: "1px solid var(--border)", background: "var(--card)",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
                <FileText size={14} style={{ color: ACCENT }} />
                <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>
                  What we took from your files
                </p>
              </div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                {u.fromFiles.map((f, i) => (
                  <li key={i}>
                    <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: "var(--fg)" }}>{f.filename}</p>
                    <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.55 }}>
                      {f.tookAway}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

        </>
      )}

      <details style={{ marginTop: 24 }}>
        <summary style={{
          fontSize: 12.5, color: "var(--muted-fg)", cursor: "pointer",
          padding: "8px 0", userSelect: "none",
        }}>
          What you originally wrote
        </summary>
        {/* Boxed and scrollable. Left loose it ran to a full screen of raw
            form text under the reading, which buried the confirm control the
            page exists for. */}
        <pre style={{
          margin: "8px 0 0", padding: "14px 16px", borderRadius: 12,
          border: "1px solid var(--border)", background: "var(--card)",
          fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.65,
          whiteSpace: "pre-wrap", wordBreak: "break-word",
          fontFamily: "inherit", maxHeight: 320, overflowY: "auto",
        }}>{rawInput}</pre>
      </details>
      </div>

      {/* Always reachable. */}
      {u && (
        <div style={{
          flexShrink: 0, borderTop: "1px solid var(--border)", background: "var(--card)",
        }}>
          <div style={{ maxWidth: 940, margin: "0 auto", padding: "14px 24px", boxSizing: "border-box" }}>
            {showCorrection && (
              <div style={{ marginBottom: 12 }}>
                <p style={{ margin: "0 0 8px", fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.55 }}>
                  Tell us what&apos;s off in your own words. We&apos;ll read it again and fix what
                  depended on it — a wrong buyer usually makes the job and the pricing wrong too.
                </p>
                <textarea
                  id="iv-correction"
                  value={correction}
                  onChange={(e) => setCorrection(e.target.value.slice(0, 2000))}
                  placeholder="e.g. It's not for procurement teams — it's for the engineers who file the requests. And we're not charging per seat."
                  rows={3}
                  autoFocus
                  disabled={busy !== null}
                  style={{
                    width: "100%", minWidth: 0, boxSizing: "border-box",
                    padding: "11px 13px", borderRadius: 10, resize: "vertical",
                    border: "1px solid var(--border)", background: "var(--bg)",
                    color: "var(--fg)", fontSize: 13.5, fontFamily: "inherit",
                    lineHeight: 1.55, outline: "none",
                  }}
                />
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                  <button
                    onClick={revise}
                    disabled={busy !== null || !correction.trim()}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 7,
                      padding: "9px 16px", borderRadius: 999,
                      border: "1px solid var(--border)", background: "var(--bg)",
                      color: correction.trim() ? "var(--fg)" : "var(--muted-fg)",
                      fontSize: 13, fontWeight: 600, fontFamily: "inherit",
                      cursor: busy || !correction.trim() ? "not-allowed" : "pointer",
                    }}
                  >
                    {busy === "revise" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    {busy === "revise" ? "Reading again…" : "Read it again"}
                  </button>
                </div>
              </div>
            )}

            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              gap: 14, flexWrap: "wrap",
            }}>
              <button
                type="button"
                onClick={() => setShowCorrection(v => !v)}
                style={{
                  background: "none", border: "none", padding: 0, cursor: "pointer",
                  fontSize: 13, fontWeight: 600, color: "var(--muted-fg)",
                  textDecoration: "underline", textUnderlineOffset: 3, fontFamily: "inherit",
                }}
              >
                {showCorrection ? "Never mind, it's right" : "Got something wrong?"}
              </button>
              <button
                onClick={confirm}
                disabled={busy !== null}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 7,
                  padding: "12px 22px", borderRadius: 999,
                  border: confirmedAt ? "1px solid var(--border)" : "none",
                  background: confirmedAt ? "var(--bg)" : ACCENT,
                  color: confirmedAt ? "var(--fg)" : "#fff",
                  fontSize: 13.5, fontWeight: 700, fontFamily: "inherit",
                  cursor: busy ? "not-allowed" : "pointer",
                }}
              >
                {busy === "confirm"
                  ? <Loader2 size={14} className="animate-spin" />
                  : confirmedAt ? <ArrowRight size={14} /> : <Check size={14} />}
                {busy === "confirm"
                  ? "Saving…"
                  : confirmedAt ? continueLabel : "This is right — use it"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
