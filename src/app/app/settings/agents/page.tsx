import { redirect } from "next/navigation"
import { getUser } from "@/lib/auth"
import { AgentsClient } from "./client"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Agents (MCP) | Settings",
  description: "Let an AI agent such as Claude Code or Cursor work in Plan My SaaS for you.",
}

export default async function AgentsSettingsPage() {
  const user = await getUser().catch(() => null)
  if (!user) redirect("/login?redirect_url=/app/settings/agents")
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "")
  return (
    <div className="h-full flex-1 overflow-y-auto bg-background">
      <AgentsClient mcpUrl={`${appUrl}/api/mcp`} />
    </div>
  )
}
