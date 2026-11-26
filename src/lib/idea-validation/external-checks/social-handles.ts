/**
 * Social handle availability via direct HEAD checks
 * ───────────────────────────────────────────────────────────────────────────
 * Each social network has a "is this handle taken" semantic via its public
 * profile URL — usually a 200 = taken, 404 = available. No API key, no
 * scraping of the namechk.com middleman.
 *
 * Honestly: some networks (LinkedIn) gate profiles behind login or return
 * 200 for everything. We only check networks where the public URL gives a
 * deterministic 200/404. For LinkedIn and the like, we surface "unknown"
 * with a verifyAction so the founder checks manually.
 *
 * Networks supported:
 *   · X / Twitter (twitter.com/$handle)        → 200 / 404 deterministic
 *   · GitHub      (github.com/$handle)         → 200 / 404 deterministic
 *   · Instagram   (instagram.com/$handle/)     → 200 / 404 deterministic
 *   · LinkedIn                                 → unknown (auth-walled)
 *
 * Returns "unknown" on any error — never false-positive "available".
 */

export type HandleStatus = "available" | "taken" | "unknown"

export interface HandleCheckResult {
  network:    string
  handle:     string
  url:        string
  status:     HandleStatus
  evidence:   string
}

interface NetworkDef {
  name: string
  url:  (handle: string) => string
  /** When true we run the HEAD check; when false we skip and return unknown. */
  checkable: boolean
}

const NETWORKS: NetworkDef[] = [
  { name: "X (Twitter)", url: (h) => `https://twitter.com/${h}`,    checkable: true  },
  { name: "GitHub",      url: (h) => `https://github.com/${h}`,     checkable: true  },
  { name: "Instagram",   url: (h) => `https://www.instagram.com/${h}/`, checkable: true },
  { name: "LinkedIn",    url: (h) => `https://www.linkedin.com/in/${h}`, checkable: false },
]

async function headCheck(url: string): Promise<{ status: number | null; ok: boolean; error?: string }> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 6_000)
  try {
    // GET (not HEAD) because some platforms return 405/403 for HEAD; we
    // check status code only and never read the body.
    const res = await fetch(url, {
      signal:   ctrl.signal,
      method:   "GET",
      redirect: "manual",     // 30x redirects on Twitter / Instagram → "taken"
      headers:  { "User-Agent": "Mozilla/5.0 (PlanMySaaS handle-availability check)" },
    })
    return { status: res.status, ok: res.ok }
  } catch (e) {
    return { status: null, ok: false, error: (e as Error)?.message ?? "network" }
  } finally {
    clearTimeout(t)
  }
}

/**
 * Check a single handle across the supported networks. Serial with small
 * delays between calls (politeness, anti-rate-limit).
 */
export async function checkHandles(handle: string): Promise<HandleCheckResult[]> {
  const clean = handle.trim().toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_-]/g, "")
  if (!clean) return []

  const results: HandleCheckResult[] = []
  for (const net of NETWORKS) {
    const url = net.url(clean)
    if (!net.checkable) {
      results.push({
        network: net.name,
        handle:  clean,
        url,
        status:  "unknown",
        evidence: "Auth-walled — verify manually at the URL",
      })
      continue
    }
    const r = await headCheck(url)
    let status: HandleStatus = "unknown"
    let evidence = `HTTP ${r.status ?? "?"}`
    if (r.status === 200 || (r.status !== null && r.status >= 300 && r.status < 400)) {
      status = "taken"
    } else if (r.status === 404) {
      status = "available"
    } else if (r.status === null) {
      evidence = r.error ?? "network error"
    }
    results.push({ network: net.name, handle: clean, url, status, evidence })
    await new Promise((rr) => setTimeout(rr, 200))
  }
  return results
}
