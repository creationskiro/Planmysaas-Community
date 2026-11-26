/**
 * RDAP-based domain availability check
 * ───────────────────────────────────────────────────────────────────────────
 * RDAP (Registration Data Access Protocol) is the IETF replacement for
 * legacy WHOIS — it returns JSON, requires no API key, and has a public
 * bootstrap registry that maps every TLD to its responsible RDAP server.
 *
 * Why this over commercial whois APIs:
 *   · Free, no signup, no rate-limit auth
 *   · IETF standard (RFC 7480-7484, RFC 9082-9083)
 *   · Returns 200 = registered, 404 = available — clean semantics
 *   · Maintained by IANA at https://data.iana.org/rdap/dns.json
 *
 * Limitations honestly noted:
 *   · Some TLDs run rate-limited RDAP servers (5-20 req/min). We honour
 *     this by serial-checking + small delays.
 *   · A few exotic TLDs (.io, .ai sometimes) run their own non-IANA-listed
 *     RDAP. We hardcode known overrides as a fallback.
 *   · Treats network/timeout errors as "unknown" — never as "available".
 */

const IANA_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json"

// Manual overrides for popular TLDs whose RDAP servers either aren't in
// the IANA bootstrap or whose canonical endpoints we want to lock down.
const RDAP_OVERRIDES: Record<string, string> = {
  ai:  "https://rdap.identitydigital.services/rdap/",
  io:  "https://rdap.identitydigital.services/rdap/",
  app: "https://rdap.nominet.uk/app/",
  dev: "https://rdap.nominet.uk/dev/",
  co:  "https://rdap.nic.co/",
}

type RdapBootstrap = { services: Array<[string[], string[]]> }

let bootstrapCache: RdapBootstrap | null = null
let bootstrapFetchedAt = 0
const BOOTSTRAP_TTL_MS = 24 * 60 * 60 * 1000

async function getBootstrap(): Promise<RdapBootstrap | null> {
  if (bootstrapCache && Date.now() - bootstrapFetchedAt < BOOTSTRAP_TTL_MS) {
    return bootstrapCache
  }
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 6_000)
    const res = await fetch(IANA_BOOTSTRAP_URL, { signal: ctrl.signal })
    clearTimeout(t)
    if (!res.ok) return null
    bootstrapCache = await res.json() as RdapBootstrap
    bootstrapFetchedAt = Date.now()
    return bootstrapCache
  } catch {
    return null
  }
}

function rdapBaseFor(tld: string): string | null {
  const lower = tld.toLowerCase()
  if (RDAP_OVERRIDES[lower]) return RDAP_OVERRIDES[lower]
  const bs = bootstrapCache
  if (!bs) return null
  for (const [tlds, urls] of bs.services) {
    if (tlds.includes(lower) && urls[0]) {
      // IANA URLs have trailing slash inconsistently — normalise.
      return urls[0].endsWith("/") ? urls[0] : urls[0] + "/"
    }
  }
  return null
}

export type DomainStatus = "available" | "registered" | "unknown"

export interface DomainCheckResult {
  domain:   string
  tld:      string
  status:   DomainStatus
  /** Where we looked it up (or why we couldn't). */
  evidence: string
}

/**
 * Check a single domain. Returns "unknown" on any error path so callers
 * can present "verify yourself" rather than a false negative.
 */
export async function checkDomain(domain: string): Promise<DomainCheckResult> {
  const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "")
  const tld = clean.split(".").pop() ?? ""
  if (!clean.includes(".") || !tld) {
    return { domain: clean, tld, status: "unknown", evidence: "Invalid domain shape" }
  }

  // Lazy-load the bootstrap. If it fails we still try overrides.
  await getBootstrap().catch(() => null)
  const base = rdapBaseFor(tld)
  if (!base) {
    return { domain: clean, tld, status: "unknown", evidence: `No RDAP server known for .${tld}` }
  }

  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 8_000)
    const res = await fetch(`${base}domain/${encodeURIComponent(clean)}`, {
      signal: ctrl.signal,
      headers: { Accept: "application/rdap+json" },
    })
    clearTimeout(t)
    if (res.status === 200) {
      return { domain: clean, tld, status: "registered", evidence: `RDAP ${base} returned 200` }
    }
    if (res.status === 404) {
      return { domain: clean, tld, status: "available", evidence: `RDAP ${base} returned 404` }
    }
    // 429 / 5xx — treat as unknown to avoid false negatives.
    return { domain: clean, tld, status: "unknown", evidence: `RDAP ${base} returned ${res.status}` }
  } catch (e) {
    return {
      domain: clean,
      tld,
      status: "unknown",
      evidence: `RDAP error: ${(e as Error)?.message ?? "network"}`,
    }
  }
}

/**
 * Bulk-check a list of domains across TLDs. Serial with a tiny delay
 * between calls so we don't trip per-TLD rate limits.
 */
export async function checkDomains(brand: string, tlds: string[] = ["com", "ai", "io", "app", "dev", "co"]): Promise<DomainCheckResult[]> {
  const slug = brand.trim().toLowerCase().replace(/[^a-z0-9-]/g, "")
  if (!slug) return []
  const results: DomainCheckResult[] = []
  for (const t of tlds) {
    results.push(await checkDomain(`${slug}.${t}`))
    await new Promise((r) => setTimeout(r, 250))
  }
  return results
}
