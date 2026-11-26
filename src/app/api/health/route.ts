import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/health
 *
 * Lightweight liveness probe — no auth, no DB, no secrets. Coolify /
 * Cloudflare / load balancers hit this every few seconds; it must
 * never block, never write, and never depend on anything that could
 * be down.
 *
 * For deep health (DB + Redis + Anthropic + Razorpay reachability),
 * see /api/health/deep — that one is HEALTH_SECRET-gated and used by
 * the testers watchdog.
 *
 * Returns 200 always when the process is up. If the process is dead,
 * the upstream reverse proxy will get connection refused, which IS the
 * down signal.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "plan-my-saas",
      uptime: Math.round(process.uptime()),
      ts: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Content-Type": "application/json",
      },
    },
  )
}
