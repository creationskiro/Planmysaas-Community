/**
 * Shared SWR-based API hooks for client-side data caching.
 *
 * Why: Without caching, every page navigation triggers fresh API calls,
 * causing blank screens and loading spinners on every tab switch.
 *
 * With SWR:
 * - First visit: fetches from API, shows data
 * - Return visit: shows cached data INSTANTLY, revalidates in background
 * - Tab switch: no loading state — data is already in memory
 * - Stale data auto-refreshes without disrupting the UI
 */
import useSWR from "swr"

const fetcher = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const data = await res.json()
      message = data.error ?? message
    } catch {}
    const err = new Error(message)
    ;(err as any).status = res.status
    throw err
  }
  return res.json()
}

/** Fetch project research runs — cached across tab switches */
export function useResearchRuns(projectId: string | undefined) {
  return useSWR(
    projectId ? `/api/projects/${projectId}/research` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  )
}

/** Fetch research run details — cached per runId */
export function useResearchDetails(projectId: string | undefined, runId: string | undefined) {
  return useSWR(
    projectId && runId ? `/api/projects/${projectId}/research/${runId}` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 15000 }
  )
}

/** Fetch analysis runs — cached */
export function useAnalysisRuns(projectId: string | undefined) {
  return useSWR(
    projectId ? `/api/projects/${projectId}/analysis` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  )
}

/** Fetch feature versions — cached */
export function useFeatureVersions(projectId: string | undefined) {
  return useSWR(
    projectId ? `/api/projects/${projectId}/features` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  )
}

/** Fetch architecture versions — cached */
export function useArchitectureVersions(projectId: string | undefined) {
  return useSWR(
    projectId ? `/api/projects/${projectId}/architecture` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  )
}

/** Fetch phase versions — cached */
export function usePhaseVersions(projectId: string | undefined) {
  return useSWR(
    projectId ? `/api/projects/${projectId}/phases` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  )
}

/** Fetch technical design versions — cached */
export function useTechDesignVersions(projectId: string | undefined) {
  return useSWR(
    projectId ? `/api/projects/${projectId}/technical-design` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  )
}

/** Fetch notifications — cached with shorter interval */
export function useNotifications(filter: "all" | "unread" = "all") {
  return useSWR(
    `/api/notifications?filter=${filter}`,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30000 }
  )
}

/** Generic project API hook — for any endpoint */
export function useProjectApi(projectId: string | undefined, endpoint: string) {
  return useSWR(
    projectId ? `/api/projects/${projectId}/${endpoint}` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  )
}

/** Generic cached fetch — for any API URL */
export function useCachedFetch(url: string | null) {
  return useSWR(url, fetcher, { revalidateOnFocus: false, dedupingInterval: 15000 })
}
