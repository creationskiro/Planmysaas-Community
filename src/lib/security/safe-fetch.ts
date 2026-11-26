/**
 * Server-side fetch of an address a user gave us (a site to scan, a webhook,
 * an MCP server). Plain fetch() would happily reach our own network: the
 * cloud metadata service (169.254.169.254), localhost, the Coolify host or a
 * 10.x neighbour, directly or through a redirect from a public page. This
 * checks every hop: the name must resolve only to public addresses, and
 * redirects are followed by hand so each new host is checked too.
 *
 * Reported 2026-10-14 by the security audit (website scanner, scrape
 * platform, outreach webhooks, Nova MCP servers). The Sabha checks in
 * Public-address checks below guard every outbound fetch.
 *
 * Remaining gap, accepted: DNS can change between our lookup and fetch's own
 * (rebinding). Pinning the IP needs a custom agent; the lookup still stops
 * every plain internal address and every redirect to one.
 */

import { promises as dns } from "node:dns"
import net from "node:net"

// Public-address checks (shared with the hosted app's Sabha site checks).
function isPrivateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number)
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

function isPrivateV6(ip: string): boolean {
  const v = ip.toLowerCase()
  if (v === "::" || v === "::1") return true
  if (v.startsWith("fc") || v.startsWith("fd")) return true // unique local
  if (v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb")) return true // link-local
  if (v.startsWith("ff")) return true // multicast
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return isPrivateV4(mapped[1])
  // WHATWG URL normalises [::ffff:127.0.0.1] to [::ffff:7f00:1]; read the
  // hex form too, and the deprecated IPv4-compatible ::a.b.c.d / ::7f00:1.
  const hex = v.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (hex) {
    const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16)
    return isPrivateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`)
  }
  if (/^::\d+\.\d+\.\d+\.\d+$/.test(v)) return isPrivateV4(v.slice(2))
  return false
}

export function isPublicAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return !isPrivateV4(ip)
  if (net.isIPv6(ip)) return !isPrivateV6(ip)
  return false
}

export async function assertPublicHost(hostname: string): Promise<void> {
  if (net.isIP(hostname)) {
    if (!isPublicAddress(hostname)) throw new Error("That address is not on the public internet.")
    return
  }
  const addrs = await dns.lookup(hostname, { all: true })
  if (addrs.length === 0) throw new Error("That name does not resolve.")
  if (!addrs.every(a => isPublicAddress(a.address))) throw new Error("That name points at a private address.")
}

export class UnsafeUrlError extends Error {}

export interface SafeFetchOptions {
  /** Refuse plain http (default true). */
  httpsOnly?: boolean
  maxRedirects?: number
}

/** Throws UnsafeUrlError when the address must not be fetched. */
export async function assertSafeUrl(raw: string | URL, { httpsOnly = true }: SafeFetchOptions = {}): Promise<URL> {
  let url: URL
  try { url = new URL(raw) } catch { throw new UnsafeUrlError("That doesn't look like a web address.") }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && !httpsOnly)) {
    throw new UnsafeUrlError(httpsOnly ? "Use an https:// address." : "Use an http(s):// address.")
  }
  if (url.username || url.password) throw new UnsafeUrlError("Addresses with a username or password aren't allowed.")
  try { await assertPublicHost(url.hostname.replace(/^\[|\]$/g, "")) }
  catch (e) { throw new UnsafeUrlError((e as Error).message || "That address is not on the public internet.") }
  return url
}

/** fetch() that only ever talks to public hosts, on every redirect hop. */
export async function safeFetch(raw: string | URL, init: RequestInit = {}, opts: SafeFetchOptions = {}): Promise<Response> {
  const max = opts.maxRedirects ?? 3
  let url = await assertSafeUrl(raw, opts)
  let reqInit: RequestInit = { ...init, redirect: "manual" }
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, reqInit)
    const loc = res.headers.get("location")
    if (res.status >= 300 && res.status < 400 && loc) {
      res.body?.cancel().catch(() => {})
      if (hop >= max) throw new UnsafeUrlError("Too many redirects.")
      url = await assertSafeUrl(new URL(loc, url), opts)
      // 303 (and 301/302 on POST, as browsers do) become a body-less GET.
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && (reqInit.method ?? "GET").toUpperCase() !== "GET")) {
        reqInit = { ...reqInit, method: "GET", body: undefined }
      }
      continue
    }
    // fetch() sets this itself when it follows redirects; we followed them by hand.
    if (hop > 0) Object.defineProperty(res, "redirected", { value: true })
    return res
  }
}

/** Drop-in `fetch` for libraries that take one (e.g. the MCP client transports). */
export const safeFetchLike: typeof fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  safeFetch(input instanceof Request ? input.url : input, init)) as typeof fetch
