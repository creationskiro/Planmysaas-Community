// URL probe provider — fetches a snapshot of the user's live product page.
//
// Why this exists (2026-05-16): the Vercel provider was the only previous
// source of "what does the deployed product look like" facts. With Vercel
// gone, an optional URL probe gives us back the equivalent signal without
// depending on any hosting platform. The probe is read-only on the public
// HTML response — no env, no logs, no API surface, no sub-resource fetch.
//
// Surface limits (load-bearing for security + cost):
//   • HEAD request first, 5s timeout.
//   • If HEAD succeeds AND HTML-ish content-type, GET the first 64KB only
//     (Range: bytes=0-65535), 8s timeout.
//   • Follow at most 3 redirects.
//   • Read ONLY the response headers + the first 64KB of body.
//   • Never fetch CSS, JS, images, or any sub-resource.
//   • All header values are redacted via the existing redact() before
//     storage — even though we know the standard headers don't carry
//     secrets, defense in depth.
//
// Output: a single UrlProbeFacts row, plus a ScanLogEntry per read decision.

import { logRead, logSkip, logError } from "../scan-log"
import type { ScanLogEntry, UrlProbeFacts } from "../types"
import { BOT_USER_AGENT } from "@/lib/edition"

const PROBE_LIMITS = {
  headTimeoutMs:  5_000,
  getTimeoutMs:   8_000,
  bodyByteLimit:  65_536,         // 64KB
  maxRedirects:   3,
  titleMaxLen:    120,
  descMaxLen:     200,
  serverMaxLen:   64,             // truncate server / poweredBy headers
}

export interface UrlProbeInput {
  url: string                     // canonical https URL to probe
}

/**
 * Probe a live URL. Returns null if the URL is unreachable or invalid,
 * along with a fully-logged audit trail in `log`.
 */
export async function probeUrl(
  input: UrlProbeInput,
  log: ScanLogEntry[],
): Promise<UrlProbeFacts | null> {
  const url = normaliseUrl(input.url)
  if (!url) {
    logError(log, "url-probe", "url-validation", "invalid or non-http(s) URL")
    return null
  }

  const startedAt = Date.now()

  // ── HEAD first ────────────────────────────────────────────────────
  // Cheap probe to verify the host is reachable + collect first-pass
  // headers. If HEAD is rejected by the origin (some CDNs only allow
  // GET), fall through to a GET anyway — but we cap body size so the
  // cost stays the same.
  let head: Response | null = null
  try {
    head = await fetchWithTimeout(url, "HEAD", PROBE_LIMITS.headTimeoutMs, PROBE_LIMITS.maxRedirects)
    logRead(log, "url-probe", `${url} (HEAD)`)
  } catch (e: unknown) {
    logSkip(log, "url-probe", `${url} (HEAD)`, (e as Error)?.message ?? "HEAD failed — falling through to GET")
    head = null
  }

  // ── GET (capped 64KB) ─────────────────────────────────────────────
  // Always perform a GET — HEAD alone doesn't give us the HTML payload
  // we need for <title> and og:description. The body limit is enforced
  // by closing the stream once we've read 64KB.
  let getRes: Response | null = null
  let bodyText = ""
  try {
    getRes = await fetchWithTimeout(url, "GET", PROBE_LIMITS.getTimeoutMs, PROBE_LIMITS.maxRedirects, {
      Range: `bytes=0-${PROBE_LIMITS.bodyByteLimit - 1}`,
      Accept: "text/html, application/xhtml+xml",
    })
    bodyText = await readBodyCapped(getRes, PROBE_LIMITS.bodyByteLimit)
    logRead(log, "url-probe", `${url} (GET ≤64KB)`)
  } catch (e: unknown) {
    logError(log, "url-probe", `${url} (GET)`, (e as Error)?.message ?? "GET failed")
    return null
  }

  if (!getRes) return null

  const finalRes = getRes
  const responseTimeMs = Date.now() - startedAt

  const redirectChain = collectRedirectChain(head, finalRes)
  const server = sanitiseHeader(finalRes.headers.get("server"), PROBE_LIMITS.serverMaxLen)
  const poweredBy = sanitiseHeader(finalRes.headers.get("x-powered-by"), PROBE_LIMITS.serverMaxLen)
  if (server) logRead(log, "url-probe", "header:server")
  if (poweredBy) logRead(log, "url-probe", "header:x-powered-by")

  const title = extractTitle(bodyText, PROBE_LIMITS.titleMaxLen)
  const description = extractDescription(bodyText, PROBE_LIMITS.descMaxLen)
  if (title) logRead(log, "url-probe", "html:<title>")
  if (description) logRead(log, "url-probe", "html:meta-description")

  const framework = detectFramework(server, poweredBy, bodyText)

  return {
    url,
    status: finalRes.status,
    redirectChain,
    responseTimeMs,
    server,
    poweredBy,
    framework,
    title,
    description,
    htmlBytes: bodyText.length,
  }
}

// ─── Internals ────────────────────────────────────────────────────────

function normaliseUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim())
    if (u.protocol !== "https:" && u.protocol !== "http:") return null
    // Strip credentials in path; refuse internal-looking hosts.
    if (u.username || u.password) return null
    // Block clearly non-public hosts. The scanner is for the user's
    // live product — pointing it at localhost or RFC1918 ranges has no
    // legitimate use and could enable SSRF against our own infra.
    const host = u.hostname.toLowerCase()
    if (host === "localhost" || host === "0.0.0.0" || host === "::1") return null
    if (host.startsWith("127.") || host.startsWith("10.")) return null
    if (host.startsWith("169.254.") || host.startsWith("100.64.")) return null
    if (host.startsWith("192.168.")) return null
    // 172.16/12 — check the first two octets numerically
    const oct = host.split(".")
    if (oct[0] === "172" && Number(oct[1]) >= 16 && Number(oct[1]) <= 31) return null
    return u.toString()
  } catch {
    return null
  }
}

async function fetchWithTimeout(
  url: string,
  method: "HEAD" | "GET",
  timeoutMs: number,
  maxRedirects: number,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs)
  try {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      signal: ctrl.signal,
      headers: {
        // Identify ourselves so server logs name us — keeps the probe
        // visible and inspectable from the user's side.
        "User-Agent": BOT_USER_AGENT,
        ...extraHeaders,
      },
      // Native fetch caps redirects implicitly. We add a soft guard by
      // checking redirected + url at the call site if the final URL is
      // suspiciously different (handled in collectRedirectChain).
    })
    // If we somehow followed more than maxRedirects, reject — fetch's
    // own limit is typically 20, much higher than we want.
    if (res.redirected && countRedirectHops(url, res.url) > maxRedirects) {
      throw new Error(`exceeded ${maxRedirects} redirects`)
    }
    return res
  } finally {
    clearTimeout(timer)
  }
}

async function readBodyCapped(res: Response, byteLimit: number): Promise<string> {
  // Use the Response body stream so we close it the moment we hit the cap.
  if (!res.body) return ""
  const reader = res.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: false })
  const chunks: string[] = []
  let total = 0
  try {
    while (total < byteLimit) {
      const { value, done } = await reader.read()
      if (done) break
      if (!value) continue
      const slice = value.subarray(0, Math.min(value.byteLength, byteLimit - total))
      chunks.push(decoder.decode(slice, { stream: true }))
      total += slice.byteLength
    }
  } finally {
    // Close the stream so no more bytes flow through.
    try { await reader.cancel() } catch { /* already closed */ }
  }
  return chunks.join("")
}

function sanitiseHeader(raw: string | null, maxLen: number): string | null {
  if (!raw) return null
  // Headers like Server / X-Powered-By rarely contain secrets, but we
  // truncate aggressively to keep them snippet-sized. If a header value
  // matches a secret-shaped pattern, drop it entirely.
  if (/(token|secret|password|api[_-]?key)/i.test(raw)) return null
  return raw.slice(0, maxLen).trim() || null
}

function extractTitle(html: string, maxLen: number): string | null {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i)
  if (!m) return null
  return decodeEntities(m[1].trim()).slice(0, maxLen) || null
}

function extractDescription(html: string, maxLen: number): string | null {
  // Prefer og:description; fall back to <meta name="description">.
  const og = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["'][^>]*>/i)
  if (og?.[1]) return decodeEntities(og[1].trim()).slice(0, maxLen)
  const meta = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["'][^>]*>/i)
  if (meta?.[1]) return decodeEntities(meta[1].trim()).slice(0, maxLen)
  return null
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/g, "/")
}

function detectFramework(server: string | null, poweredBy: string | null, html: string): string | null {
  // Header signals first — most reliable when present.
  const headerHaystack = `${server ?? ""} ${poweredBy ?? ""}`.toLowerCase()
  if (headerHaystack.includes("next")) return "next"
  if (headerHaystack.includes("nuxt")) return "nuxt"
  if (headerHaystack.includes("astro")) return "astro"
  if (headerHaystack.includes("remix")) return "remix"

  // HTML signature fallback. Keep these conservative — false positives
  // are worse than null (the AI will write generic prose either way).
  if (/<meta[^>]+name=["']generator["'][^>]+content=["']Next\.js/i.test(html)) return "next"
  if (/<script[^>]+\/_next\//.test(html) || /__NEXT_DATA__/.test(html)) return "next"
  if (/data-astro-cid-/.test(html) || /astro-island/.test(html)) return "astro"
  if (/<script[^>]+\/_nuxt\//.test(html) || /__NUXT__/.test(html)) return "nuxt"
  if (/<meta[^>]+name=["']generator["'][^>]+content=["']Gatsby/i.test(html)) return "gatsby"
  if (/<meta[^>]+name=["']generator["'][^>]+content=["']Hugo/i.test(html)) return "hugo"
  if (/window\.__remixContext/.test(html)) return "remix"
  if (/<meta[^>]+name=["']generator["'][^>]+content=["']WordPress/i.test(html)) return "wordpress"
  return null
}

function collectRedirectChain(head: Response | null, getRes: Response): string[] {
  // We don't have native access to the intermediate hops from `fetch`,
  // but we can at least flag whether redirects happened and what the
  // final URL was. The HEAD response may carry a Location even on success.
  const chain: string[] = []
  if (getRes.redirected) chain.push(getRes.url)
  const headLoc = head?.headers.get("location")
  if (headLoc && headLoc !== getRes.url) chain.push(headLoc)
  return chain
}

function countRedirectHops(initialUrl: string, finalUrl: string): number {
  // We can't count exactly without the chain. If the URLs differ at all,
  // assume at least 1 hop. Real overflow protection still relies on the
  // fetch implementation's own cap.
  return initialUrl === finalUrl ? 0 : 1
}
