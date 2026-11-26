"use client"

import { preload } from "swr"

const fetcher = (url: string) => fetch(url).then(r => (r.ok ? r.json() : null))

// Map high-traffic routes to their critical data endpoints for instant warm-up
const ROUTE_API_MAP: Record<string, string[]> = {
  "/app/growth": [
    "/api/growth/channels",
    "/api/growth/content?limit=5",
    "/api/outreach/campaigns",
  ],
  "/app/growth/outreach": [
    "/api/outreach/campaigns",
    "/api/outreach/capacity",
  ],
  "/app/growth/outreach/senders": [
    "/api/outreach/sender-accounts",
  ],
  "/app/growth/outreach/leads": [
    "/api/outreach/leads",
    "/api/outreach/campaigns",
  ],
  "/app/growth/outreach/deliverability": [
    "/api/outreach/sender-accounts",
    "/api/outreach/domain-health/history",
  ],
  "/app/growth/outreach/settings": [
    "/api/outreach/settings",
  ],
  "/app/growth/channels": [
    "/api/growth/channels",
  ],
  "/app/growth/content": [
    "/api/growth/content",
  ],
  "/app/growth/social": [
    "/api/growth/social",
    "/api/growth/channels",
  ],
  "/app/growth/calendar": [
    "/api/growth/calendar",
  ],
  "/app/growth/approvals": [
    "/api/growth/approvals?status=pending",
  ],
  "/app/growth/analytics": [
    "/api/growth/analytics?period=30d",
  ],
  "/app/projects": [
    "/api/projects",
  ],
  "/app/settings/profile": [
    "/api/auth/me",
  ],
  "/app/settings/security": [
    "/api/auth/me",
  ],
  "/app/settings/notifications": [
    "/api/auth/me",
  ],
  "/app/settings/workspace": [
    "/api/workspaces/active",
    "/api/workspaces",
  ],
  "/app/settings/api-keys": [
    "/api/workspaces/active",
  ],
  "/app/billing": [
    "/api/billing/usage",
  ],
}

// Track timestamps of pre-warmed routes to avoid duplicate fetch spam within 30s
const warmedCache = new Map<string, number>()
const WARM_TTL_MS = 30_000

/**
 * Pre-warms both the Next.js route bundle and the underlying SWR API data
 * during the ~150ms hover period before user click.
 */
export function prewarmRoute(
  href: string,
  router?: { prefetch?: (url: string) => void }
) {
  if (typeof window === "undefined" || !href) return

  const now = Date.now()
  const cleanHref = href.split("?")[0].replace(/\/$/, "")

  // 1. Warm Next.js router bundle
  if (router?.prefetch) {
    try {
      router.prefetch(href)
    } catch {}
  }

  // Check TTL to avoid duplicate network burst
  const lastWarmed = warmedCache.get(cleanHref)
  if (lastWarmed && now - lastWarmed < WARM_TTL_MS) {
    return
  }
  warmedCache.set(cleanHref, now)

  // 2. Pre-warm SWR memory cache for relevant API endpoints
  const endpoints = ROUTE_API_MAP[cleanHref] || []
  for (const endpoint of endpoints) {
    try {
      preload(endpoint, fetcher)
    } catch {}
  }
}
