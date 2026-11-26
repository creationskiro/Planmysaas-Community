"use client"
import { useEffect, useState } from "react"
import { X, GitCompare, Loader2 } from "lucide-react"

// Line-level LCS diff — good enough for prose. Returns an array of
// { op: '=' | '-' | '+', text }.
function diffLines(a: string, b: string) {
  const A = a.split("\n"), B = b.split("\n")
  const m = A.length, n = B.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const out: { op: "=" | "-" | "+"; text: string }[] = []
  let i = 0, j = 0
  while (i < m && j < n) {
    if (A[i] === B[j]) { out.push({ op: "=", text: A[i] }); i++; j++ }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ op: "-", text: A[i] }); i++ }
    else { out.push({ op: "+", text: B[j] }); j++ }
  }
  while (i < m) { out.push({ op: "-", text: A[i++] }) }
  while (j < n) { out.push({ op: "+", text: B[j++] }) }
  return out
}

export function DiffModal({
  projectId, docId, onClose,
}: { projectId: string; docId: string; onClose: () => void }) {
  const [data, setData] = useState<{ source: any; polished: any } | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}/documentation/${docId}/diff`)
        if (!res.ok) {
          const e = await res.json().catch(() => ({}))
          setErr(e?.error ?? `Load failed (${res.status})`)
          return
        }
        setData(await res.json())
      } catch (e: any) { setErr(e?.message ?? "Load failed") }
    })()
  }, [projectId, docId])

  // Match sections by title (fall back to order)
  const pairs = (() => {
    if (!data) return []
    const src: any[] = data.source.sections ?? []
    const pol: any[] = data.polished.sections ?? []
    const srcByTitle = new Map(src.map((s) => [s.title?.toLowerCase(), s]))
    const used = new Set<string>()
    const list: { before: any; after: any }[] = []
    for (const p of pol) {
      const key = p.title?.toLowerCase()
      const b = (key && srcByTitle.get(key)) || src[list.length] || null
      if (b) used.add(b.id)
      list.push({ before: b, after: p })
    }
    for (const s of src) if (!used.has(s.id)) list.push({ before: s, after: null })
    return list
  })()

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 100,
        display: "flex", alignItems: "stretch", justifyContent: "center", padding: 0,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--card)", width: "100%", maxWidth: 1200,
          display: "flex", flexDirection: "column", borderRadius: 0,
        }}
      >
        <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <GitCompare style={{ width: 16, height: 16, color: "#FF7A00" }} />
            <div>
              <p style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)" }}>Compare Polish Changes</p>
              {data && <p style={{ fontSize: 11, color: "var(--muted-fg)" }}>{data.source.versionTag} → {data.polished.versionTag}</p>}
            </div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)" }}>
            <X style={{ width: 18, height: 18 }} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: 20, background: "var(--bg)" }}>
          {err && <p style={{ fontSize: 13, color: "#dc2626", textAlign: "center", padding: 40 }}>{err}</p>}
          {!data && !err && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 40, gap: 8 }}>
              <Loader2 className="animate-spin" style={{ width: 16, height: 16, color: "var(--muted-fg)" }} />
              <span style={{ fontSize: 13, color: "var(--muted-fg)" }}>Loading diff…</span>
            </div>
          )}

          {data && pairs.map((pair, idx) => (
            <div key={idx} style={{ marginBottom: 20, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
              <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)", background: "var(--muted)" }}>
                <p style={{ fontSize: 12, fontWeight: 700, color: "var(--fg)" }}>
                  {pair.after?.title ?? pair.before?.title ?? `Section ${idx + 1}`}
                  {!pair.before && <span style={{ color: "#16a34a", marginLeft: 8, fontSize: 10, fontWeight: 700 }}>NEW</span>}
                  {!pair.after && <span style={{ color: "#dc2626", marginLeft: 8, fontSize: 10, fontWeight: 700 }}>REMOVED</span>}
                </p>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", fontSize: 12.5, fontFamily: "'Inter', system-ui, sans-serif" }}>
                <div style={{ padding: "12px 14px", borderRight: "1px solid var(--border)", background: "var(--bg)" }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Before · {data.source.versionTag}</p>
                  {renderDiff(pair.before?.content ?? "", pair.after?.content ?? "", "before")}
                </div>
                <div style={{ padding: "12px 14px", background: "var(--bg)" }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>After · {data.polished.versionTag}</p>
                  {renderDiff(pair.before?.content ?? "", pair.after?.content ?? "", "after")}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function renderDiff(before: string, after: string, side: "before" | "after") {
  const ops = diffLines(before, after)
  const filtered = ops.filter((o) => side === "before" ? o.op !== "+" : o.op !== "-")
  return (
    <div>
      {filtered.map((o, i) => {
        const bg = o.op === "-" ? "#fee2e2" : o.op === "+" ? "#dcfce7" : "transparent"
        const color = o.op === "-" ? "#991b1b" : o.op === "+" ? "#166534" : "var(--fg)"
        const prefix = o.op === "-" ? "− " : o.op === "+" ? "+ " : "  "
        return (
          <div
            key={i}
            style={{
              padding: "2px 6px", background: bg, color, lineHeight: 1.6,
              whiteSpace: "pre-wrap", wordBreak: "break-word", borderRadius: 2,
              fontFamily: o.op === "=" ? "'Inter', system-ui, sans-serif" : "inherit",
            }}
          >
            {prefix}{o.text || " "}
          </div>
        )
      })}
    </div>
  )
}
