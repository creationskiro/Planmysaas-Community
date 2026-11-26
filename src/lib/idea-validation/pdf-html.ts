/**
 * Premium e-book PDF for idea validation reports (redesigned 2026-07-03)
 * ───────────────────────────────────────────────────────────────────────────
 * Builds a self-contained HTML document rendered by puppeteer-core to A4 PDF.
 *
 * Design: dark navy cover → section pages with numbered orange headers.
 * Content rendering (renderSectionContent + helpers) is unchanged.
 */

export interface IdeaPdfOpts {
  ideaTitle:    string
  rawInput:     string
  verdict:      string | null
  verdictScore: number | null
  verdictBlurb: string | null
  roastText:    string | null
  generatedAt:  Date
  sections: Array<{
    sectionKey:  string
    label:       string
    phase:       number
    content:     unknown
  }>
}

// Verdict display metadata — dark-bg (cover hero) + light-bg (section badge) variants
const VERDICT_META: Record<string, {
  label: string
  heroBg: string; heroLabel: string; heroScore: string  // for dark cover
  badgeBg: string; badgeFg: string; scoreColor: string  // for score SVG arc
}> = {
  BUILD_NOW: {
    label: "Build Now",
    heroBg: "rgba(16,185,129,0.18)", heroLabel: "#6ee7b7", heroScore: "#d1fae5",
    badgeBg: "#ecfdf5", badgeFg: "#065f46", scoreColor: "#10b981",
  },
  BUILD_WITH_PIVOT: {
    label: "Build With Pivot",
    heroBg: "rgba(245,158,11,0.18)", heroLabel: "#fcd34d", heroScore: "#fef3c7",
    badgeBg: "#fffbeb", badgeFg: "#92400e", scoreColor: "#f59e0b",
  },
  RECONSIDER: {
    label: "Reconsider",
    heroBg: "rgba(249,115,22,0.18)", heroLabel: "#fdba74", heroScore: "#fff7ed",
    badgeBg: "#fff7ed", badgeFg: "#9a3412", scoreColor: "#f97316",
  },
  DO_NOT_BUILD: {
    label: "Do Not Build",
    heroBg: "rgba(239,68,68,0.18)", heroLabel: "#fca5a5", heroScore: "#fee2e2",
    badgeBg: "#fef2f2", badgeFg: "#991b1b", scoreColor: "#ef4444",
  },
}

function scoreRingSvg(score: number, arcColor: string): string {
  const r = 34
  const circ = 2 * Math.PI * r
  const offset = circ - (score / 100) * circ
  return [
    `<div style="position:relative;width:76pt;height:76pt;flex-shrink:0;">`,
    `<svg width="76pt" height="76pt" viewBox="0 0 76 76" style="transform:rotate(-90deg);position:absolute;inset:0;">`,
    `<circle cx="38" cy="38" r="${r}" fill="none" stroke="#eef0f4" stroke-width="7"/>`,
    `<circle cx="38" cy="38" r="${r}" fill="none" stroke="${arcColor}" stroke-width="7" stroke-linecap="round"`,
    ` stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"/>`,
    `</svg>`,
    `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">`,
    `<span style="font-size:20pt;font-weight:800;color:#0f172a;line-height:1;">${score}</span>`,
    `<span style="font-size:7pt;font-weight:600;color:#94a3b8;letter-spacing:0.06em;">/100</span>`,
    `</div>`,
    `</div>`,
  ].join("")
}

export function buildIdeaPdfHtml(opts: IdeaPdfOpts): string {
  const meta = opts.verdict ? VERDICT_META[opts.verdict] : null
  const total = opts.sections.length

  const dateStr = opts.generatedAt.toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric",
  })

  // Font size for title — scale down for long idea names
  const titlePt = opts.ideaTitle.length > 80 ? "17pt"
    : opts.ideaTitle.length > 55 ? "20pt"
    : opts.ideaTitle.length > 35 ? "23pt"
    : "27pt"

  // Verdict callout — light document style (score ring + verdict badge + blurb)
  const verdictBlock = meta ? `
    <div style="border:0.75pt solid #e8e8f0;border-left:3pt solid #FF7A00;border-radius:8pt;padding:16pt 18pt;margin-bottom:22pt;background:#fdfdff;">
      <div style="display:flex;align-items:center;gap:18pt;">
        ${opts.verdictScore !== null ? scoreRingSvg(opts.verdictScore, meta.scoreColor) : ""}
        <div style="flex:1;min-width:0;">
          <div style="font-size:7pt;font-weight:800;letter-spacing:0.15em;text-transform:uppercase;color:#94a3b8;margin-bottom:6pt;">
            Verdict
          </div>
          <div style="display:inline-flex;align-items:center;background:${meta.badgeBg};border-radius:6pt;padding:6pt 13pt;">
            <span style="font-size:12.5pt;font-weight:800;letter-spacing:0.02em;text-transform:uppercase;color:${meta.badgeFg};">
              ${meta.label}
            </span>
          </div>
          ${opts.verdictBlurb ? `<p style="font-size:10.5pt;line-height:1.65;color:#475569;margin:10pt 0 0;">${esc(opts.verdictBlurb)}</p>` : ""}
        </div>
      </div>
    </div>
  ` : ""

  const roastHtml = opts.roastText ? `
    <div style="margin-bottom:16pt;">
      <div style="font-size:7pt;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#b91c1c;margin-bottom:6pt;">
        Honest Roast
      </div>
      <div style="background:#fef2f2;border:0.75pt solid #fecaca;border-radius:7pt;padding:12pt 14pt;font-size:10pt;line-height:1.65;color:#7f1d1d;">
        ${esc(opts.roastText).replace(/\n/g, "<br/>")}
      </div>
    </div>
  ` : ""

  // Build sections — continuous flow (NO forced page breaks). The document
  // reads as one e-book; the browser breaks pages naturally, and the section
  // header block is kept together so a heading never dangles at a page bottom.
  const sectionsHtml = opts.sections.map((s, i) => {
    const num = String(i + 1).padStart(2, "0")
    return `
<div style="margin-top:26pt;">
  <div style="display:flex;align-items:flex-start;gap:12pt;margin-bottom:12pt;padding-bottom:10pt;border-bottom:1pt solid #ececf2;break-after:avoid;page-break-after:avoid;">
    <div style="flex-shrink:0;display:flex;align-items:center;justify-content:center;width:26pt;height:26pt;border-radius:50%;background:#FF7A00;color:#ffffff;font-size:9.5pt;font-weight:800;line-height:1;margin-top:1pt;">
      ${num}
    </div>
    <div style="flex:1;min-width:0;">
      <div style="font-size:7pt;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#FF7A00;margin-bottom:3pt;">
        Phase ${s.phase}
      </div>
      <h2 style="font-size:16pt;font-weight:800;letter-spacing:-0.015em;color:#0f172a;margin:0;line-height:1.2;">
        ${esc(s.label)}
      </h2>
    </div>
  </div>
  <div class="section-body">
    ${renderSectionContent(s.sectionKey, s.content)}
  </div>
</div>`
  }).join("\n")

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${esc(opts.ideaTitle)} — Idea Validation Report</title>
<style>
  /* SINGLE CONTINUOUS PAGE via browser print. A script at the end measures
     the rendered height and sets @page size to exactly the document size, so
     the browser's "Save as PDF" produces ONE tall page — no A4 breaks, no page
     numbers. Rendered entirely by the browser's own print engine (no server
     Chromium), so it can never fail on a container Chromium/crashpad issue.
     @page margin is 0; the body supplies the reading margins. */
  @page { margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  /* On screen: soft desk backdrop with the white document centered + lifted —
     reads like a real premium document/PDF preview. In print: pure white, no
     shadow, no margin (the @page is sized to the body, so it's one clean page). */
  html {
    margin: 0; padding: 0;
    background: #eceef2;
  }
  body {
    margin: 32px auto; padding: 52px 60px 64px; width: 794px;
    background: #ffffff; color: #1a1a1f;
    border-radius: 5px;
    box-shadow: 0 8px 40px rgba(15, 23, 42, 0.12);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
    font-size: 10.5pt; line-height: 1.65;
  }
  @media print {
    html { background: #ffffff; }
    body { margin: 0; border-radius: 0; box-shadow: none; }
  }

  /* ── Content components (mirrors GenericJsonView) ── */
  .section-body { font-size: 10.5pt; line-height: 1.65; color: #374151; }
  .section-body p  { margin: 0 0 8pt; }
  .section-body strong { color: #1a1a1f; font-weight: 700; }

  h4.subhead {
    font-size: 10.5pt; font-weight: 700; color: #1a1a1f; letter-spacing: -0.005em;
    margin: 13pt 0 5pt; padding: 0;
  }
  .eyebrow {
    font-size: 7.5pt; font-weight: 700; color: #6b6b75;
    text-transform: uppercase; letter-spacing: 0.09em; margin: 0 0 4pt;
  }
  .pill {
    display: inline-block; padding: 2pt 8pt; border-radius: 99pt;
    font-size: 7.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
    background: #f0f0f4; color: #4a4a55; border: 0.5pt solid #d8d8df;
    margin-right: 4pt; margin-bottom: 2pt;
  }
  .pill-success { background: #ecfdf3; color: #15803d; border-color: #b9f1c6; }
  .pill-warn    { background: #fef6e7; color: #b45309; border-color: #fbe2a8; }
  .pill-error   { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }
  .pill-accent  { background: #fff1e0; color: #c25600; border-color: #ffd4a4; }
  .card {
    border: 0.75pt solid #e8e8f0; border-radius: 7pt; padding: 11pt 13pt;
    margin: 5pt 0; background: #fdfdff;
  }
  .card-row {
    display: flex; align-items: baseline; justify-content: space-between;
    gap: 8pt; margin-bottom: 4pt; flex-wrap: wrap;
  }
  .card-num { font-size: 8.5pt; font-weight: 800; color: #FF7A00; min-width: 16pt; }
  .card-title { font-size: 10.5pt; font-weight: 700; color: #1a1a1f; flex: 1; min-width: 0; }
  .card-lead { font-size: 9.5pt; color: #4a4a55; line-height: 1.55; margin: 4pt 0 0; padding-left: 20pt; }
  .field-grid { margin-top: 5pt; padding-left: 20pt; }
  .field-row {
    display: grid; grid-template-columns: 90pt 1fr; gap: 5pt 10pt;
    margin: 3pt 0; align-items: baseline;
  }
  .field-label { font-size: 7.5pt; font-weight: 700; color: #6b6b75; text-transform: uppercase; letter-spacing: 0.07em; padding-top: 1pt; }
  .field-val { font-size: 9.5pt; color: #1a1a1f; line-height: 1.5; }
  .field-val-num { font-size: 13pt; font-weight: 800; color: #1a1a1f; }
  .chip-list { display: flex; flex-wrap: wrap; gap: 4pt; margin: 4pt 0; }
  .chip {
    display: inline-block; padding: 2.5pt 8pt; border-radius: 99pt;
    background: #fff5ec; color: #c25600; border: 0.5pt solid #ffd4a4;
    font-size: 8.5pt; font-weight: 500;
  }
  .panel { background: #f9f9fb; border: 0.5pt solid #e8e8f0; border-radius: 6pt; padding: 9pt 11pt; margin: 7pt 0; }
  .ext-link { color: #c25600; text-decoration: none; font-weight: 600; font-size: 9pt; word-break: break-all; }
  .kv { display: grid; grid-template-columns: 120pt 1fr; gap: 4pt 10pt; margin: 5pt 0; }
  .kv-label { font-size: 8pt; font-weight: 700; color: #6b6b75; text-transform: uppercase; letter-spacing: 0.05em; padding-top: 1pt; }
  .kv-val { font-size: 10pt; color: #2a2a2f; }
  ul.tight { margin: 5pt 0 5pt 14pt; padding: 0; }
  ul.tight li { margin: 2.5pt 0; line-height: 1.55; }
  pre.json {
    background: #f8f8fa; padding: 9pt; border-radius: 5pt;
    font-family: "SF Mono", Menlo, monospace; font-size: 8.5pt; line-height: 1.5;
    white-space: pre-wrap; word-break: break-word;
  }
</style>
</head>
<body>

<!-- ════ HEADER ══════════════════════════════════════════════════════ -->
<div style="margin-bottom:20pt;">
  <div style="width:34pt;height:3pt;background:#FF7A00;margin-bottom:14pt;"></div>
  <div style="font-size:8.5pt;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:#FF7A00;margin-bottom:8pt;">
    Idea Validation Report
  </div>
  <h1 style="font-size:${titlePt};font-weight:800;line-height:1.15;letter-spacing:-0.025em;color:#0f172a;margin:0 0 8pt;">
    ${esc(opts.ideaTitle)}
  </h1>
  <p style="font-size:9.5pt;color:#94a3b8;margin:0;">
    Generated ${dateStr} &nbsp;·&nbsp; ${total} section${total !== 1 ? "s" : ""} &nbsp;·&nbsp; PlanMySaaS.com
  </p>
  <div style="height:2pt;background:#0f172a;margin-top:16pt;"></div>
</div>

<!-- ════ VERDICT ═════════════════════════════════════════════════════ -->
${verdictBlock}

<!-- ════ THE IDEA ════════════════════════════════════════════════════ -->
<div style="margin-bottom:${opts.roastText ? "16pt" : "6pt"};break-inside:avoid;page-break-inside:avoid;">
  <div style="font-size:7pt;font-weight:800;letter-spacing:0.15em;text-transform:uppercase;color:#94a3b8;margin-bottom:6pt;">
    The Idea
  </div>
  <div style="background:#f8fafc;border:0.75pt solid #e2e8f0;border-radius:7pt;padding:12pt 14pt;font-size:10pt;line-height:1.7;color:#334155;">
    ${esc(opts.rawInput).replace(/\n/g, "<br/>")}
  </div>
</div>

<!-- ════ ROAST ═══════════════════════════════════════════════════════ -->
${roastHtml}

<!-- ════ SECTIONS (continuous) ═══════════════════════════════════════ -->
${sectionsHtml}

<script>
// Single continuous page: measure the rendered document, set the print page
// size to match exactly, then open the print dialog (Save as PDF). One tall
// page, no breaks — all in the browser, no server render.
(function () {
  function toPdf() {
    var h = Math.ceil(document.body.getBoundingClientRect().height);
    var st = document.createElement('style');
    st.appendChild(document.createTextNode('@page { size: 794px ' + h + 'px; margin: 0; }'));
    document.head.appendChild(st);
    setTimeout(function () { window.focus(); window.print(); }, 150);
  }
  if (document.readyState === 'complete') setTimeout(toPdf, 300);
  else window.addEventListener('load', function () { setTimeout(toPdf, 300); });
})();
</script>
</body>
</html>`
}

// ─── Section renderers (PDF-friendly inline) ───────────────────────────────

/** Walks common content shapes and emits clean HTML. Falls back to JSON. */
function renderSectionContent(key: string, content: unknown): string {
  if (!content || typeof content !== "object") return jsonFallback(content)
  const obj = content as Record<string, unknown>

  // Verdict
  if (key === "quick-verdict" || key === "verdict") {
    const lines: string[] = []
    if (typeof obj.blurb === "string") lines.push(`<p>${esc(obj.blurb)}</p>`)
    lines.push(kvList([
      ["Verdict",   String(obj.verdict ?? "")],
      ["Score",     obj.score !== undefined ? String(obj.score) : ""],
      ["Confidence", String(obj.confidence ?? "")],
    ]))
    if (Array.isArray(obj.topThreeStrengths)) lines.push(`<h4>Top strengths</h4>${ul(obj.topThreeStrengths as unknown[])}`)
    if (Array.isArray(obj.topThreeRisks))     lines.push(`<h4>Top risks</h4>${ul(obj.topThreeRisks as unknown[])}`)
    if (typeof obj.recommendedNextActionThisWeek === "string") {
      lines.push(`<h4>Action this week</h4><p>${esc(obj.recommendedNextActionThisWeek)}</p>`)
    }
    return lines.join("\n")
  }

  // Roast
  if (key === "roast") {
    const lines: string[] = []
    if (typeof obj.text === "string") lines.push(`<p>${esc(obj.text).replace(/\n/g, "<br/>")}</p>`)
    if (Array.isArray(obj.brutalPoints) && obj.brutalPoints.length) {
      lines.push(`<h4>Specific punches</h4><ul class="tight">`)
      for (const p of obj.brutalPoints as Array<Record<string, unknown>>) {
        lines.push(`<li>${esc(String(p.point ?? ""))}${p.citedSection ? ` <em style="color:#6b6b75">(${esc(String(p.citedSection))})</em>` : ""}</li>`)
      }
      lines.push(`</ul>`)
    }
    return lines.join("\n")
  }

  // Executive Summary
  if (key === "executive-summary") {
    const lines: string[] = []
    if (typeof obj.elevatorPitch === "string") lines.push(`<p><strong>${esc(obj.elevatorPitch)}</strong></p>`)
    const n = obj.narrative as Record<string, unknown> | undefined
    if (n && typeof n === "object") {
      if (typeof n.problemAndMarket === "string")        lines.push(`<p>${esc(n.problemAndMarket)}</p>`)
      if (typeof n.productAndEdge === "string")          lines.push(`<p>${esc(n.productAndEdge)}</p>`)
      if (typeof n.economicsAndGoToMarket === "string")  lines.push(`<p>${esc(n.economicsAndGoToMarket)}</p>`)
      if (typeof n.risksAndNext === "string")            lines.push(`<p>${esc(n.risksAndNext)}</p>`)
    }
    if (obj.keyMetrics && typeof obj.keyMetrics === "object") {
      const km = obj.keyMetrics as Record<string, unknown>
      const rows = Object.entries(km).filter(([, v]) => typeof v === "string" && v).map(([k, v]) => [labelize(k), v as string] as [string, string])
      if (rows.length) lines.push(`<h4>Key metrics</h4>${kvList(rows)}`)
    }
    if (Array.isArray(obj.flagsForDiligence) && obj.flagsForDiligence.length) {
      lines.push(`<h4>Diligence flags</h4>${ul(obj.flagsForDiligence as unknown[])}`)
    }
    return lines.join("\n")
  }

  // ── Premium walker (mirrors React GenericJsonView; 2026-05-25) ─────────
  // Replaces the JSON-dump fallback. Auto-detects meta-pill keys, headline
  // + lead + badges per object item, primitives → labeled rows, nested
  // objects → panels, arrays of objects → numbered cards, arrays of
  // primitives → chip lists. NO RAW JSON in output for any section.
  return renderWalker(obj, 0)
}

// ── Premium HTML walker (2026-05-25) ────────────────────────────────────

const META_KEYS = ["_meta", "confidence", "verdict", "overall", "composite", "patternRead", "thesisStrength", "strength", "severity", "tier", "swotPosition", "compositeBand", "industryRead", "band", "feasibility", "seoViability", "inboundFriction", "outboundMoat", "dataConfidence"]
const HEADLINE_KEYS = ["name", "title", "label", "company", "shift", "dependency", "surface", "source", "feature", "channel", "risk", "experiment", "gap", "pattern", "industry", "keyword", "headline"]
const LEAD_KEYS = ["oneLiner", "description", "summary", "metric", "lesson", "evidence", "bet", "parallel", "exitPain", "unlocks", "interpretation", "rationale", "why", "blurb", "statement", "snapshot", "thesis", "takeaway", "narrative", "reasoning"]
const BADGE_KEYS = ["status", "tier", "severity", "strength", "trend", "outcome", "category", "stage", "intent"]

function renderWalker(obj: Record<string, unknown>, depth: number): string {
  const metaPills: string[] = []
  const fields: Array<[string, unknown]> = []
  for (const [k, v] of Object.entries(obj)) {
    if (META_KEYS.includes(k) && isPrimitive(v)) {
      metaPills.push(renderPill(k, String(v)))
    } else {
      fields.push([k, v])
    }
  }
  const out: string[] = []
  if (metaPills.length > 0) {
    out.push(`<div style="margin-bottom: 10pt;">${metaPills.join("")}</div>`)
  }
  for (const [k, v] of fields) {
    out.push(renderField(k, v, depth))
  }
  return out.join("\n")
}

function renderField(key: string, value: unknown, depth: number): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "string" && value.trim().length === 0) return ""
  if (Array.isArray(value) && value.length === 0) return ""

  if (isPrimitive(value)) return renderPrimitiveRow(key, value)
  if (Array.isArray(value)) return renderArray(key, value, depth)
  if (typeof value === "object") {
    return renderNestedObject(key, value as Record<string, unknown>, depth)
  }
  return ""
}

function renderPrimitiveRow(key: string, value: unknown): string {
  const str = String(value)
  const isUrl = typeof value === "string" && /^https?:\/\//.test(value)
  const isLongText = str.length > 120
  if (isUrl) {
    return `<div class="panel"><div class="eyebrow">${esc(labelize(key))}</div><a class="ext-link" href="${esc(str)}">${esc(str)}</a></div>`
  }
  if (isLongText) {
    return `<div class="panel"><div class="eyebrow">${esc(labelize(key))}</div><p style="margin: 0; font-size: 10pt; color: #1a1a1f; line-height: 1.6;">${esc(str)}</p></div>`
  }
  const valClass = typeof value === "number" ? "field-val-num" : "field-val"
  const shown = typeof value === "number" ? fmtNum(value) : str
  return `<div class="field-row"><div class="field-label">${esc(labelize(key))}</div><div class="${valClass}">${esc(shown)}</div></div>`
}

function renderArray(key: string, arr: unknown[], depth: number): string {
  const allPrimitive = arr.every(isPrimitive)
  if (allPrimitive) {
    return `<div style="margin-top: 10pt;"><h4 class="subhead">${esc(labelize(key))} <span style="font-weight:500;color:#6b6b75;">· ${arr.length}</span></h4><div class="chip-list">${arr.map((v) => `<span class="chip">${esc(String(v))}</span>`).join("")}</div></div>`
  }
  return `<div style="margin-top: 10pt;"><h4 class="subhead">${esc(labelize(key))} <span style="font-weight:500;color:#6b6b75;">· ${arr.length}</span></h4>${arr.map((item, idx) => isPrimitive(item) ? renderPrimitiveItem(item, idx) : renderObjectItem(item as Record<string, unknown>, idx, depth + 1)).join("")}</div>`
}

function renderPrimitiveItem(value: unknown, idx: number): string {
  return `<div class="card"><div class="card-row"><span class="card-num">${idx + 1}</span><span class="card-title">${esc(String(value))}</span></div></div>`
}

function renderObjectItem(obj: Record<string, unknown>, idx: number, depth: number): string {
  let headline: string | null = null
  let headlineKey: string | null = null
  for (const key of HEADLINE_KEYS) {
    const v = obj[key]
    if (typeof v === "string" && v.trim().length > 0) { headline = v; headlineKey = key; break }
  }
  let lead: string | null = null
  let leadKey: string | null = null
  if (headline) {
    for (const key of LEAD_KEYS) {
      const v = obj[key]
      if (typeof v === "string" && v.trim().length > 0 && v !== headline) { lead = v; leadKey = key; break }
    }
  }
  const badges: Array<{ key: string; value: string }> = []
  for (const k of BADGE_KEYS) {
    const v = obj[k]
    if (typeof v === "string" && v.trim().length > 0) badges.push({ key: k, value: v })
  }
  const rendered = new Set<string>([
    ...(headlineKey ? [headlineKey] : []),
    ...(leadKey ? [leadKey] : []),
    ...badges.map((b) => b.key),
  ])
  const rest = Object.entries(obj).filter(([k, v]) =>
    !rendered.has(k) && v !== null && v !== undefined &&
    (typeof v !== "string" || v.trim().length > 0) &&
    (!Array.isArray(v) || v.length > 0))
  const restHtml = rest.length > 0
    ? `<div class="field-grid">${rest.map(([k, v]) => renderSubField(k, v, depth + 1)).join("")}</div>`
    : ""
  return `<div class="card"><div class="card-row"><span class="card-num">${idx + 1}</span>${headline ? `<span class="card-title">${esc(headline)}</span>` : `<span class="eyebrow" style="margin:0;">Item ${idx + 1}</span>`}<span>${badges.map((b) => renderPill(b.key, b.value)).join("")}</span></div>${lead ? `<p class="card-lead">${esc(lead)}</p>` : ""}${restHtml}</div>`
}

function renderNestedObject(key: string, obj: Record<string, unknown>, depth: number): string {
  if (Object.keys(obj).length === 0) return ""
  return `<div style="margin-top: 10pt;"><h4 class="subhead">${esc(labelize(key))}</h4><div class="panel">${Object.entries(obj).map(([k, v]) => renderSubField(k, v, depth + 1)).join("")}</div></div>`
}

function renderSubField(key: string, value: unknown, depth: number): string {
  if (value === null || value === undefined) return ""
  if (isPrimitive(value)) {
    const str = String(value)
    const isUrl = typeof value === "string" && /^https?:\/\//.test(value)
    const isLong = str.length > 80
    if (isLong) return `<div style="margin: 6pt 0;"><div class="field-label">${esc(labelize(key))}</div><div class="field-val" style="margin-top: 3pt;">${esc(str)}</div></div>`
    if (isUrl) return `<div class="field-row"><div class="field-label">${esc(labelize(key))}</div><div><a class="ext-link" href="${esc(str)}">${esc(str)}</a></div></div>`
    const valClass = typeof value === "number" ? "field-val-num" : "field-val"
    const shown = typeof value === "number" ? fmtNum(value) : str
    return `<div class="field-row"><div class="field-label">${esc(labelize(key))}</div><div class="${valClass}">${esc(shown)}</div></div>`
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return ""
    if (value.every(isPrimitive)) {
      return `<div style="margin: 8pt 0;"><div class="eyebrow" style="margin-bottom: 4pt;">${esc(labelize(key))}</div><div class="chip-list">${value.map((v) => `<span class="chip">${esc(String(v))}</span>`).join("")}</div></div>`
    }
    return renderArray(key, value, depth + 1)
  }
  if (typeof value === "object") {
    return renderNestedObject(key, value as Record<string, unknown>, depth + 1)
  }
  return ""
}

function renderPill(key: string, value: string): string {
  const tone = toneForValue(value)
  const cls = tone === "success" ? "pill pill-success"
    : tone === "warn"  ? "pill pill-warn"
    : tone === "error" ? "pill pill-error"
    : tone === "accent" ? "pill pill-accent"
    : "pill"
  return `<span class="${cls}"><span style="opacity:0.7;font-weight:600;margin-right:4pt;">${esc(labelize(key))}</span>${esc(value)}</span>`
}

function toneForValue(v: string): "success" | "warn" | "error" | "accent" | "neutral" {
  const s = v.toLowerCase()
  if (/build_now|strong|growing|succeeded|likely-clear|clear|pulling|live|active|high|favourable|major_upgrade|registered|attractive/.test(s)) return "success"
  if (/build_with_pivot|moderate|watch-out|stirring|mixed|incremental|pending|medium|likely-conflict|warn|caution|stretched|elevated/.test(s)) return "warn"
  if (/reconsider|do_not_build|failed|cancelled|abandoned|blocker|declining|cautionary|do_not|absent|low|sunset|expired|dead|fragile|concerning|hostile|founder-defining/.test(s)) return "error"
  if (/recommended|primary|do_now|first|verdict|accent/.test(s)) return "accent"
  return "neutral"
}

function isPrimitive(v: unknown): v is string | number | boolean {
  return v === null || ["string", "number", "boolean"].includes(typeof v)
}

function ul(items: unknown[]): string {
  return `<ul class="tight">${items.map((i) => `<li>${esc(String(i))}</li>`).join("")}</ul>`
}

function kvList(rows: Array<[string, string]>): string {
  return `<div class="kv">${rows.filter(([, v]) => v).map(([k, v]) => `<div class="kv-label">${esc(k)}</div><div class="kv-val">${esc(v)}</div>`).join("")}</div>`
}

const ACRONYMS = new Set([
  "tam", "sam", "som", "cac", "ltv", "arpu", "mrr", "arr", "seo", "sem",
  "pmf", "jtbd", "kpi", "roi", "gtm", "icp", "b2b", "b2c", "saas", "api",
  "ui", "ux", "url", "id", "faq", "nps", "cagr", "tco", "poc", "mvp",
  "usp", "swot", "ip", "gdpr", "hipaa", "sso", "scim", "cpc", "cpm", "ctr",
])
function labelize(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
}

/** Human-friendly number: big values → K/M/B/T; years + small counts unchanged. */
function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return String(n)
  const abs = Math.abs(n)
  if (Number.isInteger(n) && abs < 10000) return String(n)  // years, scores, counts
  const trim = (v: number, suffix: string) => `${v.toFixed(1).replace(/\.0$/, "")}${suffix}`
  if (abs >= 1e12) return trim(n / 1e12, "T")
  if (abs >= 1e9)  return trim(n / 1e9, "B")
  if (abs >= 1e6)  return trim(n / 1e6, "M")
  if (abs >= 1e4)  return trim(n / 1e3, "K")
  return n.toLocaleString("en-US")
}

function jsonFallback(content: unknown): string {
  return `<pre class="json">${esc(JSON.stringify(content, null, 2))}</pre>`
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}
