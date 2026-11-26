import { redirect } from "next/navigation"
import { getUser } from "@/lib/auth"
import { getKeyStatus } from "@/lib/ai/user-keys"
import { AiKeyClient } from "./client"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Your AI | Settings",
  description: "Run idea validation on your own Anthropic API key.",
}

export default async function AiKeySettingsPage() {
  const user = await getUser().catch(() => null)
  if (!user) redirect("/login?redirect_url=/app/settings/ai-key")
  const key = await getKeyStatus(user.userId)

  return (
    <div className="h-full flex-1 overflow-y-auto bg-background">
      <AiKeyClient initialKey={key} />
    </div>
  )
}
