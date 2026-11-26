"use client"

// ────────────────────────────────────────────────────────────────────────────
// The Visuals tab: confirm the screens, pick an art direction, then render.
//
// The flow is deliberately two steps with one decision in the middle. Three
// probe images cost a few seconds and settle both questions a founder actually
// has — "is this the right set of screens for my product?" and "does this look
// like my product?" — before the rest are drawn in a direction or a screen list
// they would have rejected.
//
// The screen list is editable there for a plain reason: an image costs real
// money, and the worst thing this feature can do is render a team-settings page
// beautifully for a product that has no team.
//
// State lives on the server (the job row), not here: a run outlives the tab, so
// this component polls and renders whatever the run is doing, including when it
// is reopened halfway through.
// ────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ImageIcon, Sparkles, Check, RefreshCw, Download, X,
  AlertTriangle, Loader2, ExternalLink,
} from "lucide-react"
import { toast } from "@/lib/toast"
import { confirmAction } from "@/components/shared/confirm-dialog"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"

const A = "#FF7A00"
const C = {
  text: "var(--fg)",
  sub: "var(--fg-secondary, var(--muted-fg))",
  muted: "var(--muted-fg)",
  border: "var(--border)",
  card: "var(--card)",
}

interface Direction {
  id: string
  name: string
  bestFor: string
  tradeoff: string
  swatches: { ground: string; surface: string; border: string; text: string; accent: string }
}

interface Screen {
  route: string
  name: string
  archetype: string
  title: string
  device?: string
  surface?: string
  importance?: number
  why?: string
  url?: string
  error?: string
}

interface Job {
  status: "idle" | "directions" | "awaiting-choice" | "rendering" | "complete" | "failed"
  progress: number
  directionId?: string
  directions?: { directionId: string; url: string }[]
  plan?: { productKind: string; surfaces: string[] }
  selectedRoutes?: string[]
  renderedCount?: number
  totalCount?: number
  error?: string
}

interface Payload {
  ready: boolean
  reason?: string
  versionId?: string
  directions: Direction[]
  job?: Job
  screens?: Screen[]
}

const BUSY = new Set(["directions", "rendering"])

/** Devices whose canvas is portrait, so the gallery gives them a tall card
 *  instead of squashing a phone screen into a 3:2 frame. Kept as a literal set
 *  rather than imported from the server module, which would pull every prompt
 *  string in this feature into the client bundle. */
const PORTRAIT = new Set(["mobile-ios", "mobile-android", "extension-popup"])
const SQUARE = new Set(["apple-watch"])

const DEVICE_LABEL: Record<string, string> = {
  desktop: "Desktop",
  tablet: "Tablet",
  "mobile-ios": "iPhone",
  "mobile-android": "Android",
  "extension-popup": "Extension popup",
  "extension-sidepanel": "Side panel",
  ipad: "iPad",
  mac: "Mac",
  "apple-watch": "Apple Watch",
  "vision-pro": "Vision Pro",
  "apple-tv": "Apple TV",
}

function ratioFor(device?: string): string {
  return PORTRAIT.has(device ?? "") ? "2 / 3" : SQUARE.has(device ?? "") ? "1 / 1" : "3 / 2"
}

/** The importance the planner gave a screen, as a word. Numbers alone invite
 *  arguments about whether 7 beats 6; what a founder needs is whether this is
 *  a screen the product is judged on. */
function weightLabel(importance?: number): { text: string; strong: boolean } {
  const n = importance ?? 5
  if (n >= 9) return { text: "Judged on this", strong: true }
  if (n >= 7) return { text: "High value", strong: true }
  if (n >= 5) return { text: "Core flow", strong: false }
  return { text: "Supporting", strong: false }
}

export function VisualsTab({ projectId }: { projectId: string }) {
  const [data, setData] = useState<Payload | null>(null)
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<Screen | null>(null)
  /** The review step's two decisions. Local, because neither is worth a server
   *  round trip until the founder presses render. */
  const [chosen, setChosen] = useState<string | null>(null)
  const [dropped, setDropped] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/frontend-blueprint/visuals`)
      if (!res.ok) throw new Error(await res.text())
      setData(await res.json())
    } catch {
      // A failed poll is not worth a toast every two seconds; the next one wins.
    }
  }, [projectId])

  useEffect(() => { void load() }, [load])

  const job = data?.job
  const running = Boolean(job && BUSY.has(job.status))

  // Poll only while something is actually happening.
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => { void load() }, 3000)
    return () => clearInterval(t)
  }, [running, load])

  // Escape closes the lightbox — a full-screen overlay with no keyboard exit is
  // a trap for anyone not using a mouse.
  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setLightbox(null) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [lightbox])

  const start = async () => {
    const ok = await confirmAction({
      title: "Render your UI screens?",
      description:
        "First we work out which screens your product actually has and draw three style directions. " +
        "You confirm the list and the style, then the rest are rendered.",
      details: [
        "Uses your OpenAI key for image generation",
        "Takes about four minutes once you have confirmed",
        "Screens are drawn from your blueprint, on the right device for each one",
      ],
      confirmLabel: "Render screens",
    })
    if (!ok.confirmed) return

    setBusy(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/frontend-blueprint/visuals`, { method: "POST" })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error ?? "Could not start the run")
      toast({ kind: "success", title: "Rendering three style directions…" })
      await load()
    } catch (e: any) {
      toast({ kind: "error", title: e?.message ?? "Could not start the run" })
    } finally {
      setBusy(false)
    }
  }

  const render = async () => {
    if (!chosen) return
    setBusy(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/frontend-blueprint/visuals/choose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ directionId: chosen, selectedRoutes: keptRoutes }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error ?? "Could not start rendering")
      toast({ kind: "success", title: `Rendering ${keptRoutes.length} screens…` })
      await load()
    } catch (e: any) {
      toast({ kind: "error", title: e?.message ?? "Could not start rendering" })
    } finally {
      setBusy(false)
    }
  }

  const retry = async (route: string) => {
    setRetrying(route)
    try {
      const res = await fetch(`/api/projects/${projectId}/frontend-blueprint/visuals/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ route }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error ?? "Could not re-render that screen")
      toast({ kind: "success", title: "Screen re-rendered" })
      await load()
    } catch (e: any) {
      toast({ kind: "error", title: e?.message ?? "Could not re-render that screen" })
    } finally {
      setRetrying(null)
    }
  }

  const rendered = useMemo(() => (data?.screens ?? []).filter(s => s.url), [data])

  /** The planned set, most important first — the order a founder should read
   *  it in when deciding what to cut. */
  const planned = useMemo(
    () => [...(data?.screens ?? [])].sort((a, b) => (b.importance ?? 5) - (a.importance ?? 5)),
    [data],
  )
  const keptRoutes = useMemo(
    () => planned.filter(s => !dropped.has(s.route)).map(s => s.route),
    [planned, dropped],
  )

  /** What the gallery shows once a run has started: the screens this run is
   *  actually drawing. A screen the founder dropped has no image and never
   *  will, so leaving it in as a permanent "Waiting to render" card would be
   *  a bug the founder has to interpret. */
  const gallery = useMemo(() => {
    const screens = data?.screens ?? []
    const selected = job?.selectedRoutes
    if (!selected?.length) return screens
    const keep = new Set(selected.map(r => r.toLowerCase()))
    return screens.filter(s => keep.has(s.route.toLowerCase()) || s.url)
  }, [data, job?.selectedRoutes])

  const toggle = (route: string) => {
    setDropped(prev => {
      const next = new Set(prev)
      if (next.has(route)) next.delete(route)
      else next.add(route)
      return next
    })
  }

  if (!data) {
    return <div style={{ padding: 40, textAlign: "center", color: C.muted, fontSize: 13 }}>Loading…</div>
  }

  if (!data.ready) {
    return (
      <EmptyState
        icon={ImageIcon}
        title="Generate the frontend blueprint first"
        description="The screens are drawn from your blueprint's pages, so there has to be a blueprint to draw from."
      />
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* ── Status bar ─────────────────────────────────────────────── */}
      <div style={{
        display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
        padding: "12px 14px", backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10,
      }}>
        <Sparkles style={{ width: 15, height: 15, color: A, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>
            {job?.status === "complete" ? `${rendered.length} screens rendered`
              : job?.status === "rendering" ? `Rendering screens — ${job.renderedCount ?? 0} of ${job.totalCount ?? planned.length}`
              : job?.status === "directions" ? "Working out your screens, then drawing three styles…"
              : job?.status === "awaiting-choice" ? "Confirm your screens and pick a style"
              : job?.status === "failed" ? "The last run failed"
              : "No screens rendered yet"}
          </p>
          <p style={{ fontSize: 11.5, color: C.sub, marginTop: 2 }}>
            {job?.status === "awaiting-choice"
              ? "Everything you keep is rendered in the style you pick, so the set looks like one product."
              : "Your product's real screens, each drawn on the device it actually runs on."}
          </p>
        </div>
        {(!job || job.status === "idle" || job.status === "failed" || job.status === "complete") && (
          <PrimaryButton onClick={start} disabled={busy}>
            {job?.status === "complete" ? "Render again" : "Render screens"}
          </PrimaryButton>
        )}
      </div>

      {job?.error && (
        <div role="status" style={{
          display: "flex", alignItems: "flex-start", gap: 8, padding: "10px 12px",
          backgroundColor: "rgba(196,84,75,0.08)", border: "1px solid rgba(196,84,75,0.3)", borderRadius: 8,
        }}>
          <AlertTriangle style={{ width: 14, height: 14, color: "#C4544B", flexShrink: 0, marginTop: 1 }} />
          <p style={{ fontSize: 12, color: C.text, lineHeight: 1.5 }}>{job.error}</p>
        </div>
      )}

      {running && (
        <div aria-live="polite">
          <div style={{ height: 4, backgroundColor: "var(--muted)", borderRadius: 99, overflow: "hidden" }}>
            <div style={{
              width: `${job?.progress ?? 0}%`, height: "100%", backgroundColor: A,
              transition: "width 400ms ease",
            }} />
          </div>
          <p style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>
            {job?.status === "directions" ? "Writing the screen copy, then drawing three directions." : "Each screen is rendered against the direction you chose."}
          </p>
        </div>
      )}

      {/* ── Review: the screen set, then the style ─────────────────── */}
      {job?.status === "awaiting-choice" && (
        <>
          {/* What the planner concluded this product is. If this line is wrong,
              every screen under it is wrong — so it is shown, not hidden. */}
          {job.plan && (
            <div style={{ padding: "12px 14px", backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10 }}>
              <p style={{ fontSize: 12.5, color: C.text, lineHeight: 1.55 }}>{job.plan.productKind}</p>
              {job.plan.surfaces?.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {job.plan.surfaces.map(s => (
                    <span key={s} style={{
                      fontSize: 10.5, fontWeight: 600, padding: "3px 8px", borderRadius: 99,
                      border: `1px solid ${C.border}`, color: C.sub, textTransform: "capitalize",
                    }}>{s.replace(/-/g, " ")}</span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Step 1 — the screens */}
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, backgroundColor: C.card, overflow: "hidden" }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
              padding: "11px 14px", borderBottom: `1px solid ${C.border}`,
            }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
                {keptRoutes.length} of {planned.length} screens
              </p>
              <p style={{ fontSize: 11.5, color: C.sub, flex: 1, minWidth: 200 }}>
                Untick anything your product does not have. Only what is ticked gets drawn.
              </p>
              {dropped.size > 0 && (
                <button
                  onClick={() => setDropped(new Set())}
                  style={{ border: `1px solid ${C.border}`, background: "none", borderRadius: 7, padding: "5px 10px", fontSize: 11.5, color: C.sub, cursor: "pointer" }}
                >
                  Restore all
                </button>
              )}
            </div>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 340, overflowY: "auto" }}>
              {planned.map(s => {
                const off = dropped.has(s.route)
                const weight = weightLabel(s.importance)
                return (
                  <li key={s.route} style={{ borderBottom: `1px solid ${C.border}` }}>
                    <label style={{
                      display: "flex", alignItems: "flex-start", gap: 10, padding: "9px 14px",
                      cursor: "pointer", opacity: off ? 0.45 : 1,
                    }}>
                      <input
                        type="checkbox"
                        checked={!off}
                        onChange={() => toggle(s.route)}
                        style={{ marginTop: 2, accentColor: A, width: 14, height: 14, flexShrink: 0 }}
                      />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>{s.name}</span>
                          <span style={{ fontSize: 10, color: C.muted, fontFamily: "monospace" }}>{s.route}</span>
                          {s.device && s.device !== "desktop" && (
                            <span style={{
                              fontSize: 10, fontWeight: 600, padding: "2px 6px", borderRadius: 5,
                              border: `1px solid ${A}55`, color: A,
                            }}>{DEVICE_LABEL[s.device] ?? s.device}</span>
                          )}
                          <span style={{
                            fontSize: 10, fontWeight: 600, color: weight.strong ? C.text : C.muted,
                          }}>{weight.text}</span>
                        </span>
                        {s.why && (
                          <span style={{ display: "block", fontSize: 11, color: C.sub, lineHeight: 1.45, marginTop: 2 }}>{s.why}</span>
                        )}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>

          {/* Step 2 — the style */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
            {data.directions.map(d => {
              const probe = job.directions?.find(p => p.directionId === d.id)
              const selected = chosen === d.id
              return (
                <div key={d.id} style={{
                  border: `1px solid ${selected ? A : C.border}`,
                  boxShadow: selected ? `0 0 0 1px ${A}` : "none",
                  borderRadius: 12, overflow: "hidden", backgroundColor: C.card,
                  display: "flex", flexDirection: "column",
                }}>
                  {probe?.url ? (
                    <button
                      onClick={() => setLightbox({ route: d.id, name: d.name, archetype: "dashboard", title: d.name, url: probe.url })}
                      style={{ border: "none", padding: 0, background: "none", cursor: "zoom-in", display: "block", lineHeight: 0 }}
                      aria-label={`View the ${d.name} sample full size`}
                    >
                      {/* Plain <img>: these live on R2 behind an env-configured
                          host, so next/image would need a remotePattern per
                          deployment, and the optimizer adds nothing to a
                          screenshot that is already a flat PNG. */}
                      <img src={probe.url} alt={`${d.name} sample screen`} width={768} height={512}
                        loading="lazy" style={{ width: "100%", height: "auto", display: "block" }} />
                    </button>
                  ) : (
                    <div style={{ aspectRatio: "3 / 2", display: "grid", placeItems: "center", backgroundColor: "var(--muted)" }}>
                      <Loader2 style={{ width: 18, height: 18, color: C.muted }} className="animate-spin" />
                    </div>
                  )}
                  <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{d.name}</p>
                      <div style={{ display: "flex", gap: 3, marginLeft: "auto" }}>
                        {Object.values(d.swatches).map((hex, i) => (
                          <span key={i} style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: hex, border: `1px solid ${C.border}` }} />
                        ))}
                      </div>
                    </div>
                    <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>{d.bestFor}</p>
                    <p style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.5 }}>{d.tradeoff}</p>
                    <button
                      onClick={() => setChosen(d.id)}
                      disabled={!probe?.url}
                      aria-pressed={selected}
                      style={{
                        marginTop: "auto", padding: "9px 14px", borderRadius: 8,
                        border: `1px solid ${selected ? A : C.border}`,
                        backgroundColor: selected ? `${A}14` : "transparent",
                        color: selected ? A : C.text, fontSize: 12.5, fontWeight: 700,
                        cursor: probe?.url ? "pointer" : "not-allowed", opacity: probe?.url ? 1 : 0.5,
                        display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                      }}
                    >
                      {selected && <Check style={{ width: 13, height: 13 }} />}
                      {selected ? `${d.name} selected` : `Use ${d.name}`}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{
            display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
            padding: "12px 14px", backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10,
          }}>
            <p style={{ fontSize: 12, color: C.sub, flex: 1, minWidth: 200 }}>
              {!chosen
                ? "Pick a style above to continue."
                : keptRoutes.length === 0
                  ? "Keep at least one screen."
                  : `${keptRoutes.length} screens will be drawn in ${data.directions.find(d => d.id === chosen)?.name}.`}
            </p>
            <PrimaryButton onClick={render} disabled={busy || !chosen || keptRoutes.length === 0}>
              {busy ? "Starting…" : `Render ${keptRoutes.length} screens`}
            </PrimaryButton>
          </div>
        </>
      )}

      {/* ── Gallery ────────────────────────────────────────────────── */}
      {gallery.length > 0 && job?.status !== "awaiting-choice" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
          {gallery.map(s => (
            <figure key={s.route} style={{
              margin: 0, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", backgroundColor: C.card,
            }}>
              {s.url ? (
                <button
                  onClick={() => setLightbox(s)}
                  style={{ border: "none", padding: 0, background: "none", cursor: "zoom-in", display: "block", width: "100%", lineHeight: 0 }}
                  aria-label={`View ${s.name} full size`}
                >
                  <img src={s.url} alt={`${s.name} screen for this product`} width={768} height={512}
                    loading="lazy" style={{ width: "100%", height: "auto", display: "block" }} />
                </button>
              ) : (
                <div style={{ aspectRatio: ratioFor(s.device), display: "grid", placeItems: "center", backgroundColor: "var(--muted)", gap: 6 }}>
                  {s.error
                    ? <AlertTriangle style={{ width: 16, height: 16, color: "#C4544B" }} />
                    : <Loader2 style={{ width: 16, height: 16, color: C.muted }} className="animate-spin" />}
                  <p style={{ fontSize: 10.5, color: C.muted, padding: "0 16px", textAlign: "center" }}>
                    {s.error ? "Could not render this screen" : "Waiting to render"}
                  </p>
                </div>
              )}
              <figcaption style={{ padding: "9px 11px", display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <p style={{ fontSize: 12, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</p>
                  <p style={{ fontSize: 10, color: C.muted, fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.route}{s.device && s.device !== "desktop" ? ` · ${DEVICE_LABEL[s.device] ?? s.device}` : ""}
                  </p>
                </div>
                {job?.status === "complete" && (
                  <button
                    onClick={() => retry(s.route)}
                    disabled={retrying === s.route}
                    title="Re-render this screen"
                    aria-label={`Re-render ${s.name}`}
                    style={{ border: `1px solid ${C.border}`, background: "none", borderRadius: 6, padding: 5, cursor: "pointer", lineHeight: 0 }}
                  >
                    <RefreshCw style={{ width: 12, height: 12, color: C.muted }} className={retrying === s.route ? "animate-spin" : undefined} />
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {(!job || job.status === "idle") && (data.screens ?? []).length === 0 && (
        <EmptyState
          icon={ImageIcon}
          title="See your product before you build it"
          description="We work out which screens your product actually has — homepage, pricing, the tool itself, an extension popup, an iPhone app — then render them in a style you choose, with your own copy and data."
        />
      )}

      {/* ── Lightbox ───────────────────────────────────────────────── */}
      {lightbox?.url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${lightbox.name} full size`}
          onClick={() => setLightbox(null)}
          style={{
            position: "fixed", inset: 0, zIndex: 200, backgroundColor: "rgba(0,0,0,0.82)",
            display: "flex", alignItems: "center", justifyContent: "center", padding: 24,
          }}
        >
          <div onClick={e => e.stopPropagation()} style={{ maxWidth: "min(1400px, 96vw)", width: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>{lightbox.name}</p>
              <p style={{ fontSize: 11, color: "rgba(255,255,255,0.6)", fontFamily: "monospace" }}>{lightbox.route}</p>
              <a href={lightbox.url} target="_blank" rel="noopener noreferrer"
                style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "#fff", textDecoration: "none" }}>
                <ExternalLink style={{ width: 12, height: 12 }} /> Open
              </a>
              <a href={lightbox.url} download
                style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "#fff", textDecoration: "none" }}>
                <Download style={{ width: 12, height: 12 }} /> Download
              </a>
              <button onClick={() => setLightbox(null)} aria-label="Close"
                style={{ border: "none", background: "none", cursor: "pointer", padding: 4, lineHeight: 0 }}>
                <X style={{ width: 16, height: 16, color: "#fff" }} />
              </button>
            </div>
            <img src={lightbox.url} alt={`${lightbox.name} screen, full size`} width={1536} height={1024}
              style={{ width: "100%", height: "auto", borderRadius: 10, display: "block" }} />
          </div>
        </div>
      )}

      {job?.status === "complete" && (
        <p style={{ fontSize: 11.5, color: C.muted, display: "flex", alignItems: "center", gap: 6 }}>
          <Check style={{ width: 12, height: 12, color: "#3F9E6E" }} />
          Rendered in {data.directions.find(d => d.id === job.directionId)?.name ?? "your chosen direction"}. These are design references — build them with the page specs in the other tabs.
        </p>
      )}
    </div>
  )
}
