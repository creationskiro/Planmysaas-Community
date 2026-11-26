import { BOT_USER_AGENT } from "@/lib/edition"
/**
 * Fetch an official documentation page and reduce it to readable text.
 *
 * Read on our server, not by the model, so what the model reasons over is
 * exactly what the page says. Failures (moved page, JS-only page, timeout)
 * are returned as ok:false — research then relies on searching the service's
 * official domains instead.
 */

const MAX_CHARS_PER_PAGE = 18_000

/** HTML → plain text: drop scripts, styles, navigation chrome and tags. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n\s*\n\s*/g, "\n")
    .trim()
}

// ── developer.apple.com ──────────────────────────────────────────────────────
//
// Apple's documentation and Human Interface Guidelines are rendered in the
// browser: the HTML is a ~18 KB shell with almost no text, so a plain fetch
// reads nothing. The same page is published as JSON under /tutorials/data/,
// which is what the page itself loads. Read that instead.

/** The JSON twin of an Apple documentation / HIG page, or null for any other URL. */
export function appleDocDataUrl(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.hostname !== "developer.apple.com") return null
    const m = u.pathname.match(/^\/(documentation|design\/human-interface-guidelines)\/(.+?)\/?$/)
    if (!m) return null
    return `https://developer.apple.com/tutorials/data/${m[1]}/${m[2].toLowerCase()}.json`
  } catch {
    return null
  }
}

interface AppleNode {
  type?: string; text?: string; code?: string; identifier?: string; title?: string; name?: string; style?: string
  inlineContent?: AppleNode[]; content?: AppleNode[]; items?: AppleNode[]; columns?: AppleNode[]; tabs?: AppleNode[]
  metadata?: { title?: string }; abstract?: AppleNode[]; primaryContentSections?: AppleNode[]
  references?: Record<string, AppleNode>
}

/** Apple's documentation JSON → plain text: headings, paragraphs, lists, asides. */
export function appleDocJsonToText(doc: AppleNode): string {
  const refs: Record<string, AppleNode> = doc?.references ?? {}
  const inline = (nodes: AppleNode[] | undefined): string => (nodes ?? []).map(n => {
    if (n.type === "text") return n.text ?? ""
    if (n.type === "codeVoice") return n.code ?? ""
    if (n.type === "reference") return (n.identifier && refs[n.identifier]?.title) || ""
    return n.inlineContent ? inline(n.inlineContent) : ""
  }).join("")
  const out: string[] = []
  const walk = (node: unknown): void => {
    if (!node) return
    if (Array.isArray(node)) { node.forEach(walk); return }
    const n = node as AppleNode
    if (n.type === "heading") out.push(`\n${n.text ?? ""}`)
    else if (n.type === "paragraph") out.push(inline(n.inlineContent))
    else if (n.type === "unorderedList" || n.type === "orderedList") {
      for (const item of n.items ?? []) out.push(`- ${(item.content ?? []).map(c => inline(c.inlineContent)).join(" ")}`)
    } else if (n.type === "aside") out.push(`${n.name ?? n.style ?? "Note"}: ${(n.content ?? []).map(c => inline(c.inlineContent)).join(" ")}`)
    else if (n.type === "row") (n.columns ?? []).forEach(c => walk(c.content))
    else if (n.type === "tabNavigator") (n.tabs ?? []).forEach(t => { out.push(`[${t.title}]`); walk(t.content) })
    else if (n.content) walk(n.content)
  }
  out.push(doc?.metadata?.title ?? "", inline(doc?.abstract))
  for (const section of doc?.primaryContentSections ?? []) walk(section.content)
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

async function fetchAppleDoc(url: string, dataUrl: string, timeoutMs: number): Promise<FetchedDoc | null> {
  try {
    const res = await fetch(dataUrl, { redirect: "follow", signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) return null
    const text = appleDocJsonToText(await res.json() as AppleNode).slice(0, MAX_CHARS_PER_PAGE)
    return text.length > 400 ? { url, ok: true, text } : null
  } catch {
    return null
  }
}

export interface FetchedDoc {
  url:  string
  ok:   boolean
  text: string
}

export async function fetchDocText(url: string, timeoutMs = 12_000): Promise<FetchedDoc> {
  const appleData = appleDocDataUrl(url)
  if (appleData) {
    const doc = await fetchAppleDoc(url, appleData, timeoutMs)
    if (doc) return doc
  }
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal:   AbortSignal.timeout(timeoutMs),
      headers:  {
        "User-Agent": BOT_USER_AGENT,
        "Accept":     "text/html,text/plain;q=0.9,*/*;q=0.5",
      },
    })
    if (!res.ok) return { url, ok: false, text: "" }
    const type = res.headers.get("content-type") ?? ""
    if (!/text\/(html|plain)|application\/xhtml/i.test(type)) return { url, ok: false, text: "" }
    const raw = await res.text()
    const text = (type.includes("html") ? htmlToText(raw) : raw.trim()).slice(0, MAX_CHARS_PER_PAGE)
    // A JS-rendered shell yields almost nothing — treat it as unread.
    return { url, ok: text.length > 400, text }
  } catch {
    return { url, ok: false, text: "" }
  }
}
